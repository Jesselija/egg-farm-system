import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express, type Response } from 'express';

/**
 * Serves the built phone app (client/dist) from the same address as the API, so the
 * app's `/api/v1` calls and the strict same-site login cookie work without CORS.
 *
 * Caching (step g):
 * - `/assets/*` file names contain a content hash, so they are cached for a year.
 * - index.html, sw.js and the manifest are always re-checked, so a new version is
 *   found on the next open (the app then shows "New version ready").
 * - Icons are cached for a day.
 * - Any other path without a file extension (for example `/flocks/123`) returns
 *   index.html, so links and refreshes open the right screen.
 */
const ALWAYS_CHECK = new Set(['index.html', 'sw.js', 'manifest.webmanifest']);

function setCacheHeaders(res: Response, filePath: string) {
  const name = path.basename(filePath);
  if (ALWAYS_CHECK.has(name)) {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
  if (name === 'sw.js') {
    // The service worker controls the whole site.
    res.setHeader('Service-Worker-Allowed', '/');
  }
}

/** Returns false (and serves nothing) if the folder has no index.html. */
export function serveClient(app: Express, clientDir: string): boolean {
  const indexFile = path.join(clientDir, 'index.html');
  if (!existsSync(indexFile)) return false;

  app.use(express.static(clientDir, { index: false, setHeaders: setCacheHeaders }));

  app.get(/^\/(?!api(\/|$))[^.]*$/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
  return true;
}
