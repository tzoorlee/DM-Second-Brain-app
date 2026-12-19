import { hash } from '../city/geometry';
import { hatching } from '../dungeon/ink';
import type { Point } from '../region/geography';
import { placeSymbol, symbolDefs, TopSymbol } from '../symbols/top';
import { footprint } from './arrange';
import { BuiltFloor, buildInterior, floorOutline } from './build';
import type { InteriorPlan, Level, RoomKind } from './plan';

// Draws a building's floors, lowest first, side by side or on two rows, in colour on the paper
// of the other maps. A floor below ground has a dungeon's ink around it. No names and no text:
// the Atlas's labels carry the floors' and rooms' names.

// Raised when the same plan is drawn differently: maps saved with another look keep their
// picture, and wait for the DM to redraw them
export const LOOK = 3;

export const INTERIOR_WIDTH = 3000;
export const INTERIOR_HEIGHT = 2000;

const INK = '#4a3b2d';
const PAPER = '#e6dcc3';
// Under the strokes
const WASH = '#c3b696';
const WALL = '#8c7a63';
const MARGIN = 100;
// Between two floors: room for the ink of both, and for the name of the one below
const GAP = 170;
const ROW_GAP = 190;
// What is around a floor and still its own, for the editor: less than half a gap
export const AROUND = 82;
const OUTER = 24;
const INNER = 10;
// Half a door, and half a window
const DOOR = 21;
const WINDOW = 22;

const WOOD: RoomKind[] = ['common-room', 'bedroom', 'hall', 'study', 'library', 'shop-floor', 'corridor', 'guard-room', 'chapel', 'barracks'];
const floorOf = (kind: RoomKind, level: Level) => (level === 'cellar' ? 'flags' : kind === 'stable' ? 'straw' : kind === 'yard' ? 'grass' : WOOD.includes(kind) ? 'planks' : 'flags');
const TONES = { planks: 3, flags: 2, straw: 1, grass: 1 };
// Pieces seen round from above
const ROUND: readonly TopSymbol[] = ['barrel', 'sack', 'pillar', 'kiln', 'potters-wheel', 'well', 'hay'];

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');
const bounds = (poly: Point[]) => ({ x0: Math.min(...poly.map(p => p[0])), y0: Math.min(...poly.map(p => p[1])), x1: Math.max(...poly.map(p => p[0])), y1: Math.max(...poly.map(p => p[1])) });

interface Frame {
  id: string;
  level: Level;
  // In picture pixels
  left: number;
  top: number;
  scale: number;
}

// A floor's place in the picture: the cell it stands in, as large as the building, and itself,
// in the middle of it when it is smaller. Older looks drew every floor as large as the building.
const framed = (plan: InteriorPlan, look: number, cell: (i: number) => { left: number; top: number; scale: number }): (Frame & { b: ReturnType<typeof bounds> })[] => {
  const all = bounds(floorOutline(plan));
  return plan.floors.map((f, i) => {
    const b = look < 3 ? all : bounds(floorOutline(plan, f));
    const { left, top, scale } = cell(i);
    const [w, h] = [all.x1 - all.x0 - (b.x1 - b.x0), all.y1 - all.y0 - (b.y1 - b.y0)];
    return { id: f.id, level: f.level, left: left + (w / 2 - b.x0) * scale, top: top + (h / 2 - b.y0) * scale, scale, b };
  });
};

// Where each floor goes in the picture: all at one scale, on the rows that make them largest
function frames(plan: InteriorPlan, look = LOOK) {
  const b = bounds(floorOutline(plan));
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  const n = plan.floors.length;
  let [scale, cols] = [0, n];
  for (let c = n; c > 0; c--) {
    const rows = Math.ceil(n / c);
    const s = Math.min((INTERIOR_WIDTH - 2 * MARGIN - GAP * (c - 1)) / (c * w), (INTERIOR_HEIGHT - MARGIN - ROW_GAP * rows) / (rows * h));
    if (s > scale) [scale, cols] = [s, c];
  }
  const rows = Math.ceil(n / cols);
  const top = (INTERIOR_HEIGHT - MARGIN - rows * (h * scale + ROW_GAP)) / 2 + ROW_GAP;
  return framed(plan, look, i => {
    const row = Math.floor(i / cols);
    const here = Math.min(cols, n - row * cols);
    const left = (INTERIOR_WIDTH - here * w * scale - GAP * (here - 1)) / 2;
    return { left: left + (i - row * cols) * (w * scale + GAP), top: top + row * (h * scale + ROW_GAP), scale };
  });
}

