// Furniture and fittings of interiors, seen from above, in the same ink and box (-10 to 10)
// as the buildings. Size: a usual half width in picture units of an interior (about 50 a
// metre); the builder scales them to the room.

export const FURNITURE_IDS = [
  'table', 'chair', 'bench', 'bed', 'chest', 'wardrobe', 'barrel', 'crate', 'sack', 'shelves',
  'hearth', 'oven', 'counter', 'bar', 'anvil', 'forge', 'workbench', 'potters-wheel', 'kiln', 'loom',
  'altar', 'pew', 'statue', 'pillar', 'rug', 'desk', 'bookcase', 'weapon-rack', 'stall', 'hay',
  'stairs', 'trapdoor', 'well', 'cart', 'door', 'secret-door', 'window',
  // Dungeons
  'sarcophagus', 'bones', 'rubble', 'brazier', 'cage', 'chains', 'pool', 'bedroll', 'campfire', 'shaft', 'ladder', 'portcullis', 'throne', 'stone-door', 'steps',
  // Caves
  'stalagmite', 'fungus', 'crystals', 'nest', 'mine-cart', 'rails', 'prop', 'slope',
] as const;
export type Furniture = (typeof FURNITURE_IDS)[number];

const INK = '#5d5348';
const line = `stroke="${INK}" stroke-width=".7" stroke-linejoin="round" stroke-linecap="round"`;
const thin = `stroke="${INK}" stroke-width=".4" stroke-linecap="round"`;
const WOOD = '#a07a4e';
const DARK = '#7a5a38';
const LIGHT = '#c9a878';
const STONE = '#9c958a';
const CLOTH = '#8f4a3f';
const BONE = '#e6dcc4';
const IRON = '#6f6a66';
const WATER = '#7d9aa6';

const rect = (x: number, y: number, w: number, h: number, fill: string, style = line) => `<path d="M${x} ${y}h${w}v${h}h${-w}Z" fill="${fill}" ${style}/>`;
const planks = (x: number, y: number, w: number, h: number, n: number) =>
  `<path d="${Array.from({ length: n - 1 }, (_, i) => `M${x} ${(y + ((i + 1) * h) / n).toFixed(2)}h${w}`).join('')}" ${thin}/>`;

