import { hash, random } from '../city/geometry';
import type { Thing } from '../city/village';
import type { Point } from '../region/geography';
import { FURNITURE } from '../symbols/furniture';
import type { TopSymbol } from '../symbols/top';
import type { Building, BuildingSize, Craft, Floor, InteriorPlan, Level, Room, RoomKind } from './plan';

// Lays out each floor of a building from its plan: rooms that fill the outline around their
// points, doors, windows, stairs and furniture. Units: about 50 a metre; the drawing scales
// them. The outline and the stairs come from the seed, kind and size alone, so that a
// change to one floor leaves the others as they were.

export const UNIT = 50;

export interface BuiltRoom {
  id: string;
  kind: RoomKind;
  poly: Point[];
  secret: boolean;
  // For players: the room whose space this secret one joined
  merged: string | null;
}

export interface BuiltFloor {
  id: string;
  level: Level;
  outline: Point[];
  rooms: BuiltRoom[];
  // Inner walls, each a segment
  walls: Point[][];
  // `between` names the rooms on either side; null is the street
  doors: { at: Point; angle: number; secret: boolean; between: [string, string | null] }[];
  windows: { at: Point; angle: number }[];
  stairs: { poly: Point[]; kind: 'stairs' | 'trapdoor'; inRoom: string }[];
  things: Thing[];
  // Rooms too small for what they are
  cramped: string[];
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// Width and depth in metres, by size
const DIMS: Record<Building, Record<BuildingSize, [number, number]>> = {
  house: { small: [8, 6], medium: [10, 7], large: [12, 9] },
  tavern: { small: [12, 9], medium: [15, 11], large: [18, 13] },
  workshop: { small: [9, 7], medium: [11, 8], large: [14, 10] },
  temple: { small: [12, 8], medium: [16, 10], large: [20, 13] },
  shop: { small: [8, 6], medium: [10, 7], large: [12, 9] },
  manor: { small: [14, 10], medium: [18, 13], large: [22, 16] },
  keep: { small: [14, 12], medium: [18, 15], large: [22, 18] },
  tower: { small: [7, 7], medium: [9, 9], large: [11, 11] },
};
const WEIGHT = { small: 1, medium: 2, large: 4 };
// Square metres a room needs to be what it is
const LEAST: Record<RoomKind, number> = {
  'common-room': 15, kitchen: 6, bedroom: 6, cellar: 6, storeroom: 3, workshop: 8, 'shop-floor': 8, hall: 12, study: 5,
  library: 8, chapel: 6, nave: 25, stable: 10, privy: 1, corridor: 2, stairs: 3, yard: 10, 'guard-room': 8,
  armoury: 5, cell: 3, barracks: 12,
};
// Rooms people walk through first
const HUB: Partial<Record<RoomKind, number>> = { corridor: 0, hall: 1, 'common-room': 1, nave: 1, stairs: 1, 'shop-floor': 2, yard: 2, workshop: 3, kitchen: 4 };
const hub = (k: RoomKind) => HUB[k] ?? 5;
// Rooms that have a door between them when they touch
const TOGETHER: [RoomKind, RoomKind][] = [
  ['kitchen', 'common-room'], ['kitchen', 'hall'], ['chapel', 'nave'], ['storeroom', 'workshop'], ['storeroom', 'shop-floor'], ['storeroom', 'kitchen'],
];

const keyOf = (plan: InteriorPlan) => [plan.seed, plan.kind, plan.size] as const;

// The building's ground plan as one or two rectangles: an L for a large tavern or manor
function floorRects(plan: InteriorPlan): Rect[] {
  const [w, h] = DIMS[plan.kind][plan.size].map(m => m * UNIT);
  if (plan.size !== 'large' || (plan.kind !== 'tavern' && plan.kind !== 'manor')) return [{ x0: 0, y0: 0, x1: w, y1: h }];
  const notch = Math.round(h * 0.45);
  const left = hash(...keyOf(plan), 'wing') < 0.5;
  const wing = Math.round(w * 0.6);
  return [{ x0: 0, y0: notch, x1: w, y1: h }, left ? { x0: 0, y0: 0, x1: wing, y1: notch } : { x0: w - wing, y0: 0, x1: w, y1: notch }];
}

const box = (rects: Rect[]): Rect => ({ x0: Math.min(...rects.map(r => r.x0)), y0: Math.min(...rects.map(r => r.y0)), x1: Math.max(...rects.map(r => r.x1)), y1: Math.max(...rects.map(r => r.y1)) });
const rectArea = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);
const inRect = ([x, y]: Point, r: Rect, m = 0) => x >= r.x0 + m && x <= r.x1 - m && y >= r.y0 + m && y <= r.y1 - m;
const corners = (r: Rect): Point[] => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];

