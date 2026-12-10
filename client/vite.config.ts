import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Vite build for the phone app.
 *
 * - `/api` is forwarded to the backend in development, so the app and the API share
 *   one address and the refresh-token cookie works on iPhone (API design 2.2).
 *   In production the frontend host forwards `/api` the same way.
 * - The PWA plugin builds our service worker (src/sw.ts), which stores the app on
 *   the phone so it opens with no internet and sends waiting entries through
 *   Background Sync, and the manifest that makes it installable.
 */
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // Our own service worker (src/sw.ts) so it can also run Background Sync.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Egg Farm Manager',
        short_name: 'Egg Farm',
        description: 'Record eggs, deaths, health and feed — even with no internet.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#15803d',
        background_color: '#f8fafc',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: false },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      // API_TARGET lets the built app be tried against another server (e.g. one using the test database).
      '/api': { target: process.env.API_TARGET ?? 'http://localhost:4000', changeOrigin: false },
    },
  },
});