// The first look's, to find the rooms in the pictures it left: one row, whatever the floors
function firstFrames(plan: InteriorPlan) {
  const b = bounds(floorOutline(plan));
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  const n = plan.floors.length;
  const scale = Math.min((INTERIOR_WIDTH - 240 - 140 * (n - 1)) / (n * w), (INTERIOR_HEIGHT - 340) / h);
  const left = (INTERIOR_WIDTH - n * w * scale - 140 * (n - 1)) / 2;
  const top = 220 + (INTERIOR_HEIGHT - 340 - h * scale) / 2;
  return framed(plan, 1, i => ({ left: left + i * (w * scale + 140), top, scale }));
}

// Each floor's place in the picture, in percent. `look`: which one the picture has.
export function floorFrames(plan: InteriorPlan, look = LOOK): { id: string; level: Level; x: number; y: number; w: number; h: number }[] {
  return (look === 1 ? firstFrames(plan) : frames(plan, look)).map(({ b, ...f }) => ({
    id: f.id,
    level: f.level,
    x: ((f.left + b.x0 * f.scale) / INTERIOR_WIDTH) * 100,
    y: ((f.top + b.y0 * f.scale) / INTERIOR_HEIGHT) * 100,
    w: (((b.x1 - b.x0) * f.scale) / INTERIOR_WIDTH) * 100,
    h: (((b.y1 - b.y0) * f.scale) / INTERIOR_HEIGHT) * 100,
  }));
}

// A point of a floor, in percent of the floor, to percent of the picture
export function toPicture(plan: InteriorPlan, floorId: string, [x, y]: [number, number], look = LOOK): [number, number] {
  const f = floorFrames(plan, look).find(q => q.id === floorId);
  if (!f) return [50, 50];
  return [f.x + (x / 100) * f.w, f.y + (y / 100) * f.h];
}

// A point of the picture, in percent, to percent of a floor: where a pin was dragged to
export function fromPicture(plan: InteriorPlan, floorId: string, [x, y]: [number, number], look = LOOK): [number, number] {
  const f = floorFrames(plan, look).find(q => q.id === floorId);
  if (!f) return [50, 50];
  const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
  return [clamp(((x - f.x) / f.w) * 100), clamp(((y - f.y) / f.h) * 100)];
}

export function interiorWarnings(plan: InteriorPlan): { id: string; problem: 'cramped' }[] {
  return buildInterior(plan).flatMap(f => f.cramped.map(id => ({ id, problem: 'cramped' as const })));
}

// Each room as built, in percent of the picture: the middle and the size of its largest
// rectangle
export function roomBoxes(plan: InteriorPlan, built: BuiltFloor[] = buildInterior(plan)): Map<string, { x: number; y: number; w: number; h: number }> {
  return new Map(
    frames(plan).flatMap((f, i) =>
      built[i].rooms.map(({ id, main: m }) => [
        id,
        {
          x: ((f.left + ((m.x0 + m.x1) / 2) * f.scale) / INTERIOR_WIDTH) * 100,
          y: ((f.top + ((m.y0 + m.y1) / 2) * f.scale) / INTERIOR_HEIGHT) * 100,
          w: (((m.x1 - m.x0) * f.scale) / INTERIOR_WIDTH) * 100,
          h: (((m.y1 - m.y0) * f.scale) / INTERIOR_HEIGHT) * 100,
        },
      ] as const),
    ),
  );
}

// A floor of its own tone for each room: never its neighbours', while there are enough
function tones(f: BuiltFloor, seed: number): Map<string, string> {
  const out = new Map<string, string>();
  const done: { box: ReturnType<typeof bounds>; fill: string }[] = [];
  for (const room of f.rooms.filter(q => q.merged === null)) {
    const box = bounds(room.poly);
    const floor = floorOf(room.kind, f.level);
    const near = new Set(done.filter(({ box: o }) => o.x0 <= box.x1 + 1 && box.x0 <= o.x1 + 1 && o.y0 <= box.y1 + 1 && box.y0 <= o.y1 + 1).map(d => d.fill));
    const first = Math.floor(hash(seed, 'tone', room.id) * TONES[floor]);
    const all = Array.from({ length: TONES[floor] }, (_, i) => `${floor}-${(first + i) % TONES[floor]}`);
    const fill = all.find(q => !near.has(q)) ?? all[0];
    done.push({ box, fill });
    out.set(room.id, fill);
  }
  return out;
}