// The outline of rectangles that touch, as one ring
function outlineOf(rects: Rect[]): Point[] {
  if (rects.length === 1) return corners(rects[0]);
  const xs = [...new Set(rects.flatMap(r => [r.x0, r.x1]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap(r => [r.y0, r.y1]))].sort((a, b) => a - b);
  const full = (i: number, j: number) => i >= 0 && j >= 0 && i < xs.length - 1 && j < ys.length - 1 && rects.some(r => inRect([(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2], r));
  // Edges with the filled side on their right, as grid points
  const next = new Map<string, [number, number]>();
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < ys.length - 1; j++) {
      if (!full(i, j)) continue;
      if (!full(i, j - 1)) next.set(`${i},${j}`, [i + 1, j]);
      if (!full(i + 1, j)) next.set(`${i + 1},${j}`, [i + 1, j + 1]);
      if (!full(i, j + 1)) next.set(`${i + 1},${j + 1}`, [i, j + 1]);
      if (!full(i - 1, j)) next.set(`${i},${j + 1}`, [i, j]);
    }
  const start = [...next.keys()].sort()[0];
  const ring: [number, number][] = [];
  let at = start.split(',').map(Number) as [number, number];
  for (let n = 0; n <= next.size; n++) {
    ring.push(at);
    at = next.get(`${at[0]},${at[1]}`)!;
    if (`${at[0]},${at[1]}` === start) break;
  }
  // Without the points in the middle of a straight side
  const kept = ring.filter((p, k) => {
    const [a, b] = [ring[(k + ring.length - 1) % ring.length], ring[(k + 1) % ring.length]];
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
  });
  return kept.map(([i, j]) => [xs[i], ys[j]]);
}

export const floorOutline = (plan: InteriorPlan): Point[] => outlineOf(floorRects(plan));

// Where the stairs stand on every floor: against a wall, never across the street door
function stairsRect(plan: InteriorPlan): Rect {
  const rects = floorRects(plan);
  const main = rects[0];
  const r = random(...keyOf(plan), 'stairs');
  const [long, short] = [3 * UNIT, 1.2 * UNIT];
  const midY = Math.round((main.y0 + main.y1) / 2 - long / 2);
  const choices: Rect[] = [
    { x0: main.x0, y0: midY, x1: main.x0 + short, y1: midY + long },
    { x0: main.x1 - short, y0: midY, x1: main.x1, y1: midY + long },
  ];
  const top = rects[1] ?? main;
  const along = Math.round(top.x0 + (top.x1 - top.x0) * (r() < 0.5 ? 0.15 : 0.6));
  choices.push({ x0: along, y0: top.y0, x1: along + long, y1: top.y0 + short });
  return choices[Math.floor(r() * choices.length)];
}

export const stairsSpot = (plan: InteriorPlan): Point[] => corners(stairsRect(plan));

// Splits a rectangle among rooms, each near its point, each near its share
function split(rect: Rect, rooms: { id: string; at: Point; weight: number }[], out: Map<string, Rect[]>) {
  if (rooms.length === 1) {
    out.set(rooms[0].id, [...(out.get(rooms[0].id) ?? []), rect]);
    return;
  }
  const across = rect.x1 - rect.x0 >= rect.y1 - rect.y0;
  const axis = across ? 0 : 1;
  const [start, end] = across ? [rect.x0, rect.x1] : [rect.y0, rect.y1];
  const depth = across ? rect.y1 - rect.y0 : rect.x1 - rect.x0;
  const sorted = [...rooms].sort((a, b) => a.at[axis] - b.at[axis] || a.id.localeCompare(b.id));
  const total = sorted.reduce((s, q) => s + q.weight, 0);
  let best = { k: 1, cut: start, score: Infinity };
  let sum = 0;
  for (let k = 1; k < sorted.length; k++) {
    sum += sorted[k - 1].weight;
    const cut = Math.round((start + ((end - start) * sum) / total) * 10) / 10;
    const wrong = sorted.filter((q, i) => (i < k ? q.at[axis] > cut : q.at[axis] < cut)).length;
    const aspect = Math.max(...[cut - start, end - cut].map(len => Math.max(len / depth, depth / len)));
    const score = wrong * 4 + aspect;
    if (score < best.score) best = { k, cut, score };
  }
  const [a, b]: Rect[] = across ? [{ ...rect, x1: best.cut }, { ...rect, x0: best.cut }] : [{ ...rect, y1: best.cut }, { ...rect, y0: best.cut }];
  split(a, sorted.slice(0, best.k), out);
  split(b, sorted.slice(best.k), out);
}

// The rooms of a floor, as rectangles each
function layout(plan: InteriorPlan, floor: Floor): Map<string, Rect[]> {
  const rects = floorRects(plan);
  const all = box(rects);
  const rooms = floor.rooms.map(r => ({ id: r.id, at: [all.x0 + (r.x / 100) * (all.x1 - all.x0), all.y0 + (r.y / 100) * (all.y1 - all.y0)] as Point, weight: WEIGHT[r.size] }));
  const out = new Map<string, Rect[]>();
  // One rectangle, or one room in both
  if (rects.length === 1 || rooms.length === 1) {
    for (const rect of rects) split(rect, rooms, out);
    return out;
  }
  // An L: each room to the part its point is in, none of the two left empty
  const parts: (typeof rooms)[] = rects.map(() => []);
  for (const q of rooms) {
    const i = rects.findIndex(r => inRect(q.at, r));
    parts[i < 0 ? 0 : i].push(q);
  }
  for (let i = 0; i < parts.length; i++)
    if (!parts[i].length) {
      const from = parts[1 - i];
      const c: Point = [(rects[i].x0 + rects[i].x1) / 2, (rects[i].y0 + rects[i].y1) / 2];
      const k = from.reduce((m, q, j) => (Math.hypot(q.at[0] - c[0], q.at[1] - c[1]) < Math.hypot(from[m].at[0] - c[0], from[m].at[1] - c[1]) ? j : m), 0);
      parts[i].push(...from.splice(k, 1));
    }
  rects.forEach((rect, i) => split(rect, parts[i], out));
  return out;
}

// Where two rooms touch: segments on their common walls
function touching(a: Rect[], b: Rect[]): [Point, Point][] {
  const out: [Point, Point][] = [];
  for (const p of a)
    for (const q of b) {
      for (const [x, other] of [[p.x1, q.x0], [p.x0, q.x1]] as const)
        if (Math.abs(x - other) < 0.5) {
          const [lo, hi] = [Math.max(p.y0, q.y0), Math.min(p.y1, q.y1)];
          if (hi - lo > 1) out.push([[x, lo], [x, hi]]);
        }
      for (const [y, other] of [[p.y1, q.y0], [p.y0, q.y1]] as const)
        if (Math.abs(y - other) < 0.5) {
          const [lo, hi] = [Math.max(p.x0, q.x0), Math.min(p.x1, q.x1)];
          if (hi - lo > 1) out.push([[lo, y], [hi, y]]);
        }
    }
  return out;
}
const length = ([a, b]: [Point, Point]) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);

