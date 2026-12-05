// scripts/screens: the real client built with live/session.ts swapped for fakeSession.ts (App.tsx's import only), for shoot.mjs.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const fake = path.resolve(__dirname, '../scripts/screens/fakeSession.ts');
export default defineConfig({
  root: __dirname,
  plugins: [
    react(),
    {
      name: 'fake-session',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === './live/session' && importer?.endsWith('/src/App.tsx')) return fake;
        return null;
      },
    },
  ],
  build: { outDir: path.resolve(__dirname, 'dist-screens'), sourcemap: false, emptyOutDir: true },
});
