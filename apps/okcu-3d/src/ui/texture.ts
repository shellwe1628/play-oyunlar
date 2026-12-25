/**
 * The menu's materials, drawn once at start: grain, planks, weave and hammered metal, each a small
 * tile of light and dark at low alpha. The colour comes from the gradient under it (theme.ts), so
 * one grain serves oak and every painted board, one weave every cloth. They land in CSS variables:
 * --grain, --planks, --weave, --leaf.
 */

/** Smooth noise that repeats every `nx` × `ny` cells (the tiles meet without a seam). */
function lattice(nx: number, ny: number, seed: number): (u: number, v: number) => number {
  let s = seed >>> 0;
  const cell = Array.from({ length: nx * ny }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  });
  const at = (x: number, y: number): number => cell[(((y % ny) + ny) % ny) * nx + (((x % nx) + nx) % nx)]!;
  const ease = (k: number): number => k * k * (3 - 2 * k);
  return (u, v) => {
    const x = u * nx;
    const y = v * ny;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = ease(x - x0);
    const fy = ease(y - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** A w × h tile from `f` (−1 dark … 1 light, as alpha), as a blob URL. */
function tile(w: number, h: number, f: (u: number, v: number, x: number, y: number) => number, dark: [number, number, number] = [18, 8, 4], light: [number, number, number] = [255, 236, 200]): string {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  const img = c.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = Math.max(-1, Math.min(1, f(x / w, y / h, x, y)));
      const rgb = k < 0 ? dark : light;
      const i = (y * w + x) * 4;
      img.data[i] = rgb[0];
      img.data[i + 1] = rgb[1];
      img.data[i + 2] = rgb[2];
      img.data[i + 3] = Math.round(Math.abs(k) * 255);
    }
  }
  c.putImageData(img, 0, 0);
  const bin = atob(cv.toDataURL('image/png').split(',')[1]!);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return `url(${URL.createObjectURL(new Blob([bytes], { type: 'image/png' }))})`;
}

/** Wood along x: long wavering fibres, a few dark pores, two knots the fibres bend around. */
function woodAt(): (u: number, v: number) => number {
  const bend = lattice(3, 4, 7);
  const broad = lattice(2, 14, 21);
  const fibre = lattice(5, 74, 3);
  const fine = lattice(9, 128, 11);
  const pore = lattice(22, 128, 5);
  const knots = [
    { u: 0.24, v: 0.2, r: 0.045 },
    { u: 0.71, v: 0.69, r: 0.06 },
  ];
  return (u, v) => {
    let y = v + bend(u, v) * 0.02;
    let shade = 0;
    for (const k of knots) {
      const dx = (u - k.u) * 0.55;
      const dy = v - k.v;
      const d = Math.hypot(dx, dy) / k.r;
      if (d < 3) {
        y += Math.sign(dy || 1) * 0.02 * Math.exp(-d * d * 0.5);
        shade -= 0.34 * Math.exp(-d * d * 1.7) * (0.75 + 0.25 * Math.sin(d * 9));
      }
    }
    const p = pore(u, y);
    return broad(u, y) * 0.11 + fibre(u, y) * 0.15 + fine(u, y) * 0.07 - (p > 0.62 ? (p - 0.62) * 0.7 : 0) + shade;
  };
}

let made = false;
/** Draw the tiles and publish them on :root (once). */
export function makeTextures(): void {
  if (made) return;
  made = true;
  const root = document.documentElement.style;
  const wood = woodAt();
  root.setProperty('--grain', tile(384, 256, wood));
  // two planks to a tile: each its own cut of the tree, a dark gap with a lit lower lip between them
  root.setProperty(
    '--planks',
    tile(384, 172, (u, v, _x, y) => {
      const row = y < 86 ? 0 : 1;
      const at = y - row * 86;
      if (at < 3) return -0.62;
      if (at < 5) return 0.2;
      const edge = at > 80 ? -((at - 80) / 6) * 0.22 : 0;
      return wood(u + row * 0.37, v * 0.67 + row * 0.41) + edge + (row ? -0.05 : 0.03);
    }),
  );
  const slubX = lattice(64, 9, 31);
  const slubY = lattice(9, 64, 47);
  root.setProperty('--weave', tile(192, 192, (u, v, x, y) => slubX(u, v) * 0.055 + slubY(u, v) * 0.055 + ((x + y) % 6 < 3 ? 0.018 : -0.028), [4, 6, 30], [210, 220, 255]));
  const dent = lattice(17, 9, 13);
  const crease = lattice(40, 26, 17);
  root.setProperty('--leaf', tile(256, 128, (u, v) => dent(u, v) * 0.17 + (Math.abs(crease(u, v)) < 0.035 ? -0.16 : 0), [120, 62, 0], [255, 252, 224]));
}
