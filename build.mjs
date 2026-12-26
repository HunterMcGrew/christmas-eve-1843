// Makes dist/, the version to publish: all of js/ in one small file, plus the page and its pictures, models and sounds.
import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await build({
  entryPoints: ['js/main.js'],
  outfile: 'dist/js/main.js',
  bundle: true,
  minify: true,
  format: 'esm',
  charset: 'utf8',
  packages: 'external', // three.js still comes from the CDN, through the import map in index.html
  logLevel: 'info',
});
for (const path of ['index.html', 'cast', 'carols', 'tex', 'voices'])
  await cp(path, `dist/${path}`, { recursive: true });