function drawFloor(f: BuiltFloor, seed: number): string {
  const out: string[] = [];
  const outline = path(f.outline, true);
  const rooms = f.rooms.filter(r => r.merged === null);
  const fills = tones(f, seed);
  for (const r of rooms) out.push(`<path d="${path(r.poly, true)}" fill="url(#in-${fills.get(r.id)})"/>`);
  // A shadow along the upper and left walls of each room
  for (const r of rooms) {
    const clip = `in-${f.id}-${r.id}`;
    out.push(`<clipPath id="${clip}"><path d="${path(r.poly, true)}"/></clipPath><g clip-path="url(#${clip})"><path d="M-900 -900H4000V4000H-900Z${path(r.poly, true)}" fill="#4f3f2c" fill-rule="evenodd" opacity=".26" transform="translate(17 17)"/></g>`);
  }
  // Stairs and trapdoors under the furniture
  for (const s of f.stairs) {
    const b = bounds(s.poly);
    if (s.kind === 'trapdoor') {
      out.push(placeSymbol('trapdoor', [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], (b.x1 - b.x0) / 2));
      continue;
    }
    const across = b.x1 - b.x0 > b.y1 - b.y0;
    const steps: string[] = [];
    for (let t = 15; t < (across ? b.x1 - b.x0 : b.y1 - b.y0); t += 15) steps.push(across ? `M${(b.x0 + t).toFixed(1)} ${b.y0}V${b.y1}` : `M${b.x0} ${(b.y0 + t).toFixed(1)}H${b.x1}`);
    out.push(`<path d="${path(s.poly, true)}" fill="#ddd0b4" stroke="${INK}" stroke-width="3"/><path d="${steps.join('')}" stroke="${INK}" stroke-width="1.6"/>`);
  }
  const rugs = f.things.filter(t => t.kind === 'rug');
  const standing = f.things.filter(t => t.kind !== 'rug');
  for (const t of rugs) out.push(placeSymbol(t.kind, t.at, t.size, t.angle));
  // What stands on the floor has a little shadow too
  const shade = standing.map(t => {
    const b = footprint(t);
    const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
    if (t.kind === 'bar' || t.kind === 'weapon-rack') return '';
    return ROUND.includes(t.kind) ? `M${b.x0.toFixed(1)} ${t.at[1].toFixed(1)}a${(w / 2).toFixed(1)} ${(h / 2).toFixed(1)} 0 1 0 ${w.toFixed(1)} 0a${(w / 2).toFixed(1)} ${(h / 2).toFixed(1)} 0 1 0 ${(-w).toFixed(1)} 0Z` : `M${b.x0.toFixed(1)} ${b.y0.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}Z`;
  });
  out.push(`<path d="${shade.join('')}" fill="#4f3f2c" opacity=".24" transform="translate(4 5)"/>`);
  for (const t of standing) out.push(placeSymbol(t.kind, t.at, t.size, t.angle));
  // Walls over everything, then the openings in them
  out.push(`<path d="${f.walls.map(w => path(w)).join('')}" stroke="${INK}" stroke-width="${INNER}" stroke-linecap="square"/>`);
  out.push(`<path class="outline" d="${outline}" fill="none" stroke="${INK}" stroke-width="${OUTER}" stroke-linejoin="miter"/>`);
  out.push(`<path d="${outline}" fill="none" stroke="${WALL}" stroke-width="${OUTER - 11}" stroke-linejoin="miter"/>`);
  const block = ([x, y]: Point, along: boolean, l: number, t: number, style: string) => `<rect x="${(x - (along ? l : t)).toFixed(1)}" y="${(y - (along ? t : l)).toFixed(1)}" width="${2 * (along ? l : t)}" height="${2 * (along ? t : l)}" ${style}/>`;
  for (const w of f.windows) {
    const along = w.angle === 0;
    out.push(block(w.at, along, WINDOW, OUTER / 2, `fill="#e4ecec" stroke="${INK}" stroke-width="2.5"`));
    out.push(`<path d="${along ? `M${(w.at[0] - WINDOW).toFixed(1)} ${w.at[1].toFixed(1)}h${2 * WINDOW}` : `M${w.at[0].toFixed(1)} ${(w.at[1] - WINDOW).toFixed(1)}v${2 * WINDOW}`}" stroke="#7fa3b5" stroke-width="3"/>`);
  }
  for (const d of f.doors) {
    if (d.secret) {
      out.push(placeSymbol('secret-door', d.at, 24, d.angle));
      continue;
    }
    const along = d.angle === 0;
    out.push(block(d.at, along, DOOR + 1, (d.between[1] === null ? OUTER : INNER) / 2 + 1, `fill="${f.level === 'cellar' ? '#c9c3b6' : '#cfae7e'}"`));
    out.push(block(d.at, along, DOOR - 1, 3.5, `fill="#8a6238" stroke="${INK}" stroke-width="2"`));
  }
  return out.join('');
}

const planks = (id: number, base: string, [a, b, c]: string[], turn = '') =>
  `<pattern id="in-planks-${id}" width="180" height="48" patternUnits="userSpaceOnUse"${turn}><rect width="180" height="48" fill="${base}"/><rect width="110" height="16" fill="${a}"/><rect x="60" y="16" width="120" height="16" fill="${b}"/><rect y="32" width="90" height="16" fill="${c}"/><path d="M0 0H180M0 16H180M0 32H180M110 0v16M60 16v16M90 32v16" stroke="#a5875c" stroke-width="1.2"/></pattern>`;
