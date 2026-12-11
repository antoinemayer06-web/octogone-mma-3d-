import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './' : chemins relatifs. Fonctionne sur Vercel (racine du domaine)
// comme sur GitHub Pages (https://<utilisateur>.github.io/<repo>/).
const BUILD_DATE = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default defineConfig({
  define: { __BUILD__: JSON.stringify(BUILD_DATE) },
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // enregistrement manuel dans main.js
      includeAssets: ['favicon.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'IRONCAGE FC — Combat MMA 3D',
        short_name: 'IRONCAGE FC',
        description: 'Combat de MMA en 3D dans un octogone : 3 rounds, KO, TKO ou décision.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // les combattants (≈ 2 Mo chacun) sont mis en cache au premier chargement
        globPatterns: ['**/*.{js,css,html,png,jpg,webmanifest}', 'models/*.glb'],
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /models\/fighters\/.*\.glb$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fighters', expiration: { maxEntries: 12 } },
          },
        ],
      },
    }),
  ],
});
