// node store/tools/heroes.mjs <slug> [--only id,id] [--scale 0.5]
// Draws the poster cut-outs of a game: store/<slug>/heroes.mjs lists them, the game's own drawing
// code draws them large in store/<slug>/studio/ (a page never shipped), on a transparent ground. Output: store/<slug>/.heroes/<id>.png (git-ignored; the posters are what is committed).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './lib/browser.mjs';
import { flag } from './lib/config.mjs';
import { heroDir, slugArg, storeDir } from './lib/paths.mjs';
import { closeRenderer, renderHtml } from './lib/render.mjs';
import { studioConfig } from './studio2d/vite.mjs';
import { WEBGL_ARGS } from './lib/webapp.mjs';

const slug = slugArg();
const list = join(storeDir(slug), 'heroes.mjs');
if (!existsSync(list)) {
  console.log(`[heroes ${slug}] no heroes.mjs`);
  process.exit(0);
}
const { heroes } = await import(pathToFileURL(list).href);
const only = flag('only')?.split(',');
const k = Number(flag('scale') ?? 1);
/** a quick look at fraction k of the size (2D items scale with it; a 3D camera frames the same) */
const shrink = (o, k) => ({ ...o, w: Math.round(o.w * k), h: Math.round(o.h * k), ...(o.items ? { items: o.items.map((i) => ({ ...i, x: (i.x ?? o.w / 2) * k, y: (i.y ?? o.h / 2) * k, scale: (i.scale ?? 1) * k })) } : {}) });
/**
 * `relief`: light a flat vector drawing as carved stone. The drawing's own soft halo and shadow go
 * (the poster adds real ones), its edge is rounded, its lines are cut in, and it gets a grain: [depth, grain].
 */
const relief = (png, w, h, [amount, grain]) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="position:absolute;inset:0"><defs><filter id="r" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feComponentTransfer in="SourceGraphic" result="s"><feFuncA type="linear" slope="5" intercept="-3.6"/></feComponentTransfer>
<feGaussianBlur in="s" stdDeviation="${w / 46}" result="b1"/><feGaussianBlur in="s" stdDeviation="${w / 13}" result="b0"/>
<feColorMatrix in="s" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .4 .5 .2 0 0" result="lum"/><feComposite in="lum" in2="s" operator="in" result="lumi"/><feGaussianBlur in="lumi" stdDeviation="${w / 230}" result="b2"/>
<feTurbulence type="fractalNoise" baseFrequency="${28 / w}" numOctaves="4" seed="4" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .5 .5 0 0 0" result="na"/>
<feComposite in="b0" in2="b1" operator="arithmetic" k2=".5" k3=".2" result="b01"/><feComposite in="b01" in2="b2" operator="arithmetic" k2="1" k3=".18" result="b12"/><feComposite in="b12" in2="na" operator="arithmetic" k2="1" k3="${grain}" result="bump"/>
<feDiffuseLighting in="bump" surfaceScale="${(w / 11) * amount}" diffuseConstant="1.12" lighting-color="#fff" result="d0"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting><feGaussianBlur in="d0" stdDeviation="${w / 560}" result="d"/>
<feSpecularLighting in="bump" surfaceScale="${(w / 16) * amount}" specularConstant=".5" specularExponent="22" lighting-color="#fff7e0" result="sp0"><feDistantLight azimuth="235" elevation="48"/></feSpecularLighting><feGaussianBlur in="sp0" stdDeviation="${w / 500}" result="sp"/>
<feComposite in="s" in2="d" operator="arithmetic" k1="1.12" k2=".06" result="lit"/><feComposite in="lit" in2="sp" operator="arithmetic" k2="1" k3=".8" result="all"/><feComposite in="all" in2="s" operator="in"/>
</filter></defs><image href="${png}" width="${w}" height="${h}" filter="url(#r)"/></svg>`;
const { createServer } = await import('vite');
const own = join(storeDir(slug), 'studio', 'vite.config.mjs');
const config = existsSync(own) ? (await import(pathToFileURL(own).href)).default : studioConfig(slug);
const server = await createServer(config);
await server.listen();
const browser = await launch({ args: WEBGL_ARGS });
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error(`[heroes ${slug}] ${e}`));
  page.on('console', (m) => m.type() === 'error' && console.error(`[heroes ${slug}] ${m.text()}`));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => !!window.studio, null, { timeout: 60_000 });
  mkdirSync(heroDir(slug), { recursive: true });
  for (const [id, shot] of Object.entries(heroes)) {
    if (only && !only.includes(id)) continue;
    const s = k === 1 ? shot : shrink(shot, k);
    const data = await page.evaluate(async (s) => {
      await window.studio.shoot(s);
      return document.querySelector('canvas').toDataURL('image/png');
    }, s);
    const out = join(heroDir(slug), `${id}.png`);
    if (s.relief) await renderHtml(relief(data, s.w, s.h, s.relief), { width: s.w, height: s.h, out, alpha: true, transparent: true });
    else writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
    console.log(`[heroes ${slug}] ${id}.png ${s.w}×${s.h}`);
  }
} finally {
  await closeRenderer();
  await browser.close();
  await server.close();
}
