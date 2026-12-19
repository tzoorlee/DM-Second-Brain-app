import { random } from '../city/geometry';
import { between, path } from './ground';
import type { Point } from './geography';

// What stands on the land, seen from the side with its foot at 0,0. Each shape has a few
// variants, always the same ones.

export const INK = '#4a3f35';
export const STONE = '#cfc6b2';
const [LIT, SHADE, SNOW, SNOW_SHADE] = ['#d3c9b5', '#a0948a', '#fbfaf5', '#d5dade'];
export const [HILL, HILL_SHADE] = ['#b9c585', '#98a767'];
const CROWNS = ['#7f9e5a', '#8dab66', '#739250', '#86a35c'];
const FIRS = ['#5f8260', '#6b8e68', '#547656'];

const n1 = (n: number) => n.toFixed(1);

// Mountains and hills fade into the ground at their foot
const fade = (id: string, colour: string, from: number) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="${from}" stop-color="${colour}"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></linearGradient>`;
export const FADES = fade('land-lit', LIT, 0.72) + fade('land-shade', SHADE, 0.72) + fade('land-hill', HILL, 0.6) + fade('land-hill-shade', HILL_SHADE, 0.6);

// One peak `w` wide on each side of `x`, lit from the left
function peak(r: () => number, x: number, w: number, h: number): string {
  const px = x + (r() - 0.5) * w * 0.35;
  const top: Point = [px, -h];
  const slope = (foot: number) =>
    Array.from({ length: 5 }, (_, k): Point => {
      const t = (k + 1) / 5;
      const rough = k < 4 ? 1 : 0;
      return [px + (foot - px) * t + (r() - 0.5) * w * 0.07 * rough, -h * (1 - t ** 0.9) + (r() - 0.5) * h * 0.06 * rough];
    });
  const [left, right] = [slope(x - w), slope(x + w)];
  const ridge: Point[] = [[px + w * 0.06, -h * 0.8], [px - w * 0.07, -h * 0.6], [px + w * 0.1, -h * 0.38], [px, -h * 0.18], [px + w * 0.16, 0]];
  const body = [...[...left].reverse(), top, ...right];
  let drawn = `<path d="${path(body, true)}" fill="url(#land-lit)"/><path d="${path([top, ...right, ...[...ridge].reverse()], true)}" fill="url(#land-shade)"/>`;
  if (h > 56) {
    const [a, b] = [between(left[0], left[1], 0.15), between(right[0], right[1], 0.15)];
    const [c, d]: Point[] = [[px + w * 0.16, -h * 0.66], [px + w * 0.07, -h * 0.74]];
    drawn += `<path d="${path([a, top, b, c, d, [px - w * 0.02, -h * 0.58], [px - w * 0.1, -h * 0.72]], true)}" fill="${SNOW}"/><path d="${path([top, b, c, d, ridge[0]], true)}" fill="${SNOW_SHADE}"/>`;
  }
  // Hatching down the shaded side
  const spine = [top, ...ridge];
  const hatch = Array.from({ length: 6 }, (_, k) => {
    const t = (k + 1) / 7;
    const i = Math.min(4, Math.floor(t * 5));
    const at = between(spine[i], spine[i + 1], t * 5 - i);
    const long = h * (0.16 + 0.16 * r()) * (1 - t * 0.35);
    return `M${n1(at[0] + 1.5)} ${n1(at[1] + 2)}l${n1(long * 0.55)} ${n1(Math.min(long, -at[1] - 2))}`;
  }).join('');
  return (
    drawn + `<path d="${hatch}" fill="none" stroke="${INK}" stroke-width=".7" opacity=".45" stroke-linecap="round"/>` +
    `<path d="${path(spine.slice(0, 5))}" fill="none" stroke="${INK}"/><path d="${path(body)}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>`
  );
}

function mountain(v: number): string {
  const r = random('mountain', v);
  const h = 58 + r() * 24;
  const side = r() < 0.5 ? -1 : 1;
  return peak(r, side * 34, 30, h * 0.6) + peak(r, 0, 47, h) + peak(r, -side * 33, 23, h * 0.36);
}

function hill(v: number): string {
  const r = random('hill', v);
  const hump = (x: number, w: number, h: number) => {
    const fall = `C${n1(x + w * 0.45)} ${n1(-h * 0.85)} ${n1(x + w * 0.7)} ${n1(-h * 0.35)} ${n1(x + w)} 0`;
    const line = `M${n1(x - w)} 0C${n1(x - w * 0.6)} ${n1(-h * 0.95)} ${n1(x - w * 0.2)} ${n1(-h * 1.1)} ${n1(x + w * 0.08)} ${n1(-h)}${fall}`;
    const shade = `M${n1(x + w * 0.08)} ${n1(-h)}${fall}H${n1(x + w * 0.35)}C${n1(x + w * 0.45)} ${n1(-h * 0.4)} ${n1(x + w * 0.3)} ${n1(-h * 0.7)} ${n1(x + w * 0.08)} ${n1(-h)}z`;
    const hatch = Array.from({ length: 4 }, (_, k) => {
      const u = 0.2 + k * 0.17;
      const y = -h * (1 - u ** 1.7) + 3;
      return `M${n1(x + w * u)} ${n1(y)}q${n1(h * 0.1)} ${n1(h * 0.12)} ${n1(h * 0.12)} ${n1(Math.min(h * 0.34, -y))}`;
    }).join('');
    return `<path d="${line}z" fill="url(#land-hill)"/><path d="${shade}" fill="url(#land-hill-shade)"/><path d="${hatch}" fill="none" stroke="${INK}" stroke-width=".8" opacity=".6"/><path d="${line}" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`;
  };
  const side = r() < 0.5 ? -1 : 1;
  return hump(side * 17, 17, 11 + r() * 4) + hump(-side * 3, 23, 17 + r() * 6);
}

