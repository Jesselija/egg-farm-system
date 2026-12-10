// A real IndexedDB in memory for every test, so Dexie code runs as it does on a phone.
import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { cancelScheduledSyncs } from '../sync/engine';

// A retry or follow-up sync left waiting by one test must never fire during the next.
afterEach(() => cancelScheduledSyncs());
