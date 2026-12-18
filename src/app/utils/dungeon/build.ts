import { random } from '../city/geometry';
import type { Thing } from '../city/village';
import type { Point } from '../region/geography';
import { FURNITURE } from '../symbols/furniture';
import type { TopSymbol } from '../symbols/top';
import { centreOf, chamber, cutTunnel, inside, Step, toLine, tunnel, wallAt, winding } from './cave';
import { DOWN_WAYS, DungeonPlan, DungeonRoomKind, roomsOf, WayKind } from './plan';

// Lays out each level of a dungeon from its plan: rooms near their points, corridors around
// them, doors, stairs and furniture. Units: about 50 a metre; one level is 3000 × 2000.
//
// Secrets never shape the rest: the rooms and ways players may see are laid out first, from
// their own numbers only; secret rooms are then fitted into the rock left free, and secret
// ways routed last. So the players' picture is the DM's, trimmed, and never moves.
//
// A cave is laid out the same; then each room takes a natural shape, and each way winds.

export const LEVEL_W = 3000;
export const LEVEL_H = 2000;
// The start of a way players see from a room, the same for every way
export const STUB = 100;
// The grid corridors follow
const G = 25;
const COLS = LEVEL_W / G;
const ROWS = LEVEL_H / G;
// Free cells between two rooms, for a corridor
const GAP = 4;
const MARGIN = 4;

export interface BuiltRoom {
  id: string;
  kind: DungeonRoomKind;
  // Corners, clockwise from the top left
  rect: Point[];
  secret: boolean;
  things: Thing[];
  // A cave's chamber: its wall, its lake, and the stones on its floor
  cave?: { line: Point[]; water: Point[] | null; pebbles: { at: Point; r: number }[] };
}

export interface BuiltDoor {
  // On the room's wall
  at: Point;
  angle: number;
  room: string;
  secret: boolean;
  // An archway, with no door: a plain corridor's end
  open: boolean;
}

export interface BuiltWay {
  id: string;
  kind: WayKind;
  // The corridor's centre line, from a door to the other; empty between levels
  path: Point[];
  doors: BuiltDoor[];
  // Stairs, shafts and ladders: where they are in each room of this level
  ends: { room: string; at: Point; angle: number }[];
  // A cave's tunnel, from inside one chamber to inside the other; the steps at their walls
  tunnel?: { steps: Step[]; from: number; to: number };
}

export interface BuiltLevel {
  id: string;
  w: number;
  h: number;
  rooms: BuiltRoom[];
  ways: BuiltWay[];
  // Around their rooms, for the DM's overlay only
  sections: { id: string; outline: Point[] }[];
  // Secret rooms that didn't fit near their point
  moved: string[];
  // Rooms that don't fit, ways that found no way round
  cramped: string[];
}