// A door or a window on a segment, at a share of it
function opening([a, b]: [Point, Point], t: number): { at: Point; angle: number } {
  const len = length([a, b]);
  const pad = Math.min(len / 2, 35);
  const s = pad + (len - 2 * pad) * t;
  const along = a[0] === b[0] ? 1 : 0;
  const at: Point = along ? [a[0], Math.min(a[1], b[1]) + s] : [Math.min(a[0], b[0]) + s, a[1]];
  return { at, angle: along ? Math.PI / 2 : 0 };
}

type Spot = 'wall' | 'middle' | 'corner';
type Piece = [TopSymbol, Spot, number];
// What each room holds: a symbol, where, and how many (below 1: one per that many square metres)
const CRAFT: Record<Craft, Piece[]> = {
  smith: [['forge', 'wall', 1], ['anvil', 'middle', 1], ['weapon-rack', 'wall', 1], ['barrel', 'corner', 1]],
  farrier: [['forge', 'wall', 1], ['anvil', 'middle', 1], ['hay', 'corner', 2]],
  carpenter: [['workbench', 'wall', 2], ['crate', 'corner', 2], ['shelves', 'wall', 1]],
  potter: [['potters-wheel', 'middle', 2], ['kiln', 'corner', 1], ['shelves', 'wall', 2]],
  weaver: [['loom', 'middle', 2], ['shelves', 'wall', 1], ['sack', 'corner', 2]],
  baker: [['oven', 'wall', 2], ['table', 'middle', 1], ['sack', 'corner', 3]],
  tanner: [['barrel', 'corner', 3], ['table', 'middle', 1], ['workbench', 'wall', 1]],
  other: [['workbench', 'wall', 1], ['shelves', 'wall', 1], ['crate', 'corner', 1]],
};
const PIECES: Record<Exclude<RoomKind, 'workshop'>, Piece[]> = {
  'common-room': [['hearth', 'wall', 1], ['bar', 'corner', 1], ['table', 'middle', -8], ['bench', 'wall', 2], ['barrel', 'corner', 2]],
  kitchen: [['hearth', 'wall', 1], ['oven', 'wall', 1], ['table', 'middle', 1], ['shelves', 'wall', 1], ['barrel', 'corner', 2]],
  bedroom: [['bed', 'wall', -10], ['chest', 'wall', 1], ['wardrobe', 'wall', 1], ['rug', 'middle', 1]],
  cellar: [['barrel', 'wall', -2], ['crate', 'corner', 2], ['shelves', 'wall', 1]],
  storeroom: [['crate', 'wall', -3], ['sack', 'corner', 2], ['shelves', 'wall', 1]],
  'shop-floor': [['counter', 'middle', 1], ['shelves', 'wall', 2], ['crate', 'corner', 1], ['barrel', 'corner', 1]],
  hall: [['hearth', 'wall', 1], ['table', 'middle', 1], ['chair', 'middle', 2], ['rug', 'middle', 1], ['statue', 'corner', 1]],
  study: [['desk', 'wall', 1], ['bookcase', 'wall', 1], ['chair', 'middle', 1], ['chest', 'corner', 1]],
  library: [['bookcase', 'wall', -3], ['desk', 'middle', 1], ['chair', 'middle', 1]],
  chapel: [['altar', 'wall', 1], ['pew', 'middle', 2], ['statue', 'corner', 1]],
  nave: [['altar', 'wall', 1], ['pew', 'middle', -4], ['statue', 'corner', 2], ['pillar', 'corner', 2]],
  stable: [['stall', 'wall', -6], ['hay', 'corner', 2], ['cart', 'middle', 1]],
  privy: [['bench', 'wall', 1]],
  corridor: [['rug', 'middle', 1]],
  stairs: [['chest', 'corner', 1]],
  yard: [['well', 'middle', 1], ['cart', 'wall', 1], ['hay', 'corner', 1]],
  'guard-room': [['table', 'middle', 1], ['weapon-rack', 'wall', 1], ['bed', 'wall', 2], ['chair', 'middle', 2]],
  armoury: [['weapon-rack', 'wall', -4], ['chest', 'corner', 2], ['crate', 'corner', 1]],
  cell: [['hay', 'corner', 1], ['bench', 'wall', 1]],
  barracks: [['bed', 'wall', -8], ['chest', 'wall', 2], ['table', 'middle', 1], ['weapon-rack', 'wall', 1]],
};

