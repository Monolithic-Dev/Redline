import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const mock = process.env.VITE_MOCK === '1';

export default defineConfig({
  root: 'static/settings',
  base: './',
  plugins: [react()],
  build: { outDir: 'build', emptyOutDir: true, sourcemap: false, target: 'es2020' },
  resolve: {
    alias: mock
      ? { '@forge/bridge': fileURLToPath(new URL('./src/mock/bridge.ts', import.meta.url)) }
      : {},
  },
});
