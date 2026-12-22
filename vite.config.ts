/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// The app is served from a sub-folder on GitHub Pages, so every path is relative.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(`${pkg.version} (${new Date().toISOString().slice(0, 10)})`),
  },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'NZ Golf',
        short_name: 'NZ Golf',
        description: 'Personal golf GPS, scorecard and caddie for New Zealand courses',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0c3b23',
        theme_color: '#0c3b23',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // Satellite tiles: keep forever once seen, so mapped courses work without signal.
            urlPattern: ({ url }) =>
              url.hostname === 'server.arcgisonline.com' || url.hostname === 'basemaps.linz.govt.nz',
            handler: 'CacheFirst',
            options: {
              cacheName: 'tiles',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 30000, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
