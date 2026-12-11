import { defineConfig } from 'vite';

// base './' : chemins relatifs, fonctionne sur GitHub Pages (https://<utilisateur>.github.io/<repo>/)
// quel que soit le nom du dépôt.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