const flags = (id: number, base: string, [a, b]: string[]) =>
  `<pattern id="in-flags-${id}" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="${base}"/><rect width="50" height="50" fill="${a}"/><rect x="50" y="50" width="50" height="50" fill="${b}"/><path d="M0 0H100M0 50H100M0 0V50M50 0V50M25 50V100M75 50V100" stroke="#a39b8c" stroke-width="1.6"/></pattern>`;
const FLOORS = [
  planks(0, '#cfae7e', ['#c8a573', '#d5b688', '#caa877']),
  planks(1, '#c9a674', ['#c19d6a', '#cfae7f', '#c4a06e'], ' patternTransform="rotate(90)"'),
  planks(2, '#bd9867', ['#b6905f', '#c4a072', '#b99463']),
  flags(0, '#cdc6b9', ['#c6bfb1', '#d2ccc0']),
  flags(1, '#c2bbad', ['#bbb3a4', '#c8c1b4']),
  '<pattern id="in-straw-0" width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill="#d9c79f"/><path d="M4 12l12 -5M26 8l9 5M12 32l13 -4M32 36l11 -6M2 42l9 3M28 22l6 -6" stroke="#b89f6a" stroke-width="1.6" stroke-linecap="round"/></pattern>',
  '<pattern id="in-grass-0" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="#c4cfa2"/><path d="M10 14l2 -6M14 14l3 -5M40 24l2 -6M44 24l3 -5M22 46l2 -6M26 46l3 -5M52 52l2 -6" stroke="#93a36b" stroke-width="1.5" stroke-linecap="round"/></pattern>',
].join('');

// Around a floor: ink for one below ground, a light shadow on the paper for the others.
// In picture pixels, so that the strokes are the same in every building.
function drawAround(f: BuiltFloor, fr: Frame, seed: number, ink: boolean): string {
  const wall = OUTER * fr.scale;
  // The outer side of the wall: each corner out by half of it. The outline runs clockwise.
  const n = f.outline.length;
  const line = f.outline.map(([x, y], i): Point => {
    const [a, b] = [f.outline[(i + n - 1) % n], f.outline[(i + 1) % n]];
    const [d0, d1] = [[Math.sign(x - a[0]), Math.sign(y - a[1])], [Math.sign(b[0] - x), Math.sign(b[1] - y)]];
    return [fr.left + x * fr.scale + ((d0[1] + d1[1]) * wall) / 2, fr.top + y * fr.scale - ((d0[0] + d1[0]) * wall) / 2];
  });
  const d = path(line, true);
  if (f.level !== 'cellar') return `<path d="${d}" fill="#6b5d47" opacity=".26" transform="translate(13 14)"/>`;
  const wash = `<path d="${d}" fill="${WASH}" stroke="${WASH}" stroke-width="76" stroke-linejoin="round"/>`;
  if (!ink) return wash;
  const laid = hatching([line], seed, f.id, [INTERIOR_WIDTH, INTERIOR_HEIGHT]);
  return `${wash}<g class="below-ground"><path d="${laid.strokes}" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><g fill="none" stroke="${INK}" stroke-width="2.4">${laid.dots}</g></g>`;
}

// Without `paper`, quicker: no grain and no strokes, for a room being dragged
export function drawInterior(plan: InteriorPlan, { paper = true, floors = buildInterior(plan) }: { paper?: boolean; floors?: BuiltFloor[] } = {}): string {
  const used = new Set<TopSymbol>(['trapdoor']);
  for (const f of floors) {
    for (const t of f.things) used.add(t.kind);
    if (f.doors.some(d => d.secret)) used.add('secret-door');
  }
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${INTERIOR_WIDTH}" height="${INTERIOR_HEIGHT}" viewBox="0 0 ${INTERIOR_WIDTH} ${INTERIOR_HEIGHT}"><defs>`,
    FLOORS,
    symbolDefs(used),
    paper
      ? '<filter id="in-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>'
      : '',
    `</defs><rect width="100%" height="100%" fill="${PAPER}"/>`,
  ];
  frames(plan).forEach((fr, i) => {
    out.push(drawAround(floors[i], fr, plan.seed, paper));
    out.push(`<g transform="translate(${fr.left.toFixed(1)} ${fr.top.toFixed(1)}) scale(${fr.scale.toFixed(4)})">${drawFloor(floors[i], plan.seed)}</g>`);
  });
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#in-paper)" opacity=".4"/>');
  out.push('</svg>');
  return out.join('');
}
