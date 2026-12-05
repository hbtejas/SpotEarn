import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const supabase = env.VITE_SUPABASE_URL;
  const proxy = supabase ? {
    '/api': {
      target: `${supabase.replace(/\/$/, '')}/functions/v1`,
      changeOrigin: true,
      secure: true,
      rewrite: (requestPath: string) => requestPath.replace(/^\/api/, ''),
    },
  } : undefined;

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'SpotEarn - Parking that pays',
          short_name: 'SpotEarn',
          description: 'Find or list parking across Bengaluru.',
          theme_color: '#F5F5F5',
          background_color: '#F5F5F5',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          navigateFallback: '/index.html',
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          globIgnores: ['**/GuardPage-*.js','**/charts-vendor-*.js','**/pdf-vendor-*.js','**/html2canvas-*.js'],
          runtimeCaching: [
            { urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/i, handler: 'CacheFirst', options: { cacheName: 'osm-tiles', expiration: { maxEntries: 200, maxAgeSeconds: 604800 } } },
            { urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co') && ['/rest/v1/public_spots','/rest/v1/public_spot_reviews','/rest/v1/rpc/pilot_metrics'].includes(url.pathname), handler: 'NetworkFirst', options: { cacheName: 'supabase-public', networkTimeoutSeconds: 4, expiration: { maxEntries: 100, maxAgeSeconds: 300 } } },
            { urlPattern: /\/assets\/.+\.(?:js|css)$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'app-chunks', expiration: { maxEntries: 100, maxAgeSeconds: 2592000 } } },
          ],
        },
      }),
    ],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
    server: { port: 5174, proxy },
    preview: { port: 4174 },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('leaflet')) return 'map-vendor';
            if (id.includes('framer-motion')) return 'motion-vendor';
            if (id.includes('recharts')) return 'charts-vendor';
            if (id.includes('jspdf')) return 'pdf-vendor';
            if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|@tanstack)/.test(id)) return 'react-vendor';
          },
        },
      },
    },
  };
});