// How deep each piece is from the wall, as a share of its size (half its width)
const DEPTH: Partial<Record<TopSymbol, number>> = {
  table: 0.5, chair: 0.9, bench: 0.25, bed: 0.95, chest: 0.6, wardrobe: 0.5, barrel: 0.9, crate: 0.9, sack: 0.9, shelves: 0.3,
  hearth: 0.6, oven: 0.8, counter: 0.25, bar: 1, anvil: 0.3, forge: 0.7, workbench: 0.4, 'potters-wheel': 0.9, kiln: 1, loom: 0.6,
  altar: 0.45, pew: 0.35, statue: 0.8, pillar: 0.9, rug: 0.6, desk: 0.5, bookcase: 0.3, 'weapon-rack': 1, stall: 1, hay: 0.9, cart: 1, well: 0.7,
};

// Furniture of a room in its rectangles, clear of doors, stairs and each other
// `inside`: a point is in the room. Pieces against a wall stand only where there is one.
function furnish(kind: RoomKind, craft: Craft | null, rects: Rect[], clear: { at: Point; r: number }[], r: () => number, inside: (p: Point) => boolean): Thing[] {
  const pieces = kind === 'workshop' ? CRAFT[craft ?? 'other'] : PIECES[kind];
  const metres = rects.reduce((s, q) => s + rectArea(q), 0) / (UNIT * UNIT);
  const placed: { at: Point; r: number }[] = [...clear];
  const things: Thing[] = [];
  // Inside its rectangle, turned as it stands, and clear of what is there
  const free = (at: Point, size: number, deep: number, angle: number, rect: Rect) => {
    const [hx, hy] = Math.abs(Math.sin(angle)) > 0.5 ? [deep, size] : [size, deep];
    const fits = at[0] - hx >= rect.x0 + 2 && at[0] + hx <= rect.x1 - 2 && at[1] - hy >= rect.y0 + 2 && at[1] + hy <= rect.y1 - 2;
    return fits && placed.every(o => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) > (o.r + Math.max(size, deep)) * 0.8);
  };

  for (const [id, where, n] of pieces) {
    const size = FURNITURE[id as keyof typeof FURNITURE]?.size ?? 16;
    const deep = (DEPTH[id] ?? 1) * size;
    const reach = Math.max(size, deep);
    const count = Math.min(12, n > 0 ? n : Math.max(1, Math.floor(metres / -n)));
    for (let k = 0; k < count; k++) {
      const spots: { at: Point; angle: number; rect: Rect }[] = [];
      for (const rect of rects) {
        const [w, h] = [rect.x1 - rect.x0, rect.y1 - rect.y0];
        if (Math.min(w, h) < reach * 2.2) continue;
        const inset = deep + 6;
        const wall = (p: Point) => !inside(p);
        if (where === 'corner')
          for (const [cx, cy] of corners(rect)) {
            const [sx, sy] = [Math.sign(rect.x0 + w / 2 - cx), Math.sign(rect.y0 + h / 2 - cy)];
            const at: Point = [cx + sx * (size + 6), cy + sy * (deep + 6)];
            if (wall([cx - sx * 3, at[1]]) && wall([at[0], cy - sy * 3])) spots.push({ at, angle: 0, rect });
          }
        else if (where === 'wall')
          for (const t of [0.2, 0.4, 0.6, 0.8]) {
            const [x, y] = [rect.x0 + w * t, rect.y0 + h * t];
            if (wall([x, rect.y0 - 3])) spots.push({ at: [x, rect.y0 + inset], angle: 0, rect });
            if (wall([x, rect.y1 + 3])) spots.push({ at: [x, rect.y1 - inset], angle: Math.PI, rect });
            if (wall([rect.x0 - 3, y])) spots.push({ at: [rect.x0 + inset, y], angle: -Math.PI / 2, rect });
            if (wall([rect.x1 + 3, y])) spots.push({ at: [rect.x1 - inset, y], angle: Math.PI / 2, rect });
          }
        else
          for (const tx of [0.5, 0.3, 0.7, 0.2, 0.8])
            for (const ty of [0.5, 0.3, 0.7]) spots.push({ at: [rect.x0 + w * tx, rect.y0 + h * ty], angle: w >= h ? 0 : Math.PI / 2, rect });
      }
      // A little order to each room, from its own numbers
      const shift = Math.floor(r() * Math.max(1, spots.length));
      const spot = [...spots.slice(shift), ...spots.slice(0, shift)].find(s => free(s.at, size, deep, s.angle, s.rect));
      if (!spot) break;
      things.push({ kind: id, at: spot.at, size, angle: spot.angle });
      placed.push({ at: spot.at, r: reach });
    }
  }
  return things;
}

