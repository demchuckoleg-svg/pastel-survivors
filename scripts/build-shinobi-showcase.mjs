// Bundles the Shinobi ability showcase into one self-contained HTML page: dist-showcase/shinobi.html
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const result = await build({
  entryPoints: ['src/client/showcase/shinobiShowcase.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: !process.env.SHOWCASE_DEBUG,
  write: false,
  alias: { '@shared': './src/shared', '@client': './src/client' },
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const template = readFileSync('showcase/shinobi.template.html', 'utf8');
mkdirSync('dist-showcase', { recursive: true });
writeFileSync('dist-showcase/shinobi.html', template.replace('/*BUNDLE*/', () => `{${js}}`));
console.log(`dist-showcase/shinobi.html (${Math.round(js.length / 1024)} KB script)`);
