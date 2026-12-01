import { mkdir, readFile, readdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'vite';

// Vite's preceding frontend build supplies a clean dist. Sites keeps client assets
// and the server entry in separate directories in a Worker deployment.
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const client = join(dist, 'client');
const files = await readdir(dist);
await mkdir(client);
for (const file of files) await rename(join(dist, file), join(client, file));
const html = await readFile(join(client, 'index.html'), 'utf8');
await build({
  root, configFile: false, publicDir: false, envPrefix: [],
  define: { __APP_HTML__: JSON.stringify(html) },
  build: {
    ssr: 'server/index.ts', outDir: 'dist/server', target: 'es2022',
    rollupOptions: { output: { entryFileNames: 'index.js' } },
  },
});