// Rooms joined for players: each room to the room whose space it is part of (itself if it
// shows). A hidden room goes towards the nearest room players see, through other hidden
// ones; when all are hidden, the largest shows as an ordinary room.
function joins(rooms: Room[], touch: Map<string, number>, size: (id: string) => number): Map<string, string> {
  const pair = (a: string, b: string) => touch.get(a < b ? `${a}|${b}` : `${b}|${a}`) ?? 0;
  const shown = rooms.filter(r => !r.hidden).map(r => r.id);
  if (!shown.length && rooms.length) shown.push([...rooms].sort((a, b) => size(b.id) - size(a.id) || a.id.localeCompare(b.id))[0].id);
  const far = new Map(shown.map(id => [id, 0]));
  for (let d = 0, grew = true; grew; d++) {
    grew = false;
    for (const r of rooms)
      if (!far.has(r.id) && rooms.some(o => far.get(o.id) === d && pair(r.id, o.id) > 0)) {
        far.set(r.id, d + 1);
        grew = true;
      }
  }
  const into = new Map<string, string>();
  for (const r of rooms) {
    const d = far.get(r.id);
    if (d === undefined || d === 0) continue;
    const to = rooms.filter(o => far.get(o.id) === d - 1 && pair(r.id, o.id) > 0).sort((a, b) => pair(r.id, b.id) - pair(r.id, a.id) || a.id.localeCompare(b.id))[0];
    into.set(r.id, to.id);
  }
  const root = new Map<string, string>();
  for (const r of rooms) {
    let at = r.id;
    while (into.has(at)) at = into.get(at)!;
    root.set(r.id, at);
  }
  return root;
}

