// node store/tools/poster.mjs <slug> [--locale en-US|tr-TR] [--only id,id] [--to play|ios]
// The store screenshots: every entry of store/<slug>/posters.mjs, laid out with lib/poster.mjs over
// the real captures (capture.mjs) and the cut-outs (heroes.mjs), written at both stores' sizes:
//   metadata/android/<locale>/images/phoneScreenshots/N.png   1080×1920
//   appstore/screenshots/<en-US|tr>/N.png                     1320×2868 (iPhone 6.9″)
// posters.mjs may also export `feature`, Play's 1024×500 graphic, which art.mjs draws.
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { flag, loadConfig, locales } from './lib/config.mjs';
import { LOCALES, shotsDir, slugArg, storeDir } from './lib/paths.mjs';
import { context, renderPoster } from './lib/poster.mjs';
import { closeRenderer } from './lib/render.mjs';

const slug = slugArg();
const cfg = await loadConfig(slug);
const { posters } = await import(pathToFileURL(join(storeDir(slug), 'posters.mjs')).href);
const only = flag('only')?.split(',');
const to = flag('to');
const ASC = { 'en-US': 'en-US', 'tr-TR': 'tr' };
const SIZES = {
  ios: { width: 1320, height: 2868, dir: (l) => join(storeDir(slug), 'appstore', 'screenshots', ASC[l]) },
  play: { width: 1080, height: 1920, dir: (l) => shotsDir(slug, l) },
};
const ids = Object.keys(posters);
const jobs = [];
for (const locale of locales(LOCALES)) {
  for (const [store, s] of Object.entries(SIZES)) {
    if (to && to !== store) continue;
    const dir = s.dir(locale);
    mkdirSync(dir, { recursive: true });
    // a shorter list leaves no stale picture behind
    if (!only) for (const f of readdirSync(dir)) if (/^\d+\.png$/.test(f) && parseInt(f, 10) > ids.length) unlinkSync(join(dir, f));
    ids.forEach((id, i) => {
      if (only && !only.includes(id)) return;
      jobs.push(async () => {
        const ctx = context(slug, cfg, locale, (1320 * s.height) / s.width);
        await renderPoster(cfg.look, posters[id](ctx), { width: s.width, height: s.height, out: join(dir, `${i + 1}.png`) });
        console.log(`[poster ${slug}] ${store} ${locale} ${i + 1}.png ${id}`);
      });
    });
  }
}
try {
  // three pages at a time: the PNG work is on one thread anyway
  await Promise.all([0, 1, 2].map(async () => {
    for (let j; (j = jobs.shift()); ) await j();
  }));
} finally {
  await closeRenderer();
}
