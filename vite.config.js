import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // vercel.json deploys from build/
  build: { outDir: 'build' },
});
