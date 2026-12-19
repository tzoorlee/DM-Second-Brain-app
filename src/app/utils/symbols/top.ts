import type { Point } from '../region/geography';
import { FURNITURE, FURNITURE_IDS } from './furniture';

export { FURNITURE_IDS };
export type { Furniture } from './furniture';

// Things that look the same wherever they stand, seen from above, drawn once in the app's
// ink and watercolour. Cities, villages and interiors place them; their shape never
// depends on the plan. Each is drawn in a box from -10 to 10.

export const TOP_SYMBOL_IDS = [
  'palace', 'temple', 'inn', 'tower', 'wizard-tower', 'keep', 'warehouse', 'house',
  'stable', 'barracks', 'chapel', 'hall',
  'well', 'fountain', 'mill', 'water-mill', 'barn', 'haystack', 'boat', 'quarry', 'graveyard', 'tree', 'tree-2', 'tree-3',
  ...FURNITURE_IDS.filter((id): id is Exclude<(typeof FURNITURE_IDS)[number], 'well'> => id !== 'well'),
] as const;
export type TopSymbol = (typeof TOP_SYMBOL_IDS)[number];

const INK = '#5d5348';
const line = `stroke="${INK}" stroke-width=".7" stroke-linejoin="round" stroke-linecap="round"`;
const thin = `stroke="${INK}" stroke-width=".4" stroke-linecap="round"`;

// The places that matter have roofs no house has: blue slate, or grey stone
const SLATE = '#4f6d7f';
const PALE = '#6b8a9b';
const STONE = '#a9a498';
const DARK = '#2a1a10';

// Their outline takes its width from placeSymbol: the same on a cottage and on a castle's keep
const edge = `stroke="${INK}" stroke-linejoin="round"`;
const faint = `stroke="${INK}" stroke-width=".28" stroke-linecap="round"`;