// In cells: [x0, y0) to [x1, y1)
interface Cells {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// Cells wide and deep, by size
const DIMS = { small: [8, 8], medium: [12, 10], large: [18, 14] } as const;

function dims(plan: DungeonPlan, id: string, size: keyof typeof DIMS): [number, number] {
  const r = random(plan.seed, 'room', id);
  const [w, h] = DIMS[size];
  const jw = w + Math.floor(r() * 5) - 2;
  const jh = h + Math.floor(r() * 5) - 2;
  return r() < 0.5 ? [jw, jh] : [jh, jw];
}

const clampCells = (c: Cells): Cells => {
  const w = c.x1 - c.x0;
  const h = c.y1 - c.y0;
  const x0 = Math.max(MARGIN, Math.min(COLS - MARGIN - w, c.x0));
  const y0 = Math.max(MARGIN, Math.min(ROWS - MARGIN - h, c.y0));
  return { x0, y0, x1: x0 + w, y1: y0 + h };
};

const around = (x: number, y: number, [w, h]: [number, number]): Cells => {
  const x0 = Math.round((x / 100) * COLS - w / 2);
  const y0 = Math.round((y / 100) * ROWS - h / 2);
  return clampCells({ x0, y0, x1: x0 + w, y1: y0 + h });
};

const overlaps = (a: Cells, b: Cells, gap = 0) => a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.y0 - gap < b.y1 && b.y0 - gap < a.y1;

// Rooms near their points, pushed apart until a corridor fits between any two
function spread(rooms: { id: string; cells: Cells }[]): string[] {
  for (let round = 0; round < 300; round++) {
    let moved = false;
    for (let i = 0; i < rooms.length; i++) {
      for (let j = i + 1; j < rooms.length; j++) {
        const [a, b] = [rooms[i].cells, rooms[j].cells];
        if (!overlaps(a, b, GAP)) continue;
        const ox = Math.min(a.x1 + GAP - b.x0, b.x1 + GAP - a.x0);
        const oy = Math.min(a.y1 + GAP - b.y0, b.y1 + GAP - a.y0);
        const [ca, cb] = [[a.x0 + a.x1, a.y0 + a.y1], [b.x0 + b.x1, b.y0 + b.y1]];
        const alongX = ox <= oy;
        const need = alongX ? ox : oy;
        const first = Math.ceil(need / 2);
        const second = need - first;
        const sign = alongX ? (ca[0] < cb[0] || (ca[0] === cb[0] && i < j) ? -1 : 1) : ca[1] < cb[1] || (ca[1] === cb[1] && i < j) ? -1 : 1;
        const shift = (c: Cells, d: number): Cells => clampCells(alongX ? { ...c, x0: c.x0 + d, x1: c.x1 + d } : { ...c, y0: c.y0 + d, y1: c.y1 + d });
        rooms[i].cells = shift(a, sign * first);
        rooms[j].cells = shift(b, -sign * Math.max(1, second));
        moved = true;
      }
    }
    if (!moved) return [];
  }
  const cramped = new Set<string>();
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) if (overlaps(rooms[i].cells, rooms[j].cells, 2)) cramped.add(rooms[j].id);
  return [...cramped];
}

// The grid: what is rock, room or corridor
class Grid {
  blocked = new Uint8Array(COLS * ROWS);
  corridor = new Uint8Array(COLS * ROWS);
  // 1: a corridor players may see; 2: a secret one
  block(c: Cells) {
    for (let y = Math.max(0, c.y0 - 1); y < Math.min(ROWS, c.y1 + 1); y++) for (let x = Math.max(0, c.x0 - 1); x < Math.min(COLS, c.x1 + 1); x++) this.blocked[y * COLS + x] = 1;
  }
  // `off`: the cells kept from a corridor
  free(c: Cells, gap: number, off = 1) {
    for (let y = c.y0 - gap; y < c.y1 + gap; y++) {
      for (let x = c.x0 - gap; x < c.x1 + gap; x++) {
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
        if (this.blocked[y * COLS + x] || (this.corridor[y * COLS + x] && y >= c.y0 - off && y < c.y1 + off && x >= c.x0 - off && x < c.x1 + off)) return false;
      }
    }
    return true;
  }
}

type Side = 'n' | 's' | 'e' | 'w';

// Where a way leaves a room, towards the other: the door on the wall, and the first free cell.
// A side that already has doors gives way to another facing the other room nearly as well.
function doorOf(c: Cells, toward: [number, number], doors: Record<Side, number>): { side: Side; cell: [number, number]; at: Point } {
  const [cx, cy] = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
  const [dx, dy] = [toward[0] - cx, toward[1] - cy];
  const length = Math.hypot(dx, dy) || 1;
  const facing: Record<Side, number> = { e: dx / length, w: -dx / length, s: dy / length, n: -dy / length };
  const score = (s: Side) => facing[s] - 0.7 * doors[s];
  const side = (['e', 'w', 's', 'n'] as Side[]).reduce((best, s) => (score(s) > score(best) ? s : best), 'e' as Side);
  doors[side]++;
  const along = (lo: number, hi: number, want: number) => Math.max(lo + 1, Math.min(hi - 2, Math.floor(want)));
  if (side === 'e' || side === 'w') {
    const y = along(c.y0, c.y1, toward[1]);
    const x = side === 'e' ? c.x1 + 1 : c.x0 - 2;
    return { side, cell: [x, y], at: [(side === 'e' ? c.x1 : c.x0) * G, (y + 0.5) * G] };
  }
  const x = along(c.x0, c.x1, toward[0]);
  const y = side === 's' ? c.y1 + 1 : c.y0 - 2;
  return { side, cell: [x, y], at: [(x + 0.5) * G, (side === 's' ? c.y1 : c.y0) * G] };
}

