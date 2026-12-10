import { liveQuery, type Table } from 'dexie';
import { ApiError, NetworkError, http } from '../api/client';
import { onLogin, session } from '../auth/session';
import { dailyTables, dataTables, db, getMeta, setMeta, type DataTable } from '../db/db';
import type { Role } from '../db/types';
import { addDays, todayInFarmTz } from '../lib/dates';
import { showToast } from '../lib/toast';
import { idsWithUnsentChanges, onQueued } from './outbox';
import { BACKGROUND_SYNC_TAG, PartialPushError, SYNC_LOCK, pushAll } from './push';
import { syncStatus } from './status';

/**
 * The sync engine (API design 5): sends the outbox, then downloads changes.
 *
 * Runs when the app opens, when the phone comes back online, when the app comes
 * back to the screen, every 5 minutes, shortly after a new entry, and on "Sync now".
 * Only one sync runs at a time, also across several open tabs.
 */

/** Rows per pull page. */
export const PULL_LIMIT = 500;
/** Days of daily records kept on the phone (database design 6). */
export const KEEP_DAYS: Record<Role, number> = { OWNER: 90, MANAGER: 90, WORKER: 7 };
/** Waits before retrying after a failed sync: 5 s, 15 s, 45 s, 2 min, then every 5 min. */
export const RETRY_DELAYS_MS = [5_000, 15_000, 45_000, 120_000];
export const PERIODIC_MS = 300_000;
/** Delay after a new entry, so several quick entries go in one push. */
const SOON_MS = 1_500;
/**
 * The server holds back changes younger than SYNC_SETTLE_SECONDS (10 s) so a pull
 * never skips a save still in progress. After sending changes, pull again once
 * they have settled, so corrections and their history show up within seconds.
 */
export const SETTLE_MS = 12_000;

// ---------- server answers ----------

interface PullAnswer {
  changes: Record<DataTable, Record<string, unknown>[]>;
  nextSince: number;
  hasMore: boolean;
}

// ---------- pull ----------

/** Stores one page of server changes. Records with unsent local changes are left alone. */
async function applyPull(changes: PullAnswer['changes']): Promise<void> {
  const protectedIds = await idsWithUnsentChanges();
  await db.transaction(
    'rw',
    dataTables.map((name) => db[name]),
    async () => {
      for (const name of dataTables) {
        const rows = changes[name] ?? [];
        const table = db[name] as unknown as Table<Record<string, unknown>, string>;
        for (const row of rows) {
          const id = row.id as string;
          if (protectedIds.has(id)) continue;
          if (row.deletedAt) await table.delete(id);
          else await table.put(row);
        }
      }
    },
  );
}

/** Downloads everything changed since the last pull, page by page. */
async function pullAll(role: Role): Promise<void> {
  // A new role sees different data (e.g. a worker made manager): start again from 0.
  const pulledAs = await getMeta<Role>('pulledAsRole');
  let since = pulledAs === role ? ((await getMeta<number>('lastPulledSeq')) ?? 0) : 0;
  for (;;) {
    const page = await http.get<PullAnswer>(`/sync/pull?since=${since}&limit=${PULL_LIMIT}`);
    await applyPull(page.changes);
    since = page.nextSince;
    await setMeta('lastPulledSeq', since);
    await setMeta('pulledAsRole', role);
    if (!page.hasMore) return;
  }
}

/** Removes daily records older than this phone keeps (never ones with unsent changes). */
export async function pruneOldRecords(role: Role, today: string = todayInFarmTz()): Promise<void> {
  const cutoff = addDays(today, -KEEP_DAYS[role]);
  const protectedIds = await idsWithUnsentChanges();
  for (const [name, dateField] of Object.entries(dailyTables)) {
    const table = db[name as keyof typeof dailyTables];
    const old = (await table.where(dateField).below(cutoff).primaryKeys()) as string[];
    await table.bulkDelete(old.filter((id) => !protectedIds.has(id)));
  }
}

// ---------- running and scheduling ----------

let running: Promise<void> | null = null;
let failures = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let soonTimer: ReturnType<typeof setTimeout> | null = null;
let settleTimer: ReturnType<typeof setTimeout> | null = null;

/** Cancels every waiting sync (retry, soon, settle) and the failure count: when the engine stops, and between tests. */
export function cancelScheduledSyncs() {
  for (const timer of [retryTimer, soonTimer, settleTimer]) if (timer) clearTimeout(timer);
  retryTimer = null;
  soonTimer = null;
  settleTimer = null;
  failures = 0;
}