const TREE_SHADOW = '<ellipse cx="2.5" cy="0" rx="8" ry="2.6" fill="#3d4a2a" opacity=".28"/>';

function broadleaf(v: number): string {
  const r = random('broadleaf', v);
  const size = 7 + r() * 1.5;
  const around = Array.from({ length: 7 }, (_, k): Point => {
    const a = (k / 7) * Math.PI * 2 + r() * 0.3;
    return [Math.cos(a) * size, -10 + Math.sin(a) * size * 0.88];
  });
  const crown = `M${n1(around[0][0])} ${n1(around[0][1])}${around.map((_, i) => around[(i + 1) % 7]).map(p => `A4.4 4.2 0 0 1 ${n1(p[0])} ${n1(p[1])}`).join('')}z`;
  return (
    `${TREE_SHADOW}<path d="M0 0v-4" stroke="${INK}" stroke-width="1.8"/><path d="${crown}" fill="${CROWNS[v % CROWNS.length]}" stroke="${INK}"/>` +
    `<path d="M${n1(size * 0.75)} -13.5q1.5 6-4.5 8.4" fill="none" stroke="${INK}" stroke-width=".9" opacity=".55"/><circle cx="-2.6" cy="-13" r="2.6" fill="#fff" opacity=".16"/>`
  );
}

function fir(v: number, colour: string): string {
  const r = random('fir', v);
  const [h, w] = [19 + r() * 5, 6 + r()];
  const right: Point[] = [[w * 0.55, -h * 0.62], [w * 0.3, -h * 0.62], [w * 0.85, -h * 0.36], [w * 0.45, -h * 0.36], [w, -h * 0.1]];
  const left = right.map(([x, y]): Point => [-x, y]).reverse();
  return (
    `${TREE_SHADOW}<path d="M0 0v-3" stroke="${INK}" stroke-width="2"/><path d="${path([[0, -h], ...right, ...left], true)}" fill="${colour}" stroke="${INK}" stroke-linejoin="round"/>` +
    `<path d="M1.2 ${n1(-h * 0.8)}L1.5 ${n1(-h * 0.14)}H${n1(w * 0.8)}L${n1(w * 0.4)} ${n1(-h * 0.36)}z" fill="${INK}" opacity=".16"/>`
  );
}

const DRAWINGS = {
  mountain,
  peak: (v: number) => peak(random('peak', v), 0, 31, 34),
  hill,
  broadleaf,
  fir: (v: number) => fir(v, FIRS[v % FIRS.length]),
  snowfir: (v: number) => fir(v, '#dfe8e6'),
  acacia: () =>
    `${TREE_SHADOW}<path d="M0 0q1-6 0-10" stroke="${INK}" stroke-width="1.6" fill="none"/><path d="M-10-10q4-6 10-5q7-1 11 5q-5-2-11-1q-5-1-10 1z" fill="#9aa65c" stroke="${INK}"/>`,
  tuft: () => `<path d="M-5 0q0-4-2-6M-1 0v-8M3 0q0-4 3-6" fill="none" stroke="${INK}" opacity=".55" stroke-linecap="round"/>`,
  reeds: () =>
    '<path d="M-13 0h26M-8 4h15" stroke="#6d94a5" stroke-width="1.1" opacity=".75"/><path d="M-5 0q-1-6-4-10M-1 0v-13M3 0q0-7 4-10" fill="none" stroke="#5d7048" stroke-width="1.4" stroke-linecap="round"/>',
  dune: () =>
    `<path d="M-24 3C-14-9-4-11 3-9C10-4 15 0 24 3z" fill="#f2e0ac"/><path d="M3-9C10-4 15 0 24 3H8C9-1 8-5 3-9z" fill="#d8bf80"/><path d="M-24 3C-14-9-4-11 3-9C10-4 15 0 24 3" fill="none" stroke="${INK}" stroke-width="1.1" opacity=".7"/>`,
} satisfies Record<string, (v: number) => string>;

export type SymbolKind = keyof typeof DRAWINGS;

// Half its width and its height, for what must not stand behind it
export const SIZES: Partial<Record<SymbolKind, [number, number]>> = { mountain: [64, 74], peak: [31, 34], hill: [33, 20] };

const VARIANTS: Partial<Record<SymbolKind, number>> = { mountain: 7, peak: 7, hill: 5, broadleaf: 8, fir: 6, snowfir: 6 };

// The variant for a number from 0 to 1
export const variant = (kind: SymbolKind, t: number) => Math.floor(t * (VARIANTS[kind] ?? 1));
export const drawSymbol = (kind: SymbolKind, v: number): string => DRAWINGS[kind](v);