function buildFloor(plan: InteriorPlan, floor: Floor, index: number): BuiltFloor {
  const rects = floorRects(plan);
  const outline = outlineOf(rects);
  const rooms = layout(plan, floor);
  const byId = new Map(floor.rooms.map(r => [r.id, r]));
  const ids = floor.rooms.map(r => r.id);
  const key = (...k: (string | number)[]) => random(plan.seed, floor.id, ...k);
  // Where rooms touch, and how much
  const touch = new Map<string, number>();
  const segments = new Map<string, [Point, Point][]>();
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const s = touching(rooms.get(ids[i])!, rooms.get(ids[j])!);
      if (!s.length) continue;
      const k = ids[i] < ids[j] ? `${ids[i]}|${ids[j]}` : `${ids[j]}|${ids[i]}`;
      segments.set(k, s);
      touch.set(k, s.reduce((t, q) => t + length(q), 0));
    }
  const near = (id: string) => ids.filter(o => o !== id && touch.has(id < o ? `${id}|${o}` : `${o}|${id}`));
  const longest = (a: string, b: string) => [...segments.get(a < b ? `${a}|${b}` : `${b}|${a}`)!].sort((p, q) => length(q) - length(p))[0];
  const containing = (p: Point) => ids.find(id => rooms.get(id)!.some(q => inRect(p, q))) ?? ids[0];

  // Stairs between floors players may know; a trapdoor to a secret one
  const stairs: BuiltFloor['stairs'] = [];
  const open = plan.floors.filter(f => !f.secret);
  const spot = stairsRect(plan);
  const spotMiddle: Point = [(spot.x0 + spot.x1) / 2, (spot.y0 + spot.y1) / 2];
  if (!floor.secret && open.length > 1) stairs.push({ poly: corners(spot), kind: 'stairs', inRoom: containing(spotMiddle) });
  const trapdoorOf = (f: Floor): Rect => {
    const own = layout(plan, f);
    const ok = f.rooms.filter(r => !r.secret && !own.get(r.id)!.some(q => inRect(spotMiddle, q)));
    const pick = [...(ok.length ? ok : f.rooms)].sort((a, b) => own.get(b.id)!.reduce((s, q) => s + rectArea(q), 0) - own.get(a.id)!.reduce((s, q) => s + rectArea(q), 0) || a.id.localeCompare(b.id))[0];
    const rect = [...own.get(pick.id)!].sort((a, b) => rectArea(b) - rectArea(a))[0];
    const r = random(plan.seed, f.id, 'trapdoor');
    const s = 22;
    const cx = r() < 0.5 ? rect.x0 + 40 + s : rect.x1 - 40 - s;
    const cy = r() < 0.5 ? rect.y0 + 40 + s : rect.y1 - 40 - s;
    return { x0: cx - s, y0: cy - s, x1: cx + s, y1: cy + s };
  };
  const [below, above] = [plan.floors[index - 1], plan.floors[index + 1]];
  if (!floor.secret) {
    for (const other of [below, above]) if (other?.secret) {
      const t = trapdoorOf(floor);
      stairs.push({ poly: corners(t), kind: 'trapdoor', inRoom: containing([(t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2]) });
    }
  } else {
    const from = [above, below].find(f => f && !f.secret);
    const t = from ? trapdoorOf(from) : spot;
    stairs.push({ poly: corners(t), kind: 'trapdoor', inRoom: containing([(t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2]) });
  }

  // Doors: from the street or the stairs, through the rooms people walk first; secret rooms
  // last, through secret doors
  const doors: BuiltFloor['doors'] = [];
  const bottom = Math.max(...rects.map(r => r.y1));
  let start = stairs[0]?.inRoom ?? ids[0];
  if (floor.level === 'ground') {
    const front = ids.filter(id => !byId.get(id)!.secret && rooms.get(id)!.some(q => Math.abs(q.y1 - bottom) < 0.5));
    start = [...(front.length ? front : ids)].sort((a, b) => hub(byId.get(a)!.kind) - hub(byId.get(b)!.kind) || a.localeCompare(b))[0];
    const edge = rooms.get(start)!.filter(q => Math.abs(q.y1 - bottom) < 0.5).sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0))[0];
    if (edge) doors.push({ ...opening([[edge.x0, bottom], [edge.x1, bottom]], key('entrance')()), secret: false, between: [start, null] });
  }
  if (byId.get(start)!.secret) start = ids.find(id => !byId.get(id)!.secret) ?? start;
  const seen = new Set([start]);
  const queue = [start];
  const door = (a: string, b: string, secret: boolean) => doors.push({ ...opening(longest(a, b), key('door', a, b)()), secret, between: [a, b] });
  while (queue.length) {
    queue.sort((a, b) => hub(byId.get(a)!.kind) - hub(byId.get(b)!.kind) || a.localeCompare(b));
    const at = queue.shift()!;
    for (const n of near(at).filter(n => !seen.has(n) && !byId.get(n)!.secret).sort((a, b) => touch.get(at < b ? `${at}|${b}` : `${b}|${at}`)! - touch.get(at < a ? `${at}|${a}` : `${a}|${at}`)! || a.localeCompare(b))) {
      door(at, n, false);
      seen.add(n);
      queue.push(n);
    }
  }
  for (let grew = true; grew; ) {
    grew = false;
    for (const id of ids) {
      if (seen.has(id)) continue;
      // A secret room's door is on the room players see it joined to, so that it goes with the wall
      const from = byId.get(id)!.secret
        ? near(id).filter(n => seen.has(n)).sort((a, b) => (touch.get(id < b ? `${id}|${b}` : `${b}|${id}`) ?? 0) - (touch.get(id < a ? `${id}|${a}` : `${a}|${id}`) ?? 0) || a.localeCompare(b))[0]
        : near(id).filter(n => seen.has(n)).sort()[0];
      if (from === undefined) continue;
      door(from, id, byId.get(id)!.secret || byId.get(from)!.secret);
      seen.add(id);
      grew = true;
    }
  }
  for (const [a, b] of TOGETHER)
    for (const x of ids.filter(id => byId.get(id)!.kind === a && !byId.get(id)!.secret))
      for (const y of near(x).filter(id => byId.get(id)!.kind === b && !byId.get(id)!.secret))
        if (!doors.some(d => d.between.includes(x) && d.between.includes(y))) door(x, y, false);

  // Windows on outer walls, none below ground
  const windows: BuiltFloor['windows'] = [];
  const outside = (p: Point) => !rects.some(q => inRect(p, q));
  if (floor.level !== 'cellar')
    for (const id of ids)
      for (const q of rooms.get(id)!) {
        const sides: [Point, Point, Point][] = [
          [[q.x0, q.y0], [q.x1, q.y0], [(q.x0 + q.x1) / 2, q.y0 - 2]],
          [[q.x0, q.y1], [q.x1, q.y1], [(q.x0 + q.x1) / 2, q.y1 + 2]],
          [[q.x0, q.y0], [q.x0, q.y1], [q.x0 - 2, (q.y0 + q.y1) / 2]],
          [[q.x1, q.y0], [q.x1, q.y1], [q.x1 + 2, (q.y0 + q.y1) / 2]],
        ];
        const r = key('windows', id);
        for (const [a, b, probe] of sides) {
          if (!outside(probe)) continue;
          const len = length([a, b]);
          const n = Math.max(1, Math.floor(len / (3.5 * UNIT)));
          for (let k = 0; k < n; k++) {
            const w = opening([a, b], (k + 0.5 + (r() - 0.5) * 0.3) / n);
            if (doors.some(d => Math.hypot(d.at[0] - w.at[0], d.at[1] - w.at[1]) < 50)) continue;
            if (stairs.some(s => inRect(w.at, { x0: s.poly[0][0] - 4, y0: s.poly[0][1] - 4, x1: s.poly[2][0] + 4, y1: s.poly[2][1] + 4 }))) continue;
            windows.push(w);
          }
        }
      }

  // For players: a hidden room joins a neighbour
  const root = joins(floor.rooms, touch, id => rooms.get(id)!.reduce((t, q) => t + rectArea(q), 0));
  const groups = new Map<string, string[]>();
  for (const id of ids) groups.set(root.get(id)!, [...(groups.get(root.get(id)!) ?? []), id]);
  const shown = (id: string) => root.get(id) === id;
  const built: BuiltRoom[] = floor.rooms.map(r => ({
    id: r.id,
    kind: r.kind,
    poly: shown(r.id) ? outlineOf(groups.get(r.id)!.flatMap(m => rooms.get(m)!)) : outlineOf(rooms.get(r.id)!),
    secret: r.secret,
    merged: shown(r.id) ? null : root.get(r.id)!,
  }));
  const sameGroup = (a: string, b: string | null) => b !== null && root.get(a) === root.get(b);
  const shownDoors = doors
    .filter(d => !sameGroup(d.between[0], d.between[1]))
    .map(d => (floor.rooms.some(r => r.hidden) ? { ...d, secret: false, between: [root.get(d.between[0])!, d.between[1] === null ? null : root.get(d.between[1])!] as [string, string | null] } : d))
    // Two rooms joined by one door, the first made
    .filter((d, i, all) => d.between[1] === null || all.findIndex(q => q.between[1] !== null && [...q.between].sort().join('|') === [...d.between].sort().join('|')) === i);
  const walls: Point[][] = [...segments.entries()].filter(([k]) => { const [a, b] = k.split('|'); return !sameGroup(a, b); }).flatMap(([, s]) => s.map(q => [q[0], q[1]]));

  // Furniture, room by room
  const clear = [
    ...shownDoors.map(d => ({ at: d.at, r: 40 })),
    ...stairs.flatMap(s => { const [a, , c] = s.poly; const m: Point = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]; return [{ at: m, r: Math.max(c[0] - a[0], c[1] - a[1]) / 2 + 12 }, { at: a, r: 20 }, { at: c, r: 20 }]; }),
  ];
  const things = [...groups.entries()].flatMap(([id, members]) => {
    const own = members.flatMap(m => rooms.get(m)!);
    return furnish(byId.get(id)!.kind, plan.craft, own, clear, key('furniture', id), p => own.some(q => inRect(p, q)));
  });

  const cramped = ids.filter(id => {
    const own = rooms.get(id)!;
    const metres = own.reduce((s, q) => s + rectArea(q), 0) / (UNIT * UNIT);
    return metres < LEAST[byId.get(id)!.kind] || own.every(q => Math.min(q.x1 - q.x0, q.y1 - q.y0) < 1.5 * UNIT);
  });

  return { id: floor.id, level: floor.level, outline, rooms: built, walls, doors: shownDoors, windows, stairs, things, cramped };
}

export function buildInterior(plan: InteriorPlan): BuiltFloor[] {
  return plan.floors.map((f, i) => buildFloor(plan, f, i));
}