// A* on the grid, four ways, turns cost a little; corridors already dug cost less. `wind`:
// what each cell costs in a cave, where turns cost next to nothing.
function route(grid: Grid, from: [number, number], to: [number, number], secret: boolean, wind?: (x: number, y: number) => number): [number, number][] | null {
  const inGrid = ([x, y]: [number, number]) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
  if (!inGrid(from) || !inGrid(to)) return null;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const start = from[1] * COLS + from[0];
  const goal = to[1] * COLS + to[0];
  const best = new Float64Array(COLS * ROWS * 4).fill(Infinity);
  const back = new Int32Array(COLS * ROWS * 4).fill(-1);
  const heap: [number, number][] = [];
  const push = (f: number, s: number) => {
    heap.push([f, s]);
    for (let i = heap.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (heap[p][0] < heap[i][0] || (heap[p][0] === heap[i][0] && heap[p][1] <= heap[i][1])) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        for (const k of [l, r]) if (k < heap.length && (heap[k][0] < heap[m][0] || (heap[k][0] === heap[m][0] && heap[k][1] < heap[m][1]))) m = k;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const h = (cell: number) => Math.abs((cell % COLS) - to[0]) + Math.abs(Math.floor(cell / COLS) - to[1]);
  for (let d = 0; d < 4; d++) {
    best[start * 4 + d] = 0;
    push(h(start), start * 4 + d);
  }
  while (heap.length) {
    const [, s] = pop();
    const cell = s >> 2;
    const d = s & 3;
    if (cell === goal) {
      const out: [number, number][] = [];
      for (let k = s; k !== -1; k = back[k]) out.push([(k >> 2) % COLS, Math.floor((k >> 2) / COLS)]);
      return out.reverse();
    }
    const g = best[s];
    const [x, y] = [cell % COLS, Math.floor(cell / COLS)];
    for (let nd = 0; nd < 4; nd++) {
      const [nx, ny] = [x + DIRS[nd][0], y + DIRS[nd][1]];
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const n = ny * COLS + nx;
      if (grid.blocked[n] && n !== goal) continue;
      const dug = grid.corridor[n];
      const step = secret ? (dug === 1 ? 20 : 1) : dug ? 0.6 : 1;
      const cost = g + (wind ? step * wind(nx, ny) : step) + (nd !== d ? (wind ? 0.2 : 0.8) : 0);
      const ns = n * 4 + nd;
      if (cost < best[ns]) {
        best[ns] = cost;
        back[ns] = s;
        push(cost + h(n), ns);
      }
    }
  }
  return null;
}

// Cells to a line, corners only
function line(cells: [number, number][], from: Point, to: Point): Point[] {
  const pts: Point[] = [from, ...cells.map(([x, y]): Point => [(x + 0.5) * G, (y + 0.5) * G]), to];
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [out[out.length - 1], pts[i], pts[i + 1]];
    if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue;
    out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const rectOf = (c: Cells): Point[] => [[c.x0 * G, c.y0 * G], [c.x1 * G, c.y0 * G], [c.x1 * G, c.y1 * G], [c.x0 * G, c.y1 * G]];
const angleOf = (side: Side) => (side === 'n' || side === 's' ? 0 : Math.PI / 2);

type Spot = 'wall' | 'middle' | 'corner';
type Piece = [TopSymbol, Spot, number];
// What each room holds: a symbol, where, and how many (below 0: one per that many square metres)
const PIECES: Record<DungeonRoomKind, Piece[]> = {
  entrance: [['brazier', 'corner', 2], ['rubble', 'corner', 1]],
  hall: [['pillar', 'corner', 4], ['statue', 'wall', 1], ['brazier', 'corner', 2]],
  chamber: [['chest', 'corner', 1], ['barrel', 'corner', 1], ['rubble', 'corner', 1], ['table', 'middle', 1]],
  crypt: [['sarcophagus', 'middle', -10], ['pillar', 'corner', 2], ['bones', 'corner', 1]],
  tomb: [['sarcophagus', 'middle', 1], ['statue', 'wall', 1], ['bones', 'corner', 1]],
  shrine: [['altar', 'wall', 1], ['statue', 'corner', 2], ['brazier', 'corner', 2]],
  'guard-post': [['table', 'middle', 1], ['chair', 'middle', 2], ['weapon-rack', 'wall', 1], ['brazier', 'corner', 1]],
  barracks: [['bedroll', 'wall', -6], ['chest', 'wall', 2], ['table', 'middle', 1], ['weapon-rack', 'wall', 1]],
  cell: [['chains', 'wall', 2], ['hay', 'corner', 1], ['bones', 'corner', 1]],
  storeroom: [['crate', 'wall', -3], ['barrel', 'corner', 2], ['sack', 'corner', 2]],
  armoury: [['weapon-rack', 'wall', -4], ['chest', 'corner', 2]],
  treasury: [['chest', 'wall', -4], ['statue', 'corner', 1]],
  'throne-room': [['throne', 'wall', 1], ['rug', 'middle', 1], ['pillar', 'corner', 4], ['brazier', 'corner', 2]],
  cistern: [['pool', 'middle', 1], ['pillar', 'corner', 4]],
  lair: [['campfire', 'middle', 1], ['bones', 'middle', -8], ['bedroll', 'corner', 2], ['rubble', 'corner', 1]],
  collapsed: [['rubble', 'middle', -4], ['bones', 'corner', 1]],
  cavern: [['stalagmite', 'corner', 4], ['stalagmite', 'wall', -12], ['rubble', 'corner', 1]],
  lake: [['pool', 'middle', 1], ['stalagmite', 'corner', 3]],
  fungus: [['fungus', 'wall', -5], ['fungus', 'corner', 3], ['stalagmite', 'corner', 1]],
  nest: [['nest', 'middle', 1], ['bones', 'wall', -8], ['bones', 'corner', 2]],
  dig: [['rails', 'middle', 1], ['mine-cart', 'middle', 1], ['crystals', 'wall', -10], ['prop', 'corner', 3], ['rubble', 'corner', 1]],
  camp: [['campfire', 'middle', 1], ['bedroll', 'wall', -7], ['crate', 'corner', 1], ['barrel', 'corner', 1]],
};

// The room's furniture, clear of its openings and each other, from its own numbers
function furnish(kind: DungeonRoomKind, c: Cells, clear: Point[], r: () => number): Thing[] {
  const [x0, y0, x1, y1] = [c.x0 * G, c.y0 * G, c.x1 * G, c.y1 * G];
  const [w, h] = [x1 - x0, y1 - y0];
  const metres = (w * h) / 2500;
  const placed: { at: Point; r: number }[] = clear.map(at => ({ at, r: 30 }));
  const things: Thing[] = [];
  for (const [id, where, n] of PIECES[kind]) {
    const size = FURNITURE[id as keyof typeof FURNITURE]?.size ?? 16;
    const count = Math.min(12, n > 0 ? n : Math.max(1, Math.floor(metres / -n)));
    for (let k = 0; k < count; k++) {
      const spots: { at: Point; angle: number }[] = [];
      const inset = size * 0.6 + 8;
      if (where === 'corner') for (const [cx, cy] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) spots.push({ at: [cx + Math.sign(x0 + w / 2 - cx) * inset, cy + Math.sign(y0 + h / 2 - cy) * inset], angle: 0 });
      else if (where === 'wall')
        for (const t of [0.5, 0.25, 0.75, 0.35, 0.65]) {
          spots.push({ at: [x0 + w * t, y0 + inset], angle: 0 }, { at: [x0 + w * t, y1 - inset], angle: Math.PI });
          spots.push({ at: [x0 + inset, y0 + h * t], angle: -Math.PI / 2 }, { at: [x1 - inset, y0 + h * t], angle: Math.PI / 2 });
        }
      else for (const tx of [0.5, 0.3, 0.7, 0.2, 0.8]) for (const ty of [0.5, 0.3, 0.7]) spots.push({ at: [x0 + w * tx, y0 + h * ty], angle: w >= h ? 0 : Math.PI / 2 });
      const shift = Math.floor(r() * spots.length);
      const fits = (at: Point) =>
        at[0] - size * 0.6 > x0 + 2 && at[0] + size * 0.6 < x1 - 2 && at[1] - size * 0.6 > y0 + 2 && at[1] + size * 0.6 < y1 - 2 &&
        placed.every(o => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) > (o.r + size) * 0.75);
      const spot = [...spots.slice(shift), ...spots.slice(0, shift)].find(s => fits(s.at));
      if (!spot) break;
      things.push({ kind: id, at: spot.at, size, angle: spot.angle });
      placed.push({ at: spot.at, r: size });
    }
  }
  return things;
}

// The same in a chamber: along its wall or in the middle, inside its line
function furnishCave(kind: DungeonRoomKind, line: Point[], centre: Point, clear: { at: Point; r: number }[], r: () => number): Thing[] {
  const placed = [...clear];
  const things: Thing[] = [];
  for (const [id, where, n] of PIECES[kind]) {
    // A lake is drawn to the chamber's shape
    if (id === 'pool' && kind === 'lake') continue;
    const size = FURNITURE[id as keyof typeof FURNITURE]?.size ?? 16;
    const radius = wallAt(line, centre, 0) + wallAt(line, centre, Math.PI);
    const metres = (Math.PI * (radius / 2) * ((wallAt(line, centre, Math.PI / 2) + wallAt(line, centre, -Math.PI / 2)) / 2)) / 2500;
    const count = Math.min(12, n > 0 ? n : Math.max(1, Math.floor(metres / -n)));
    for (let k = 0; k < count; k++) {
      const first = r() * 2 * Math.PI;
      const spots: { at: Point; angle: number }[] = [];
      if (where === 'middle') {
        spots.push({ at: centre, angle: 0 });
        for (const f of [0.35, 0.6]) for (let q = 0; q < 8; q++) {
          const a = first + (q * Math.PI) / 4;
          const d = wallAt(line, centre, a) * f;
          spots.push({ at: [centre[0] + Math.cos(a) * d, centre[1] + Math.sin(a) * d], angle: 0 });
        }
      } else
        for (let q = 0; q < 16; q++) {
          // Far from the last one each time
          const a = first + q * 2.4;
          const d = wallAt(line, centre, a) - size * 0.6 - 14;
          if (d > 0) spots.push({ at: [centre[0] + Math.cos(a) * d, centre[1] + Math.sin(a) * d], angle: a + Math.PI / 2 });
        }
      const fits = (at: Point) => inside(at, line) && toLine(at, line) > size * (id === 'rails' ? 1 : 0.6) + 4 && placed.every(o => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) > (o.r + size) * 0.75);
      const spot = spots.find(s => fits(s.at));
      if (!spot) break;
      things.push({ kind: id, at: spot.at, size, angle: spot.angle });
      // A cart stands on its rails
      if (id !== 'rails') placed.push({ at: spot.at, r: size });
    }
  }
  return things;
}

// A chamber's lake and the stones on its floor. The lake keeps off the ways down: smaller, or
// to the other side of the chamber.
function floorOf(kind: DungeonRoomKind, line: Point[], centre: Point, ends: Point[], r: () => number): { water: Point[] | null; pebbles: { at: Point; r: number }[] } {
  const bend = r() * 2 * Math.PI;
  const away = ends.length ? Math.atan2(centre[1] * ends.length - ends.reduce((s, p) => s + p[1], 0), centre[0] * ends.length - ends.reduce((s, p) => s + p[0], 0)) : 0;
  const lake = (f: number, shift: number) => {
    const d = wallAt(line, centre, away) * shift;
    const [cx, cy] = [centre[0] + Math.cos(away) * d, centre[1] + Math.sin(away) * d];
    return Array.from({ length: 24 }, (_, k): Point => {
      const a = (k / 24) * 2 * Math.PI;
      const w = wallAt(line, [cx, cy], a) * f * (1 + 0.12 * Math.sin(2 * a + bend) + 0.1 * Math.sin(3 * a - bend));
      return [cx + Math.cos(a) * w, cy + Math.sin(a) * w];
    });
  };
  const tries: [number, number][] = [[0.52, 0], [0.52, 0.3], [0.4, 0.3], [0.4, 0.45], [0.3, 0.45], [0.3, 0.6]];
  const dry = (water: Point[]) => ends.every(p => !inside(p, water) && toLine(p, water) > 30);
  const water = kind === 'lake' ? (tries.map(t => lake(...t)).find(dry) ?? lake(0.25, 0.65)) : null;
  const pebbles = Array.from({ length: 14 }, () => {
    const a = r() * 2 * Math.PI;
    const d = wallAt(line, centre, a) * (0.3 + r() * 0.58);
    return { at: [centre[0] + Math.cos(a) * d, centre[1] + Math.sin(a) * d] as Point, r: 2 + r() * 4 };
  }).filter(p => !water || !inside(p.at, water));
  return { water, pebbles };
}

// The lake as one round thing, for the furniture to keep off
function lakeSpot(water: Point[]): { at: Point; r: number } {
  const at: Point = [water.reduce((s, p) => s + p[0], 0) / water.length, water.reduce((s, p) => s + p[1], 0) / water.length];
  return { at, r: Math.max(...water.map(p => Math.hypot(p[0] - at[0], p[1] - at[1]))) / 0.75 };
}

// Offsets around a point, nearest first: where a secret room looks for free rock
const NEAR: [number, number][] = (() => {
  const out: [number, number, number][] = [];
  for (let dy = -ROWS; dy <= ROWS; dy++) for (let dx = -COLS; dx <= COLS; dx++) out.push([dx, dy, dx * dx + dy * dy]);
  return out.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]).map(([dx, dy]) => [dx, dy]);
})();

