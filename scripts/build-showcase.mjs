// Bundles the Mage VFX showcase into one self-contained HTML page: dist-showcase/mage.html
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const result = await build({
  entryPoints: ['src/client/showcase/mageShowcase.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: process.env.SHOWCASE_DEBUG ? false : true,
  write: false,
  alias: { '@shared': './src/shared', '@client': './src/client' },
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const template = readFileSync('showcase/mage.template.html', 'utf8');
mkdirSync('dist-showcase', { recursive: true });
writeFileSync('dist-showcase/mage.html', template.replace('/*BUNDLE*/', () => `{${js}}`));
console.log(`dist-showcase/mage.html (${Math.round(js.length / 1024)} KB script)`);