/** One more sync once the server has settled the changes just made. */
export function syncAfterSettle() {
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = null;
    void syncNow();
  }, SETTLE_MS);
}

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

function scheduleRetry() {
  clearRetry();
  const delay = RETRY_DELAYS_MS[failures - 1] ?? PERIODIC_MS;
  retryTimer = setTimeout(() => void syncNow(), delay);
}

/** Runs `fn` while holding a lock shared by every open tab of the app. */
async function withTabLock(fn: () => Promise<void>): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    await navigator.locks.request(SYNC_LOCK, fn);
  } else {
    await fn();
  }
}

async function runSync(): Promise<void> {
  const state = session.get();
  if (state.status !== 'loggedIn') return;
  if (!navigator.onLine) {
    syncStatus.set((s) => ({ ...s, online: false }));
    return;
  }
  syncStatus.set((s) => ({ ...s, online: true, syncing: true }));
  try {
    let sent = 0;
    await withTabLock(async () => {
      sent = await pushAll((notice) => showToast(notice, 'info', 4000));
      await pullAll(state.user.role);
      await pruneOldRecords(state.user.role);
    });
    if (sent > 0) syncAfterSettle();
    failures = 0;
    clearRetry();
    const now = new Date().toISOString();
    await setMeta('lastSyncedAt', now);
    syncStatus.set((s) => ({ ...s, lastSyncedAt: now, lastError: null }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // The login has ended; the session screen asks the user to log in again.
      return;
    }
    failures += 1;
    syncStatus.set((s) => ({
      ...s,
      lastError: error instanceof NetworkError ? 'network' : 'server',
    }));
    if (!(error instanceof NetworkError) && !(error instanceof PartialPushError)) {
      console.error('Sync failed', error);
    }
    scheduleRetry();
  } finally {
    syncStatus.set((s) => ({ ...s, syncing: false }));
  }
}

/** Starts a sync now, or returns the one already running. */
export function syncNow(): Promise<void> {
  running ??= runSync().finally(() => {
    running = null;
  });
  return running;
}

interface SyncManagerRegistration extends ServiceWorkerRegistration {
  sync?: { register(tag: string): Promise<void> };
}

/**
 * Asks the browser to wake the service worker when the internet is back, even if
 * the app has been closed (Background Sync; Android Chrome only). Elsewhere this
 * does nothing and the app syncs when it is next opened.
 */
export async function requestBackgroundSync(): Promise<void> {
  try {
    const registration = (await navigator.serviceWorker?.getRegistration()) as
      SyncManagerRegistration | undefined;
    await registration?.sync?.register(BACKGROUND_SYNC_TAG);
  } catch {
    // Not supported or not allowed: the normal triggers still sync.
  }
}

/** A sync shortly after a new entry (several quick entries go together). */
function syncSoon() {
  if (soonTimer) clearTimeout(soonTimer);
  soonTimer = setTimeout(() => void syncNow(), SOON_MS);
}

/** Wires up all the moments a sync runs. Returns a function that stops it all. */
export function startSyncEngine(): () => void {
  const counts = liveQuery(async () => ({
    pending: await db.outbox.where('status').equals('pending').count(),
    problems: await db.outbox.where('status').equals('rejected').count(),
  })).subscribe((value) => syncStatus.set((s) => ({ ...s, ...value })));

  void getMeta<string>('lastSyncedAt').then((lastSyncedAt) =>
    syncStatus.set((s) => ({ ...s, lastSyncedAt: lastSyncedAt ?? null })),
  );

  const goOnline = () => {
    syncStatus.set((s) => ({ ...s, online: true }));
    failures = 0;
    void syncNow();
  };
  const goOffline = () => syncStatus.set((s) => ({ ...s, online: false }));
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow();
  };
  window.addEventListener('online', goOnline);
  window.addEventListener('offline', goOffline);
  document.addEventListener('visibilitychange', onVisible);
  const periodic = setInterval(() => void syncNow(), PERIODIC_MS);
  const stopQueued = onQueued(() => {
    syncSoon();
    void requestBackgroundSync();
  });
  const stopLogin = onLogin(() => void syncNow());

  void syncNow();

  return () => {
    counts.unsubscribe();
    window.removeEventListener('online', goOnline);
    window.removeEventListener('offline', goOffline);
    document.removeEventListener('visibilitychange', onVisible);
    clearInterval(periodic);
    cancelScheduledSyncs();
    stopQueued();
    stopLogin();
  };
}
