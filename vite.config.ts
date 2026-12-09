import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const appVersion = '10.1.0';
  const buildTimestamp = new Date().toISOString();

  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __BUILD_TIMESTAMP__: JSON.stringify(buildTimestamp),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'icon.svg',
          'icon-maskable.svg',
          'offline.html',
          'apple-touch-icon.png',
          'pwa-48x48.png',
          'pwa-72x72.png',
          'pwa-96x96.png',
          'pwa-128x128.png',
          'pwa-144x144.png',
          'pwa-152x152.png',
          'pwa-192x192.png',
          'pwa-256x256.png',
          'pwa-384x384.png',
          'pwa-512x512.png',
          'pwa-maskable-192x192.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Furniture Workshop Inventory',
          short_name: 'Workshop Inventory',
          description: 'Professional Furniture Workshop Inventory and Stock Management System.',
          theme_color: '#1C1B19',
          background_color: '#FFFFFF',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['business', 'productivity', 'utilities'],
          icons: [
            {src: '/pwa-48x48.png', sizes: '48x48', type: 'image/png', purpose: 'any'},
            {src: '/pwa-72x72.png', sizes: '72x72', type: 'image/png', purpose: 'any'},
            {src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png', purpose: 'any'},
            {src: '/pwa-128x128.png', sizes: '128x128', type: 'image/png', purpose: 'any'},
            {src: '/pwa-144x144.png', sizes: '144x144', type: 'image/png', purpose: 'any'},
            {src: '/pwa-152x152.png', sizes: '152x152', type: 'image/png', purpose: 'any'},
            {src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
            {src: '/pwa-256x256.png', sizes: '256x256', type: 'image/png', purpose: 'any'},
            {src: '/pwa-384x384.png', sizes: '384x384', type: 'image/png', purpose: 'any'},
            {src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
            {src: '/pwa-maskable-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable'},
            {src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
          ],
          shortcuts: [
            {
              name: 'Materials Catalog',
              short_name: 'Materials',
              description: 'Browse stock levels, SKUs, and thresholds',
              url: '/?view=materials',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
            {
              name: 'Log Daily Usage',
              short_name: 'Daily Usage',
              description: 'Issue lumber and hardware to workshop jobs',
              url: '/?view=usage',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
            {
              name: 'Incoming Stock',
              short_name: 'Incoming',
              description: 'Receive supplier deliveries and restock bays',
              url: '/?view=incoming',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
            {
              name: 'Purchase Orders',
              short_name: 'Orders',
              description: 'Create and receive workshop purchase orders',
              url: '/?view=purchases',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/version.json'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/__/, /^\/api\//, /^\/version\.json$/],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Serves /version.json in dev and emits dist/version.json on build for reliable update detection
      {
        name: 'app-version-manifest',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = req.url?.split('?')[0];
            if (urlPath === '/version.json') {
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
              res.end(JSON.stringify({version: appVersion, buildTimestamp}));
              return;
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify({version: appVersion, buildTimestamp}, null, 2),
              'utf-8'
            );
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