function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}

export function buildDungeon(plan: DungeonPlan): BuiltLevel[] {
  const all = roomsOf(plan);
  const cave = plan.style === 'cave';
  return plan.levels.map(level => {
    const rooms = all.filter(r => r.level === level.id);
    const here = new Set(rooms.map(r => r.id));
    const cells = new Map<string, Cells>();
    const moved: string[] = [];
    const grid = new Grid();
    const lines = new Map<string, Point[]>();
    const shape = (id: string) => {
      if (cave) lines.set(id, chamber(rectOf(cells.get(id)!), random(plan.seed, 'chamber', id)));
    };

    // Rooms players may see, near their points, apart
    const open = rooms.filter(r => !r.secret).map(r => ({ id: r.id, cells: around(r.x, r.y, dims(plan, r.id, r.size)) }));
    const cramped = spread(open);
    for (const o of open) {
      cells.set(o.id, o.cells);
      grid.block(o.cells);
      shape(o.id);
    }

    const ways: BuiltWay[] = [];
    const centre = (id: string): [number, number] => {
      const c = cells.get(id)!;
      return [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
    };
    const sides = new Map<string, Record<Side, number>>();
    const sidesOf = (id: string) => sides.get(id) ?? sides.set(id, { n: 0, s: 0, e: 0, w: 0 }).get(id)!;
    const dig = (w: (typeof plan.ways)[number]) => {
      if (DOWN_WAYS.includes(w.kind)) {
        const ends = [w.from, w.to].filter(id => here.has(id)).map(id => {
          const c = cells.get(id)!;
          const r = random(plan.seed, 'end', w.id, id);
          if (cave) {
            const [line, centre] = [lines.get(id)!, centreOf(rectOf(c))];
            const angle = r() * 2 * Math.PI;
            const d = Math.max(0, wallAt(line, centre, angle) - 52);
            return { room: id, at: [centre[0] + Math.cos(angle) * d, centre[1] + Math.sin(angle) * d] as Point, angle: w.kind === 'stairs' ? angle : 0 };
          }
          const corner = Math.floor(r() * 4);
          const [ex, ey] = [corner % 3 ? c.x1 - 3 : c.x0 + 3, corner < 2 ? c.y0 + 3 : c.y1 - 3];
          return { room: id, at: [ex * G, ey * G] as Point, angle: corner * (Math.PI / 2) };
        });
        if (ends.length) ways.push({ id: w.id, kind: w.kind, path: [], doors: [], ends });
        return;
      }
      if (!here.has(w.from) || !here.has(w.to)) return;
      const [a, b] = [cells.get(w.from)!, cells.get(w.to)!];
      const da = doorOf(a, centre(w.to), sidesOf(w.from));
      const db = doorOf(b, centre(w.from), sidesOf(w.to));
      const found = route(grid, da.cell, db.cell, w.secret, cave ? winding(plan.seed, w.id) : undefined);
      if (!found) cramped.push(w.id);
      const path = found ? line(found, da.at, db.at) : [da.at, [da.at[0], db.at[1]] as Point, db.at];
      for (const [x, y] of found ?? []) if (!grid.corridor[y * COLS + x]) grid.corridor[y * COLS + x] = w.secret ? 2 : 1;
      if (cave) {
        const centres = [w.from, w.to].map(id => ({ line: lines.get(id)!, centre: centreOf(rectOf(cells.get(id)!)) }));
        const others = [...lines].filter(([id]) => id !== w.from && id !== w.to).map(([, line]) => line);
        const whole: Point[] = found ? [da.at, ...found.map(([x, y]): Point => [(x + 0.5) * G, (y + 0.5) * G]), db.at] : path;
        const dug = tunnel(whole, centres, others, w.kind === 'door', random(plan.seed, 'tunnel', w.id));
        const { steps, from, to } = dug;
        const mouth = (room: string, i: number): BuiltDoor => {
          const [a, b] = [steps[Math.max(0, i - 1)].at, steps[Math.min(steps.length - 1, i + 1)].at];
          return { at: steps[i].at, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, room, secret: w.secret, open: true };
        };
        ways.push({ id: w.id, kind: w.kind, path: steps.slice(from, to + 1).map(s => s.at), doors: [mouth(w.from, from), mouth(w.to, to)], ends: [], tunnel: dug });
        return;
      }
      const open = w.kind === 'corridor' && !w.secret;
      ways.push({
        id: w.id, kind: w.kind, path, ends: [],
        doors: [
          { at: da.at, angle: angleOf(da.side), room: w.from, secret: w.secret, open },
          { at: db.at, angle: angleOf(db.side), room: w.to, secret: w.secret, open },
        ],
      });
    };
    const touching = plan.ways.filter(w => here.has(w.from) || here.has(w.to));
    // A way into a secret room is secret: the open ones join rooms laid out already
    for (const w of touching) if (!w.secret) dig(w);

    // Secret rooms, in the rock left free
    for (const r of rooms.filter(r => r.secret)) {
      const want = around(r.x, r.y, dims(plan, r.id, r.size));
      let spot: Cells | null = null;
      for (const [dx, dy] of NEAR) {
        const c = { x0: want.x0 + dx, y0: want.y0 + dy, x1: want.x1 + dx, y1: want.y1 + dy };
        if (c.x0 < MARGIN || c.y0 < MARGIN || c.x1 > COLS - MARGIN || c.y1 > ROWS - MARGIN) continue;
        if (grid.free(c, GAP / 2, cave ? 2 : 1)) {
          spot = c;
          if (Math.hypot(dx, dy) > 8) moved.push(r.id);
          break;
        }
      }
      if (!spot) {
        spot = want;
        cramped.push(r.id);
      }
      cells.set(r.id, spot);
      grid.block(spot);
      shape(r.id);
    }
    // Then the ways the open ones didn't take
    const dug = new Set(ways.map(w => w.id));
    for (const w of touching) if (!dug.has(w.id)) dig(w);
    ways.sort((a, b) => plan.ways.findIndex(w => w.id === a.id) - plan.ways.findIndex(w => w.id === b.id));

    const builtRooms: BuiltRoom[] = rooms.map(r => {
      const c = cells.get(r.id)!;
      // A room players may see is furnished clear of what they may see only
      const near = ways.filter(w => r.secret || !plan.ways.find(p => p.id === w.id)!.secret);
      const line = lines.get(r.id);
      if (line) {
        const centre = centreOf(rectOf(c));
        const ends = near.flatMap(w => w.ends.filter(e => e.room === r.id).map(e => e.at));
        const floor = floorOf(r.kind, line, centre, ends, random(plan.seed, 'floor', level.id, r.id));
        const taken = [
          ...near.flatMap(w => w.doors.filter(d => d.room === r.id).map(d => ({ at: d.at, r: 34 }))),
          ...ends.map(at => ({ at, r: 45 })),
          ...(floor.water ? [lakeSpot(floor.water)] : []),
        ];
        return { id: r.id, kind: r.kind, rect: rectOf(c), secret: r.secret, things: furnishCave(r.kind, line, centre, taken, random(plan.seed, 'furniture', level.id, r.id)), cave: { line, ...floor } };
      }
      const clear = near.flatMap(w => [...w.doors.filter(d => d.room === r.id).map(d => d.at), ...w.ends.filter(e => e.room === r.id).map(e => e.at)]);
      return { id: r.id, kind: r.kind, rect: rectOf(c), secret: r.secret, things: furnish(r.kind, c, clear, random(plan.seed, 'furniture', level.id, r.id)) };
    });
    const sections = level.sections.map(s => ({
      id: s.id,
      outline: hull(s.rooms.flatMap(r => rectOf(cells.get(r.id)!).flatMap(([x, y]): Point[] => [[x - 30, y - 30], [x + 30, y - 30], [x + 30, y + 30], [x - 30, y + 30]]))),
    }));
    return { id: level.id, w: LEVEL_W, h: LEVEL_H, rooms: builtRooms, ways, sections, moved, cramped };
  });
}

// The same of a tunnel, from inside the chamber
export function stubSteps({ tunnel: t, doors }: BuiltWay, from: string): Step[] {
  if (!t) return [];
  if (doors[0].room === from) return cutTunnel(t.steps, t.from, STUB);
  const back = [...t.steps].reverse().map(s => ({ at: s.at, left: s.right, right: s.left }));
  return cutTunnel(back, t.steps.length - 1 - t.to, STUB);
}

// The start of a way, from a room's door, as far as players see it
export function stubOf(way: BuiltWay, from: string): Point[] {
  if (!way.path.length) return [];
  const path = way.doors[0]?.room === from ? way.path : [...way.path].reverse();
  const out: Point[] = [path[0]];
  let left = STUB;
  for (let i = 1; i < path.length && left > 0; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d >= left) {
      out.push([a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d]);
      left = 0;
    } else {
      out.push(b);
      left -= d;
    }
  }
  return out;
}
