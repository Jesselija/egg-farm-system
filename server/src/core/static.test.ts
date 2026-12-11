import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

/** Step g: in production the server also serves the built phone app. */
describe('serving the phone app', () => {
  let dir: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'eggfarm-client-'));
    mkdirSync(path.join(dir, 'assets'));
    writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Egg Farm</title>');
    writeFileSync(path.join(dir, 'sw.js'), 'self.addEventListener("install", () => {});');
    writeFileSync(path.join(dir, 'manifest.webmanifest'), '{"name":"Egg Farm"}');
    writeFileSync(path.join(dir, 'icon-192.png'), 'png');
    writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1);'.repeat(200));
    app = createApp({ clientDir: dir });
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('serves the app page at / and re-checks it on every open', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<title>Egg Farm</title>');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('opens the app for screen links such as /flocks/123', async () => {
    const res = await request(app).get('/flocks/123');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('<title>Egg Farm</title>');
  });

  it('caches versioned files for a year and icons for a day', async () => {
    const asset = await request(app).get('/assets/index-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const icon = await request(app).get('/icon-192.png');
    expect(icon.headers['cache-control']).toBe('public, max-age=86400');
  });

  it('always re-checks the service worker and manifest so updates are found', async () => {
    const sw = await request(app).get('/sw.js');
    expect(sw.status).toBe(200);
    expect(sw.headers['cache-control']).toBe('no-cache');
    expect(sw.headers['service-worker-allowed']).toBe('/');

    const manifest = await request(app).get('/manifest.webmanifest');
    expect(manifest.headers['cache-control']).toBe('no-cache');
  });

  it('compresses files when the phone accepts gzip', async () => {
    const res = await request(app).get('/assets/index-abc123.js').set('Accept-Encoding', 'gzip');
    expect(res.headers['content-encoding']).toBe('gzip');
  });

  it('leaves the API alone: unknown API routes still get the JSON 404', async () => {
    const res = await request(app).get('/api/v1/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');

    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
  });

  it('does not return the app page for missing files', async () => {
    const res = await request(app).get('/missing.png');
    expect(res.status).toBe(404);
  });

  it('serves the API only when the app folder has not been built', async () => {
    const apiOnly = createApp({ clientDir: path.join(dir, 'not-built') });
    expect((await request(apiOnly).get('/')).status).toBe(404);
    expect((await request(apiOnly).get('/api/v1/health')).status).toBe(200);
  });
});
