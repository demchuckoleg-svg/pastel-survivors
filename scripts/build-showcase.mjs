// Bundles each hero's VFX showcase into one self-contained HTML page: dist-showcase/<hero>.html
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const HEROES = [
  { id: 'mage', name: 'Mage', hits: 'marshmallow puffs, ice chips, gumball confetti' },
  { id: 'ranger', name: 'Ranger', hits: 'peppermint shards, popcorn puffs, sprinkle bursts' },
  { id: 'knight', name: 'Knight', hits: 'wafer crumbs, pudding splats, meringue sparks' },
  { id: 'alchemist', name: 'Alchemist', hits: 'syrup droplets, fizz bubbles, sugar glints' },
  { id: 'mochi_brawler', name: 'Mochi Brawler', hits: 'mochi puffs, jam splats, sesame seeds' },
];

const template = readFileSync('showcase/template.html', 'utf8');
mkdirSync('dist-showcase', { recursive: true });
for (const hero of HEROES) {
  const entry = `src/client/showcase/${hero.id.replace(/_(\w)/g, (_, c) => c.toUpperCase())}Showcase.ts`;
  if (!existsSync(entry)) continue;
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: !process.env.SHOWCASE_DEBUG,
    write: false,
    alias: { '@shared': './src/shared', '@client': './src/client' },
  });
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = template
    .replaceAll('{{NAME}}', hero.name)
    .replaceAll('{{HITS}}', hero.hits)
    .replace('/*BUNDLE*/', () => `{${js}}`);
  writeFileSync(`dist-showcase/${hero.id}.html`, html);
  console.log(`dist-showcase/${hero.id}.html (${Math.round(js.length / 1024)} KB script)`);
}
