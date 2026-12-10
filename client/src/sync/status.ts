import { createStore, useStore } from '../lib/store';

/** What the sync pill and Sync screen show (UI design 3.2). */
export interface SyncStatus {
  online: boolean;
  syncing: boolean;
  /** Entries waiting to be sent. */
  pending: number;
  /** Entries the server refused. */
  problems: number;
  lastSyncedAt: string | null;
  /** Why the last sync failed, if it did. */
  lastError: 'network' | 'server' | null;
}

export const syncStatus = createStore<SyncStatus>({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  pending: 0,
  problems: 0,
  lastSyncedAt: null,
  lastError: null,
});

export function useSyncStatus(): SyncStatus {
  return useStore(syncStatus);
}

export type PillState = 'synced' | 'waiting' | 'syncing' | 'offline' | 'problems';

/** Which pill to show. Problems come first, as they need someone to act. */
export function pillState(status: SyncStatus): PillState {
  if (status.problems > 0) return 'problems';
  if (status.syncing) return 'syncing';
  if (!status.online) return 'offline';
  if (status.pending > 0) return 'waiting';
  return 'synced';
}