export const FURNITURE: Record<Exclude<Furniture, 'well'>, { size: number; body: string }> = {
  table: { size: 40, body: `${rect(-9, -5, 18, 10, WOOD)}${planks(-9, -5, 18, 10, 3)}` },
  chair: { size: 12, body: `${rect(-6, -6, 12, 12, LIGHT)}${rect(-6, -9, 12, 3, DARK)}` },
  bench: { size: 35, body: `${rect(-9.5, -2.5, 19, 5, WOOD)}<path d="M-9.5 0h19" ${thin}/>` },
  bed: {
    size: 42,
    body: `${rect(-6, -9.5, 12, 19, DARK)}${rect(-5, -8.5, 10, 17, '#e9e0c9', thin)}${rect(-4, -8, 8, 3.5, '#f4efe2', thin)}${rect(-5, -1, 10, 9.5, CLOTH, thin)}<path d="M-5 2h10M-5 5h10" ${thin}/>`,
  },
  chest: { size: 18, body: `${rect(-9, -6, 18, 12, DARK)}${rect(-9, -6, 18, 12, 'none', thin)}<path d="M-9 -1h18M-3 -6v12M3 -6v12" ${thin}/><circle cy="2.5" r="1.3" fill="#e0c46a" ${thin}/>` },
  wardrobe: { size: 30, body: `${rect(-9.5, -5, 19, 10, DARK)}<path d="M0 -5v10M-9.5 2h19" ${thin}/><circle cx="-1.5" r=".8" fill="#e0c46a"/><circle cx="1.5" r=".8" fill="#e0c46a"/>` },
  barrel: {
    size: 16,
    body: `<circle r="9" fill="${WOOD}" ${line}/><circle r="6.5" fill="${LIGHT}" ${thin}/><circle r="9" fill="none" stroke="${INK}" stroke-width="1.3" stroke-dasharray="0"/><circle r="1.2" fill="${DARK}"/>`,
  },
  crate: { size: 16, body: `${rect(-9, -9, 18, 18, LIGHT)}<path d="M-9 -9L9 9M9 -9L-9 9" ${thin}/>${rect(-9, -9, 18, 18, 'none', thin)}` },
  sack: { size: 12, body: `<path d="M-7 -5C-9 2 -7 9 0 9C7 9 9 2 7 -5C5 -9 -5 -9 -7 -5Z" fill="#d9c79f" ${line}/><path d="M-3 -6C-1 -4 1 -4 3 -6" fill="none" ${thin}/>` },
  shelves: { size: 35, body: `${rect(-9.5, -3, 19, 6, WOOD)}${[-6, -1.5, 3.5].map(x => rect(x, -2, 2.5, 4, ['#8f4a3f', '#5f6b8f', '#7f8f4f'][Math.round((x + 6) / 4.75)], thin)).join('')}` },
  hearth: {
    size: 38,
    body: `${rect(-9.5, -6, 19, 12, STONE)}${rect(-6, -6, 12, 7, '#3f3832', thin)}<path d="M-4 -1C-2 -5 -1 -2 0 -5C1 -2 2 -5 4 -1Z" fill="#e08a3a" ${thin}/><path d="M-9.5 1h19M-6 6v-5M0 6v-5M6 6v-5" ${thin}/>`,
  },
  oven: { size: 32, body: `<path d="M-9 6V-2A9 8 0 0 1 9 -2V6Z" fill="#b5654a" ${line}/><path d="M-4 6V1A4 3.5 0 0 1 4 1V6Z" fill="#3f3832" ${thin}/><path d="M-7 -3h14M-5 -7h10" ${thin}/>` },
  counter: { size: 55, body: `${rect(-9.5, -2.5, 19, 5, WOOD)}${planks(-9.5, -2.5, 19, 5, 2)}<circle cx="-5" r="1.4" fill="#e0c46a" ${thin}/><path d="M3 -1h3v2h-3Z" fill="#e9e0c9" ${thin}/>` },
  bar: { size: 65, body: `<path d="M-9.5 -3H6A3.5 3.5 0 0 1 9.5 0.5V9.5H6V0.5H-9.5Z" fill="${WOOD}" ${line}/>${[-7, -3, 1].map(x => `<circle cx="${x}" cy="-.8" r="1.1" fill="${LIGHT}" ${thin}/>`).join('')}` },
  anvil: { size: 16, body: `<path d="M-9 -3H4C7 -3 9 -1.5 9 0C9 1.5 7 3 4 3H-9L-6 0Z" fill="#6f6a66" ${line}/><path d="M-3 -3V3" ${thin}/>` },
  forge: {
    size: 38,
    body: `${rect(-9.5, -7, 19, 14, STONE)}<circle r="4.5" fill="#3f3832" ${thin}/><circle r="2.5" fill="#e08a3a"/><circle r="1" fill="#f2d36a"/>${rect(6, -7, 3.5, 14, '#7f786e', thin)}`,
  },
  workbench: { size: 42, body: `${rect(-9.5, -4, 19, 8, WOOD)}${planks(-9.5, -4, 19, 8, 3)}${rect(-7, -2.5, 4, 1.4, '#6f6a66', thin)}<path d="M2 1.5l4 -3" stroke="${INK}" stroke-width=".8"/>` },
  'potters-wheel': { size: 20, body: `<circle r="9" fill="${WOOD}" ${line}/><circle r="5" fill="#b5654a" ${thin}/><circle r="2.5" fill="#c98a6a" ${thin}/>` },
  kiln: { size: 32, body: `<circle r="9" fill="#b5654a" ${line}/><circle r="6" fill="#8f4a3f" ${thin}/><circle r="3" fill="#e08a3a" ${thin}/><path d="M-2 8.5V10H2V8.5" fill="#3f3832" ${thin}/>` },
  loom: { size: 36, body: `${rect(-9.5, -6, 19, 12, 'none')}${rect(-9.5, -6, 2, 12, WOOD, thin)}${rect(7.5, -6, 2, 12, WOOD, thin)}<path d="M-7.5 -4h15M-7.5 -2h15M-7.5 0h15M-7.5 2h15M-7.5 4h15" stroke="#8f4a3f" stroke-width=".6"/>` },
  altar: { size: 32, body: `${rect(-9.5, -4.5, 19, 9, '#d8ccb4')}${rect(-7, -2.5, 14, 5, '#e9e0c9', thin)}<circle cx="-5" r="1" fill="#e0c46a"/><circle cx="5" r="1" fill="#e0c46a"/><path d="M0 -2v4M-1.5 -.5h3" ${thin}/>` },
  pew: { size: 48, body: `${rect(-9.5, -2, 19, 4, WOOD)}${rect(-9.5, 2, 19, 1.4, DARK, thin)}` },
  statue: { size: 20, body: `${rect(-8, -8, 16, 16, '#d8ccb4')}<circle r="4.5" fill="#bdb5a8" ${line}/><circle cy="-1" r="1.8" fill="#d8d2c8" ${thin}/>` },
  pillar: { size: 13, body: `<circle r="9" fill="#bdb5a8" ${line}/><circle r="6" fill="#d8d2c8" ${thin}/>` },
  rug: { size: 55, body: `${rect(-9.5, -6, 19, 12, CLOTH)}${rect(-8, -4.5, 16, 9, '#b5654a', thin)}${rect(-5, -2, 10, 4, '#d9b85c', thin)}<path d="M-9.5 -6v12M9.5 -6v12" stroke="#e9e0c9" stroke-width=".6" stroke-dasharray=".4 .5"/>` },
  desk: { size: 32, body: `${rect(-9.5, -5, 19, 10, DARK)}${rect(-7, -3, 5, 6.5, '#f4efe2', thin)}<circle cx="5" cy="-1" r="1.2" fill="#3f3832"/><path d="M5 -1l2 -2.5" ${thin}/>` },
  bookcase: {
    size: 38,
    body: `${rect(-9.5, -3, 19, 6, DARK)}${[-9, -6.8, -4.6, -2.4, -0.2, 2, 4.2, 6.4].map((x, i) => rect(x, -2.2, 1.9, 4.4, ['#8f4a3f', '#5f6b8f', '#7f8f4f', '#c9a878'][i % 4], thin)).join('')}`,
  },
  'weapon-rack': { size: 34, body: `${rect(-9.5, -1.5, 19, 3, WOOD)}${[-7, -3, 1, 5].map(x => `<path d="M${x} -8V8" stroke="#6f6a66" stroke-width="1"/><path d="M${x - 1} -8L${x} -10L${x + 1} -8Z" fill="#9c958a" ${thin}/>`).join('')}` },
  stall: { size: 55, body: `${rect(-9.5, -9.5, 19, 19, '#d9c79f')}<path d="M-9.5 -9.5V9.5M9.5 -9.5V9.5M-9.5 -9.5H9.5" stroke="${DARK}" stroke-width="1.6"/><path d="M-5 -3l2 1M3 2l2 -1M-2 5l2 0" ${thin}/>` },
  hay: { size: 22, body: `<path d="M-9 -6C-6 -9 6 -9 9 -6C10 0 9 7 5 9H-5C-9 7 -10 0 -9 -6Z" fill="#d9b85c" ${line}/><path d="M-6 -4l3 2M1 -5l3 3M-4 2l3 1M3 3l3 -1" ${thin}/>` },
  stairs: {
    size: 55,
    body: `${rect(-9.5, -5, 19, 10, '#d8ccb4')}<path d="${Array.from({ length: 9 }, (_, i) => `M${-9.5 + (i + 1) * 1.9} -5v10`).join('')}" ${thin}/><path d="M-8 0H7M5 -2l2.5 2L5 2" fill="none" stroke="${INK}" stroke-width=".6"/>`,
  },
  trapdoor: { size: 22, body: `${rect(-8, -8, 16, 16, WOOD)}${planks(-8, -8, 16, 16, 4)}<circle cx="5" r="1.4" fill="none" stroke="${INK}" stroke-width=".6"/>` },
  cart: { size: 38, body: `${rect(-7, -6, 14, 12, WOOD)}${planks(-7, -6, 14, 12, 3)}${rect(-4, -9.5, 2, 3.5, DARK, thin)}${rect(-4, 6, 2, 3.5, DARK, thin)}<path d="M7 -2h3M7 2h3" stroke="${DARK}" stroke-width="1"/>` },
  // Openings: drawn across a wall, the wall's thickness the box's height
  door: { size: 22, body: `<path d="M-9 -2.5H9V2.5H-9Z" fill="#e9e0c9"/><path d="M-9 0A18 18 0 0 1 9 -8" fill="none" ${thin} stroke-dasharray="1 .8"/><path d="M-9 0L7 -8" stroke="${DARK}" stroke-width="1.4"/>` },
  'secret-door': { size: 22, body: `<path d="M-9 -2.5H9V2.5H-9Z" fill="#5d5348"/><path d="M-9 0H9" stroke="#e9e0c9" stroke-width=".9" stroke-dasharray="1.2 1.2"/><path d="M-1 -6h2v2h-2Z" fill="#c0504d"/>` },
  window: { size: 22, body: `<path d="M-9 -2.5H9V2.5H-9Z" fill="#e9e0c9"/><path d="M-9 0H9" stroke="#8fb4cc" stroke-width="1.4"/><path d="M-9 -2.5H9M-9 2.5H9" ${thin}/>` },
  // Dungeons
  sarcophagus: {
    size: 26,
    body: `<path d="M-5 -9.5H5L7 -6V9.5H-7V-6Z" fill="#bdb5a8" ${line}/><path d="M-4 -7.5H4L5.5 -5V7.5H-5.5V-5Z" fill="#d8d2c8" ${thin}/><path d="M0 -5V5M-2.5 -2h5" ${thin}/>`,
  },
  bones: {
    size: 14,
    body: `<path d="M-7 -4L5 3M-5 5L6 -5" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/><path d="M-7 -4L5 3M-5 5L6 -5" stroke="${BONE}" stroke-width="1.8" stroke-linecap="round"/><circle cx="-6" cy="5" r="2.8" fill="${BONE}" ${line}/><circle cx="-6.9" cy="4.6" r=".6" fill="${INK}"/><circle cx="-5.1" cy="4.6" r=".6" fill="${INK}"/>`,
  },
  rubble: {
    size: 26,
    body: `<path d="M-9 2L-6 -3L-2 -1L-3 4Z" fill="${STONE}" ${line}/><path d="M0 -7L5 -6L4 -1L-1 -2Z" fill="#bdb5a8" ${line}/><path d="M2 2L8 1L9 6L3 8Z" fill="${STONE}" ${line}/><path d="M-6 6L-3 5L-2 8L-5 9Z" fill="#bdb5a8" ${thin}/><circle cx="-1" cy="5" r="1" fill="${STONE}" ${thin}/><circle cx="6" cy="-2.5" r=".8" fill="${STONE}" ${thin}/>`,
  },
  brazier: { size: 14, body: `<circle r="8" fill="${IRON}" ${line}/><circle r="5.5" fill="#3f3832" ${thin}/><circle r="3.5" fill="#e08a3a"/><circle r="1.6" fill="#f2d36a"/>` },
  cage: { size: 24, body: `${rect(-8, -8, 16, 16, '#3f383255')}<path d="M-4 -8V8M0 -8V8M4 -8V8M-8 -4H8M-8 0H8M-8 4H8" stroke="${IRON}" stroke-width=".8"/>${rect(-8, -8, 16, 16, 'none')}` },
  chains: {
    size: 14,
    body: `${[-6, -2, 2, 6].map((y, i) => `<ellipse cx="${i % 2 ? 1 : -1}" cy="${y}" rx="2.4" ry="1.6" fill="none" stroke="${IRON}" stroke-width="1"/>`).join('')}<circle cy="-9" r="1.4" fill="${IRON}"/>`,
  },
  pool: { size: 40, body: `<path d="M-9 -2C-9 -8 -2 -9.5 3 -8C9 -6 9.5 0 8 4C6 9 -2 9.5 -6 7C-9 5 -9 2 -9 -2Z" fill="${WATER}" ${line}/><path d="M-5 -1C-3 -2 -1 0 1 -1M0 4C2 3 4 5 6 4" fill="none" stroke="#c9dbe2" stroke-width=".6"/>` },
  bedroll: { size: 26, body: `${rect(-4, -9, 8, 18, '#7f8f4f')}${rect(-4, -9, 8, 4, '#a8b57a', thin)}<path d="M-4 -1h8M-4 3h8" ${thin}/>` },
  campfire: {
    size: 16,
    body: `${[0, 60, 120, 180, 240, 300].map(a => `<circle cx="${(7 * Math.cos((a * Math.PI) / 180)).toFixed(2)}" cy="${(7 * Math.sin((a * Math.PI) / 180)).toFixed(2)}" r="2" fill="${STONE}" ${thin}/>`).join('')}<path d="M-4 -2L4 2M-4 2L4 -2" stroke="${DARK}" stroke-width="1.4"/><path d="M-3 1C-2 -3 -1 -1 0 -4C1 -1 2 -3 3 1C2 3 -2 3 -3 1Z" fill="#e08a3a" ${thin}/>`,
  },
  shaft: { size: 22, body: `<circle r="9" fill="${STONE}" ${line}/><circle r="7" fill="#2a2520" ${thin}/><circle r="4" fill="#15120f"/><path d="M-7 0A7 7 0 0 1 0 -7" fill="none" stroke="#5d5348" stroke-width=".6"/>` },
  ladder: { size: 26, body: `<path d="M-3.5 -9.5V9.5M3.5 -9.5V9.5" stroke="${DARK}" stroke-width="1.3"/><path d="${[-7, -3.5, 0, 3.5, 7].map(y => `M-3.5 ${y}H3.5`).join('')}" stroke="${WOOD}" stroke-width="1"/>` },
  throne: { size: 18, body: `${rect(-8, -9, 16, 6, '#8f4a3f')}${rect(-7, -3, 14, 11, '#b5654a')}${rect(-5, -2, 10, 8, '#d9b85c', thin)}${rect(-9, -4, 2.5, 11, DARK, thin)}${rect(6.5, -4, 2.5, 11, DARK, thin)}` },
  // Across a wall, like a door: a leaf between two jambs
  'stone-door': { size: 30, body: `${rect(-6.5, -2.4, 13, 4.8, WOOD)}<path d="M-6.5 0H6.5" ${thin}/>${rect(-9.5, -4, 3.4, 8, '#cbbfa5')}${rect(6.1, -4, 3.4, 8, '#cbbfa5')}` },
  // Down from the surface, narrower as they go
  steps: { size: 34, body: `<path d="M-9 -8H9M-7.6 -4H7.6M-6.2 0H6.2M-4.8 4H4.8M-3.4 8H3.4" ${line} fill="none"/>` },
  // Caves
  stalagmite: { size: 17, body: `<path d="M-7 -3L-2 -8L5 -6L8 1L4 7L-4 7L-8 3Z" fill="#bdb5a8" ${line}/><path d="M-3 -1L0 -4L3 -1L2 3L-2 3Z" fill="#e4ddd0" ${thin}/><path d="M-7 -3L-3 -1M5 -6L3 -1M4 7L2 3M-8 3L-2 3" ${thin}/>` },
  fungus: {
    size: 18,
    body: `<circle cx="-4" cy="2" r="5" fill="#b0705c" ${line}/><circle cx="5" cy="-4" r="4" fill="#c48a6c" ${line}/><circle cx="5" cy="5.5" r="2.8" fill="#b0705c" ${line}/><path d="M-6 1h.1M-3 4.5h.1M-3 0h.1M4 -5h.1M6.5 -3h.1M5 5.5h.1" stroke="#f1e6d0" stroke-width="1.4" stroke-linecap="round"/>`,
  },
  crystals: { size: 18, body: `<path d="M-8 4L-5 -5L-1 3Z" fill="#9db8c9" ${line}/><path d="M-3 6L1 -9L5 5Z" fill="#b9cfdb" ${line}/><path d="M3 7L8 -2L9 6Z" fill="#8aa7ba" ${line}/><path d="M-5 -5L-4.5 4M1 -9L1.5 5.5M8 -2L7 6.5" ${thin}/>` },
  nest: {
    size: 40,
    body: `<path d="M-9 -1C-9 -7 -3 -9 2 -8.5C8 -8 9.5 -2 8.5 3C7 8 1 9.5 -4 8C-8 6.5 -9 3 -9 -1Z" fill="#a88c5c" ${line}/><path d="M-5.5 0C-5.5 -4 -2 -5.5 1 -5C5 -4.5 6 -1 5 2C4 5 0 6 -3 5C-5 4 -5.5 2 -5.5 0Z" fill="#7d6540" ${thin}/><path d="M-8 -4L-3 -7M-8.5 3L-5 6M3 -8L7 -4M8 1L5.5 6M-1 8.5L4 7M-6 -6L-8 0" ${thin}/><path d="M-2 -1L1 1M-1 2L2 -1" stroke="${BONE}" stroke-width="1" stroke-linecap="round"/>`,
  },
  'mine-cart': { size: 20, body: `${rect(-8, -5.5, 16, 11, IRON)}${rect(-6.5, -4, 13, 8, '#4a443f', thin)}<path d="M-5 1L-3 -3L0 -1L2 -3L5 0L4 3L-3 3Z" fill="${STONE}" ${thin}/><path d="M-6 -7h3M3 -7h3M-6 7h3M3 7h3" stroke="${INK}" stroke-width="1.6"/>` },
  rails: { size: 60, body: `<path d="${[-8, -5, -2, 1, 4, 7].map(x => `M${x} -2.2V2.2`).join('')}" stroke="${DARK}" stroke-width=".9"/><path d="M-9.5 -1.3H9.5M-9.5 1.3H9.5" stroke="${IRON}" stroke-width=".5"/>` },
  prop: { size: 16, body: `${rect(-9, -2, 18, 4, WOOD)}${rect(-9, -4, 4, 8, DARK, thin)}${rect(5, -4, 4, 8, DARK, thin)}` },
  slope: { size: 40, body: `<path d="M-9 -5C-4 -6 4 -5 9 -3V3C4 5 -4 6 -9 5Z" fill="#cbbfa5" ${line}/><path d="M-6 -4.5C-5 -2 -5 2 -6 4.5M-3 -4C-2 -2 -2 2 -3 4M0 -3.5C1 -1.5 1 1.5 0 3.5M3 -3C4 -1 4 1 3 3M6 -2.5C6.6 -1 6.6 1 6 2.5" fill="none" ${thin}/>` },
  // An opening: across a wall, like a door
  portcullis: { size: 22, body: `<path d="M-9 -2.5H9V2.5H-9Z" fill="#e9e0c9"/><path d="M-9 0H9" stroke="${IRON}" stroke-width="1.2"/><path d="${[-7, -3.5, 0, 3.5, 7].map(x => `M${x} -2V2`).join('')}" stroke="${IRON}" stroke-width=".9"/>` },
};
