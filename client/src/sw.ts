/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { ApiError } from './api/client';
import { BACKGROUND_SYNC_TAG, SYNC_LOCK, pushAll } from './sync/push';

/**
 * The service worker (API design 5.6, FR-8.3).
 *
 * 1. Stores the app on the phone so it opens with no internet.
 * 2. Background Sync: when the phone gets internet back, Android Chrome wakes this
 *    worker with a `sync` event, even if the app is closed, and it sends the
 *    waiting entries. Downloading changes waits until the app is opened.
 */

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

interface SyncEvent extends ExtendableEvent {
  readonly tag: string;
}

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// Every page opens the app; API calls always go to the network.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }),
);

// "Update now" in the app asks the waiting new version to take over.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') {
    void self.skipWaiting().then(() => clientsClaim());
  }
});

/** Sends the outbox, unless the app is open: then the app syncs by itself. */
async function backgroundPush(): Promise<void> {
  const windows = await self.clients.matchAll({ type: 'window' });
  if (windows.length > 0) return;
  await self.navigator.locks.request(SYNC_LOCK, async () => {
    try {
      await pushAll();
    } catch (error) {
      // The login has ended: the person must log in again, so do not retry.
      if (error instanceof ApiError && error.status === 401) return;
      // No internet or a server problem: failing tells the browser to try again later.
      throw error;
    }
  });
}

self.addEventListener('sync', (event) => {
  const syncEvent = event as SyncEvent;
  if (syncEvent.tag === BACKGROUND_SYNC_TAG) syncEvent.waitUntil(backgroundPush());
});
