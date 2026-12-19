import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The link-preview image and the worker itself.
const UNCACHED = new Set(['og-image.png', 'sw.js']);

// Writes sw.js from src/sw.js with the list of built files and a hash of their contents,
// so each deploy that changes a file installs a new service worker.
function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    writeBundle({ dir }) {
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'))
        .filter((file) => !UNCACHED.has(file))
        .sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(file).update(readFileSync(path.join(dir, file)));
      const header = `const VERSION = '${hash.digest('hex').slice(0, 12)}';\nconst FILES = ${JSON.stringify(files.map((file) => `/${file}`))};\n\n`;
      writeFileSync(path.join(dir, 'sw.js'), header + readFileSync(new URL('src/sw.js', import.meta.url), 'utf8'));
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  build: {
    outDir: 'build', // vercel.json deploys from here
    chunkSizeWarningLimit: 600, // three.js alone is about 530 kB
    rolldownOptions: {
      // Libraries in their own files, which stay cached when only the app changes.
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    testTimeout: 20000, // tests that simulate many throws take a few seconds, more on a busy machine
  },
});
