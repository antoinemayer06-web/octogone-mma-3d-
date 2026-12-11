import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

// Liste des modèles présents dans public/models, figée au moment du build
// (import 'virtual:models'). Évite de sonder le réseau et marche hors-ligne.
function modelsList() {
  const id = 'virtual:models';
  return {
    name: 'models-list',
    resolveId(src) {
      return src === id ? '\0' + id : null;
    },
    load(src) {
      if (src !== '\0' + id) return null;
      const dir = path.resolve('public/models');
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(glb|fbx)$/i.test(f)) : [];
      return `export default ${JSON.stringify(files)};`;
    },
  };
}

// base './' : chemins relatifs. Fonctionne sur Vercel (racine du domaine)
// comme sur GitHub Pages (https://<utilisateur>.github.io/<repo>/).
const BUILD_DATE = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default defineConfig({
  define: { __BUILD__: JSON.stringify(BUILD_DATE) },
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  plugins: [
    modelsList(),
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
        globPatterns: ['**/*.{js,css,html,png,glb,fbx,webmanifest}'],
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
