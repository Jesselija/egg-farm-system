import { http } from '../api/client';
import { db, getDeviceId } from '../db/db';
import type { OutboxEntry, Session } from '../db/types';
import { t } from '../i18n';
import { tableFor } from './outbox';

/**
 * Sending the outbox to the server (API design 5.2). Kept apart from the rest of
 * the sync engine, with no screen code, so the service worker can run it too for
 * Background Sync while the app is closed (FR-8.3).
 */

/** Most entries in one push (the server's limit). */
export const PUSH_BATCH = 100;

/** The Background Sync tag the app registers and the service worker answers. */
export const BACKGROUND_SYNC_TAG = 'egg-farm-outbox';

/** Lock name shared by the app tabs and the service worker: one sync at a time. */
export const SYNC_LOCK = 'egg-farm-sync';

type PushResult =
  | { opId: string; status: 'applied' | 'duplicate'; record?: Record<string, unknown> }
  | {
      opId: string;
      status: 'conflict';
      conflictId: string;
      existingRecord: Record<string, unknown> | null;
    }
  | { opId: string; status: 'rejected'; error: { code: string; message: string } };

interface PushAnswer {
  results: PushResult[];
  serverTime: string;
}

/** The server processed only part of a push (it stopped on an unexpected error). */
export class PartialPushError extends Error {
  constructor() {
    super('The server did not process every change');
    this.name = 'PartialPushError';
  }
}

// ---------- push ----------

const syncedTables = [db.outbox, db.eggCollections, db.mortalityLogs, db.healthLogs, db.feedLogs];

async function applyPushResult(entry: OutboxEntry, result: PushResult, notices: string[]) {
  const table = db[tableFor[entry.entity]];
  if (result.status === 'rejected') {
    await db.outbox.update(entry.seq!, {
      status: 'rejected',
      error: { code: result.error.code, message: result.error.message },
      attempts: entry.attempts + 1,
    });
    return;
  }

  await db.outbox.delete(entry.seq!);

  if (result.status === 'conflict') {
    // The server kept the other phone's entry: show that one instead of ours.
    await table.delete(entry.recordId);
    if (result.existingRecord) await table.put(result.existingRecord as never);
    const session = (entry.record.session as Session | undefined) ?? 'MORNING';
    notices.push(t('sync.conflictNotice', { session: t(`session.${session}`) }));
    return;
  }

  // Store the server's copy, unless a later change to the same record is still queued.
  const laterChanges = await db.outbox.where('recordId').equals(entry.recordId).count();
  if (result.record && laterChanges === 0) await table.put(result.record as never);
}

/**
 * Sends every waiting entry, in the order they were made, in batches of 100, and
 * stores the server's answers. Returns how many entries were sent. `onNotice` gets
 * messages for the person (e.g. "another phone already saved Morning").
 */
export async function pushAll(onNotice: (text: string) => void = () => {}): Promise<number> {
  const deviceId = await getDeviceId();
  let sent = 0;
  for (;;) {
    const pending = await db.outbox.where('status').equals('pending').sortBy('seq');
    const batch = pending.slice(0, PUSH_BATCH);
    if (batch.length === 0) return sent;
    sent += batch.length;

    const answer = await http.post<PushAnswer>('/sync/push', {
      deviceId,
      changes: batch.map((entry) => ({
        opId: entry.opId,
        entity: entry.entity,
        op: entry.op,
        record: entry.record,
        ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
      })),
    });

    const byOpId = new Map(answer.results.map((result) => [result.opId, result]));
    const notices: string[] = [];
    await db.transaction('rw', syncedTables, async () => {
      for (const entry of batch) {
        const result = byOpId.get(entry.opId);
        if (result) await applyPushResult(entry, result, notices);
      }
    });
    notices.forEach(onNotice);

    // Entries without a result stay queued and are sent again on the next sync.
    if (byOpId.size < batch.length) throw new PartialPushError();
  }
}
