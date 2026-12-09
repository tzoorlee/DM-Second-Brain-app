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
  'well', 'mill', 'barn', 'haystack', 'boat', 'quarry', 'graveyard',
  ...FURNITURE_IDS.filter((id): id is Exclude<(typeof FURNITURE_IDS)[number], 'well'> => id !== 'well'),
] as const;
export type TopSymbol = (typeof TOP_SYMBOL_IDS)[number];

const INK = '#5d5348';
const line = `stroke="${INK}" stroke-width=".7" stroke-linejoin="round" stroke-linecap="round"`;
const thin = `stroke="${INK}" stroke-width=".4" stroke-linecap="round"`;

export const TOP_SYMBOLS: Record<TopSymbol, { size: number; body: string }> = {
  ...FURNITURE,
  palace: {
    size: 30,
    body: `<path d="M-9 -9H9V9H-9ZM-4.5 -4.5V4.5H4.5V-4.5Z" fill="#8f5a46" fill-rule="evenodd" ${line}/><path d="M-4.5 -4.5H4.5V4.5H-4.5Z" fill="#e9e0c9" ${line}/><circle r="1.6" fill="#8fb4cc" ${thin}/><path d="M-9 -9L-4.5 -4.5M9 -9L4.5 -4.5M9 9L4.5 4.5M-9 9L-4.5 4.5" fill="none" ${thin}/>`,
  },
  temple: {
    size: 26,
    body: `<path d="M-9 -5H-5V-9H5V-5H9V5H5V9H-5V5H-9Z" fill="#d8ccb4" ${line}/><circle r="5" fill="#b9a98f" ${line}/><circle r="2" fill="#d8ccb4" ${thin}/><path d="M0 -5V-2M0 2V5M-5 0H-2M2 0H5" ${thin}/>`,
  },
  inn: {
    size: 16,
    body: `<path d="M-9 -6H9V6H-9Z" fill="#8f6a3f" ${line}/><path d="M-9 0H9M-9 -6L-5 0L-9 6M9 -6L5 0L9 6" fill="none" ${thin}/><circle cx="6" cy="7.5" r="2" fill="#e0b95a" ${line}/>`,
  },
  tower: {
    size: 13,
    body: `<circle r="9" fill="#9c958a" ${line}/><circle r="9" fill="none" stroke="${INK}" stroke-width="1.6" stroke-dasharray="1.8 1.6"/><circle r="4.5" fill="#7f786e" ${line}/>`,
  },
  'wizard-tower': {
    size: 14,
    body: `<circle r="9" fill="#9c958a" ${line}/><circle r="7" fill="#5f6b8f" ${line}/><path d="M0 -7V7M-7 0H7M-5 -5L5 5M5 -5L-5 5" ${thin}/><path d="M0 -2.6L.8 -.8L2.6 0L.8 .8L0 2.6L-.8 .8L-2.6 0L-.8 -.8Z" fill="#e0c46a" ${thin}/>`,
  },
  keep: {
    size: 24,
    body: `<path d="M-8 -8H8V8H-8Z" fill="#9c958a" ${line}/><path d="M-4 -4H4V4H-4Z" fill="#7f786e" ${line}/>${[[-8, -8], [8, -8], [8, 8], [-8, 8]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#a8a094" ${line}/>`).join('')}`,
  },
  warehouse: {
    size: 22,
    body: `<path d="M-9 -6H9V6H-9Z" fill="#9a8a70" ${line}/><path d="M-9 0H9M-3 -6V6M3 -6V6" fill="none" ${thin}/>`,
  },
  house: {
    size: 11,
    body: `<path d="M-8 -5.5H8V5.5H-8Z" fill="#a85a43" ${line}/><path d="M-8 0H8" ${thin}/>`,
  },
  // A castle's courtyard: stalls under a long roof, a long block of rooms, a small nave
  // with its apse, a great hall with buttresses
  stable: {
    size: 18,
    body: `<path d="M-9 -5H9V5H-9Z" fill="#8b5e3c" ${line}/><path d="M-9 0H9" ${thin}/><path d="M-6 0V5M-3 0V5M0 0V5M3 0V5M6 0V5" ${thin}/>`,
  },
  barracks: {
    size: 20,
    body: `<path d="M-9 -4.5H9V4.5H-9Z" fill="#9a7b5c" ${line}/><path d="M-9 0H9" ${thin}/><path d="M-4.5 -4.5V4.5M4.5 -4.5V4.5" fill="none" ${thin}/>`,
  },
  chapel: {
    size: 16,
    body: `<path d="M-9 -4.5H4V4.5H-9Z" fill="#d8ccb4" ${line}/><path d="M4 -4.5A4.5 4.5 0 0 1 4 4.5Z" fill="#b9a98f" ${line}/><path d="M-9 0H4M-5 -1.6V1.6M-6.6 0H-3.4" fill="none" ${thin}/>`,
  },
  hall: {
    size: 22,
    body: `<path d="M-9 -5H9V5H-9Z" fill="#a8a094" ${line}/><path d="M-9 0H9" ${thin}/>${[-6, -2, 2, 6].flatMap(x => [`<path d="M${x - 0.8} -6.6H${x + 0.8}V-5H${x - 0.8}Z" fill="#9c958a" ${thin}/>`, `<path d="M${x - 0.8} 5H${x + 0.8}V6.6H${x - 0.8}Z" fill="#9c958a" ${thin}/>`]).join('')}`,
  },
  well: {
    size: 7,
    body: `<circle r="7" fill="#d9cfb8" ${line}/><circle r="4" fill="#8fb4cc" ${line}/><path d="M-8 0H8" stroke="${INK}" stroke-width="1"/>`,
  },
  mill: {
    size: 14,
    body: `${[0, 90, 180, 270].map(a => `<path d="M-1.5 -2V-10H1.5V-2Z" transform="rotate(${a + 20})" fill="#e9e0c9" ${thin}/>`).join('')}<circle r="4.5" fill="#b5654a" ${line}/><circle r="1" fill="${INK}"/>`,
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

// One symbol, centred on a point, size the half width, angle in radians
export function placeSymbol(id: TopSymbol, [x, y]: Point, size: number, angle = 0): string {
  const turn = angle ? ` transform="rotate(${((angle * 180) / Math.PI).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"` : '';
  return `<use href="#top-${id}" x="${(x - size).toFixed(1)}" y="${(y - size).toFixed(1)}" width="${(2 * size).toFixed(1)}" height="${(2 * size).toFixed(1)}"${turn}/>`;
}