type Box = [number, number, number, number];
const rect = ([x0, y0, x1, y1]: Box) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
// A roof of two slopes, the lower one in the shade, its ridge along x or along y
const roof = (b: Box, fill = SLATE, upright = false) => {
  const [x0, y0, x1, y1] = b;
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return `<path d="${rect(b)}" fill="${fill}"/><path d="${rect(upright ? [mx, y0, x1, y1] : [x0, my, x1, y1])}" fill="${DARK}" opacity=".22"/><path d="${rect(b)}" fill="none" ${edge}/><path d="${upright ? `M${mx} ${y0}V${y1}` : `M${x0} ${my}H${x1}`}" ${faint}/>`;
};
const flat = (b: Box, fill = STONE) => `<path d="${rect(b)}" fill="${fill}" ${edge}/>`;
const round = (x: number, y: number, r: number, fill = STONE) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${edge}/>`;
const corners = (d: number, r: number) => [[-d, -d], [d, -d], [d, d], [-d, d]].map(([x, y]) => round(x, y, r)).join('');
// A crown seen from above, with its shadow on the ground
const tree = (d: string, fill: string) =>
  `<path d="${d}" transform="translate(2.6 3.6)" fill="#2c3320" opacity=".24"/><path d="${d}" fill="${fill}" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/><path d="M1 5.4C4 5 5.8 3 6 -.4" fill="none" ${faint} opacity=".6"/>`;

export const TOP_SYMBOLS: Record<TopSymbol, { size: number; body: string }> = {
  ...FURNITURE,
  palace: {
    size: 30,
    body: flat([-5.5, -4, 5.5, 7.5], '#e9e0c9') + roof([-9.5, -8, 9.5, -4]) + roof([-9.5, -4, -5.5, 7.5], SLATE, true) + roof([5.5, -4, 9.5, 7.5], SLATE, true) + roof([-2.6, -4, 2.6, 1], PALE, true) + [[-7.5, -6], [7.5, -6], [-7.5, 7], [7.5, 7]].map(([x, y]) => round(x, y, 2.3)).join(''),
  },
  temple: {
    size: 26,
    body: roof([-9, -2.8, 7, 2.8]) + roof([0, -7.5, 4.6, 7.5], SLATE, true) + `<path d="M7 -2.8A2.8 2.8 0 0 1 7 2.8Z" fill="${SLATE}" ${edge}/>` + round(2.3, 0, 3, PALE) + `<circle cx="2.3" r="1" fill="${STONE}" ${faint}/>` + flat([-10, -4.6, -6.8, -1.4]) + flat([-10, 1.4, -6.8, 4.6]),
  },
  inn: { size: 16, body: roof([-9, -6.5, 9, 0]) + roof([2.6, 0, 9, 7.5], SLATE, true) + `<circle cx="-5" cy="3" r="1.7" fill="#e0b95a" ${faint}/>` },
  tower: { size: 13, body: round(0, 0, 8) + `<circle r="8" fill="none" stroke="${INK}" stroke-width="1.1" stroke-dasharray="1.8 1.6"/>` + round(0, 0, 4.6, SLATE) },
  'wizard-tower': {
    size: 14,
    body: round(0, 0, 8.5) + round(0, 0, 6.6, '#6a5b8c') + `<path d="M0 -6.6V6.6M-6.6 0H6.6M-4.7 -4.7L4.7 4.7M4.7 -4.7L-4.7 4.7" ${faint}/><path d="M0 -3L.9 -.9L3 0L.9 .9L0 3L-.9 .9L-3 0L-.9 -.9Z" fill="#e6c768" ${faint}/>`,
  },
  keep: { size: 24, body: flat([-7.4, -7.4, 7.4, 7.4]) + `<path d="${rect([-5.9, -5.9, 5.9, 5.9])}" fill="none" ${faint} stroke-dasharray="1.2 .9"/>` + roof([-4.4, -4.4, 4.4, 4.4]) + corners(7.4, 2.5) },
  warehouse: { size: 22, body: roof([-9.5, -6, 9.5, 0]) + roof([-9.5, 0, 9.5, 6], PALE) },
  house: { size: 11, body: roof([-8.5, -5.5, 8.5, 5.5]) },
  // A castle's courtyard: stalls under a long roof, a long block of rooms, a small nave
  // with its apse, a great hall with buttresses
  stable: { size: 18, body: roof([-9.5, -5, 9.5, 5], '#8b6a4c') + `<path d="M-6 0V5M-3 0V5M0 0V5M3 0V5M6 0V5" ${faint}/>` },
  barracks: { size: 20, body: roof([-9.5, -4.5, 9.5, 4.5], PALE) + `<path d="M-4.5 -4.5V4.5M4.5 -4.5V4.5" fill="none" ${faint}/>` },
  chapel: { size: 16, body: `<path d="M5 -4.4A4.4 4.4 0 0 1 5 4.4Z" fill="${SLATE}" ${edge}/>` + roof([-9.4, -4.4, 5, 4.4]) + `<path d="M-6 -1.8V1.8M-7.8 0H-4.2" stroke="#e9e0c9" stroke-width=".9"/>` },
  hall: {
    size: 22,
    body: [-6, -2, 2, 6].map(x => flat([x - 0.8, -6.8, x + 0.8, 6.8])).join('') + roof([-9.5, -5.2, 9.5, 5.2]),
  },
  well: {
    size: 7,
    body: `<circle r="7" fill="#d9cfb8" ${line}/><circle r="4" fill="#8fb4cc" ${line}/><path d="M-8 0H8" stroke="${INK}" stroke-width="1"/>`,
  },
  fountain: {
    size: 8,
    body: `<circle r="9" fill="#d9cfb8" ${line}/><circle r="6" fill="#8db3c4" ${line}/><circle r="1.8" fill="#d9cfb8" ${thin}/>`,
  },
  tree: { size: 8, body: tree('M8.6 .6C9 4 6.6 6.2 3.8 7.8C.6 9.6 -3.4 9 -5.8 6.4C-8.4 5 -9.2 1.6 -7.8 -1.4C-7.4 -5 -4.4 -7.6 -1 -8C2.4 -9.6 6.2 -7.6 7 -4.4C8.2 -3 8.6 -1.2 8.6 .6Z', '#86a35f') },
  'tree-2': { size: 8, body: tree('M7.8 -2C9.4 .8 8.4 4.6 5.6 6.2C3.6 8.8 -.4 9.4 -3 7.6C-6.4 7.4 -8.8 4.2 -8 1C-9 -2.4 -6.6 -6 -3.4 -6.6C-.8 -9 3.4 -8.6 5 -5.8C6.6 -5 7.6 -3.6 7.8 -2Z', '#7b9a58') },
  'tree-3': { size: 8, body: tree('M8 1.8C7.8 5.6 4.6 8 1.4 7.8C-1.6 9.6 -5.4 8 -6.4 5C-9 3 -9 -1 -6.8 -3.2C-6 -6.6 -2.4 -8.8 .8 -7.8C4.2 -8.4 7.4 -5.8 7.4 -2.6C8.2 -1.2 8.4 .4 8 1.8Z', '#93ad69') },
  mill: {
    size: 14,
    body: `${[0, 90, 180, 270].map(a => `<path d="M-1.5 -2V-10H1.5V-2Z" transform="rotate(${a + 20})" fill="#e9e0c9" ${thin}/>`).join('')}<circle r="4.5" fill="#b5654a" ${line}/><circle r="1" fill="${INK}"/>`,
  },
  // Its wheel to the right, from above: in the stream
  'water-mill': {
    size: 18,
    body: `<path d="M-10 -6H3V6H-10Z" fill="#9c6b45" ${line}/><path d="M-10 0H3" ${thin}/><path d="M-10 0H3V6H-10Z" fill="${DARK}" opacity=".2"/><path d="M3 0H5" stroke="${INK}" stroke-width="1.2"/><path d="M4.8 -6.5H8.8V6.5H4.8Z" fill="#c9a878" ${line}/><path d="M4.8 -4.3H8.8M4.8 -2.1H8.8M4.8 0H8.8M4.8 2.1H8.8M4.8 4.3H8.8" ${line}/>`,
  },
  barn: {
    size: 16,
    body: `<path d="M-9 -6H9V6H-9Z" fill="#8b5e3c" ${line}/><path d="M-9 0H9" ${thin}/><path d="M-2 6V3H2V6" fill="#6e4a2f" ${thin}/>`,
  },
  haystack: {
    size: 6,
    body: `<circle r="8" fill="#d9b85c" ${line}/><path d="M0 -5A5 5 0 1 1 -4 3M0 -2A2 2 0 1 1 -1.5 1.3" fill="none" ${thin}/>`,
  },
  boat: {
    size: 9,
    body: `<path d="M-9 0C-5 -4 4 -4 9 0C4 4 -5 4 -9 0Z" fill="#8f6a3f" ${line}/><path d="M-6 0C-3 -2 3 -2 6 0C3 2 -3 2 -6 0Z" fill="#b49a76" ${thin}/><path d="M-2 -2V2M2 -2V2" ${thin}/>`,
  },
  quarry: {
    size: 26,
    body: `<path d="M-9 -4L-5 -9L4 -8L9 -2L7 7L-3 9L-9 4Z" fill="#c9bfae" ${line}/><path d="M-6 -3L-3 -6L3 -5L6 -1L4 5L-2 6L-6 2Z" fill="#b5aa96" ${thin}/><path d="M-2 -2L1 -3L3 0L0 2Z" fill="#9c958a" ${thin}/>`,
  },
  graveyard: {
    size: 22,
    body: `<path d="M-9 -9H9V9H-9Z" fill="#c4cfa2" stroke="${INK}" stroke-width=".7" stroke-dasharray="1.6 .9"/>${[-5, 0, 5].flatMap(x => [-4, 2].map(y => `<path d="M${x - 1} ${y}H${x + 1}V${y + 3}H${x - 1}Z" fill="#b9b3a6" ${thin}/>`)).join('')}`,
  },
};

// The <symbol>s to put in <defs>, once each
export function symbolDefs(ids: Iterable<TopSymbol>): string {
  return [...new Set(ids)].map(id => `<symbol id="top-${id}" viewBox="-10 -10 20 20" overflow="visible">${TOP_SYMBOLS[id].body}</symbol>`).join('');
}

const LANDMARK_IDS = new Set<TopSymbol>(['palace', 'temple', 'inn', 'tower', 'wizard-tower', 'keep', 'warehouse', 'house', 'stable', 'barracks', 'chapel', 'hall']);

// One symbol, centred on a point, size the half width, angle in radians
export function placeSymbol(id: TopSymbol, [x, y]: Point, size: number, angle = 0): string {
  const turn = angle ? ` transform="rotate(${((angle * 180) / Math.PI).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"` : '';
  const width = LANDMARK_IDS.has(id) ? ` stroke-width="${((1.2 + size * 0.015) * (10 / size)).toFixed(2)}"` : '';
  return `<use href="#top-${id}"${width} x="${(x - size).toFixed(1)}" y="${(y - size).toFixed(1)}" width="${(2 * size).toFixed(1)}" height="${(2 * size).toFixed(1)}"${turn}/>`;
}

// Its shadow on the ground: the same outline, dark, a little lower.
const SHADES: Partial<Record<TopSymbol, string>> = {
  palace: rect([-9.5, -8, 9.5, -4]) + rect([-9.5, -4, -5.5, 8.5]) + rect([5.5, -4, 9.5, 8.5]),
  temple: rect([-10, -4.6, 9, 4.6]) + rect([0, -7.5, 4.6, 7.5]),
  inn: rect([-9, -6.5, 9, 0]) + rect([2.6, 0, 9, 7.5]),
  tower: 'M-8 0A8 8 0 1 0 8 0A8 8 0 1 0 -8 0Z',
  'wizard-tower': 'M-8.5 0A8.5 8.5 0 1 0 8.5 0A8.5 8.5 0 1 0 -8.5 0Z',
  keep: rect([-9.4, -9.4, 9.4, 9.4]),
  warehouse: rect([-9.5, -6, 9.5, 6]),
  house: rect([-8.5, -5.5, 8.5, 5.5]),
  stable: rect([-9.5, -5, 9.5, 5]),
  barracks: rect([-9.5, -4.5, 9.5, 4.5]),
  chapel: rect([-9.4, -4.4, 8, 4.4]),
  hall: rect([-9.5, -6.8, 9.5, 6.8]),
  barn: rect([-9, -6, 9, 6]),
  'water-mill': rect([-10, -6, 3, 6]),
};
export function placeShade(id: TopSymbol, [x, y]: Point, size: number, angle = 0): string {
  const d = SHADES[id];
  if (!d) return '';
  const by = 2 + size * 0.06;
  return `<path d="${d}" transform="translate(${(x + by * 0.7).toFixed(1)} ${(y + by * 1.2).toFixed(1)}) rotate(${((angle * 180) / Math.PI).toFixed(1)}) scale(${(size / 10).toFixed(2)})" fill="${DARK}" opacity=".3"/>`;
}
