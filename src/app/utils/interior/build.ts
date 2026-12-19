import { hash, random } from '../city/geometry';
import type { Thing } from '../city/village';
import type { Point } from '../region/geography';
import { arrange, partsOf, Rect } from './arrange';
import type { Building, BuildingSize, Floor, InteriorPlan, Level, Room, RoomKind } from './plan';

// Lays out each floor of a building from its plan: rooms that fill the outline around their
// points, doors, windows, stairs and furniture. Units: about 50 a metre; the drawing scales
// them. The outline and the stairs come from the seed, kind and size alone, so that a
// change to one floor leaves the others as they were.

export const UNIT = 50;

export interface BuiltRoom {
  id: string;
  kind: RoomKind;
  poly: Point[];
  // The largest rectangle of its floor
  main: Rect;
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

// A temple's one small room upstairs is its bell tower: as wide as a tower, around the stairs.
// A secret room has no say in it.
function rectsOf(plan: InteriorPlan, floor: Floor): Rect[] {
  const rects = floorRects(plan);
  const rooms = floor.rooms.filter(r => !r.secret);
  if (plan.kind !== 'temple' || floor.secret || (floor.level !== 'upper' && floor.level !== 'attic') || rooms.length !== 1 || rooms[0].size !== 'small') return rects;
  const side = { small: 4, medium: 5, large: 6 }[plan.size] * UNIT;
  const [all, s] = [box(rects), stairsRect(plan)];
  const x0 = Math.min(Math.max((s.x0 + s.x1 - side) / 2, all.x0), all.x1 - side);
  const y0 = Math.min(Math.max((s.y0 + s.y1 - side) / 2, all.y0), all.y1 - side);
  return [{ x0, y0, x1: x0 + side, y1: y0 + side }];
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

export const floorOutline = (plan: InteriorPlan, floor?: Floor): Point[] => outlineOf(floor ? rectsOf(plan, floor) : floorRects(plan));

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

// Splits a rectangle among rooms, each near its point, each near its share. `stairs`: no wall
// goes through them.
function split(rect: Rect, rooms: { id: string; at: Point; weight: number }[], out: Map<string, Rect[]>, stairs: Rect | null) {
  if (rooms.length === 1) {
    out.set(rooms[0].id, [...(out.get(rooms[0].id) ?? []), rect]);
    return;
  }
  const total = rooms.reduce((s, q) => s + q.weight, 0);
  const cuts = (across: boolean) => {
    const axis = across ? 0 : 1;
    const [start, end] = across ? [rect.x0, rect.x1] : [rect.y0, rect.y1];
    const depth = across ? rect.y1 - rect.y0 : rect.x1 - rect.x0;
    const sorted = [...rooms].sort((a, b) => a.at[axis] - b.at[axis] || a.id.localeCompare(b.id));
    // Where the stairs are in the way
    const [s0, s1] = !stairs ? [0, 0] : across ? [stairs.x0, stairs.x1] : [stairs.y0, stairs.y1];
    const beside = stairs && (across ? stairs.y0 < rect.y1 && stairs.y1 > rect.y0 : stairs.x0 < rect.x1 && stairs.x1 > rect.x0);
    const crosses = (cut: number) => !!beside && cut > s0 - 5 && cut < s1 + 5;
    let best = { across, sorted, k: 1, cut: start, score: Infinity };
    let sum = 0;
    for (let k = 1; k < sorted.length; k++) {
      sum += sorted[k - 1].weight;
      const share = Math.round((start + ((end - start) * sum) / total) * 10) / 10;
      for (const cut of crosses(share) ? [share, s0 - 5, s1 + 5] : [share]) {
        if (cut !== share && (cut - start < 60 || end - cut < 60)) continue;
        const wrong = sorted.filter((q, i) => (i < k ? q.at[axis] > cut : q.at[axis] < cut)).length;
        const aspect = Math.max(...[cut - start, end - cut].map(len => Math.max(len / depth, depth / len)));
        const least = Math.min((cut - start) / (share - start), (end - cut) / (end - share));
        const score = wrong * 4 + aspect + (crosses(cut) ? 100 : 0) + (least < 0.7 ? 20 : 0);
        if (score < best.score) best = { across, sorted, k, cut, score };
      }
    }
    return best;
  };
  const wide = rect.x1 - rect.x0 >= rect.y1 - rect.y0;
  let best = cuts(wide);
  // The other way, only when the stairs are in the way of this one
  if (best.score >= 20) {
    const other = cuts(!wide);
    if (other.score < best.score) best = other;
  }
  const { across, sorted, k, cut } = best;
  const [a, b]: Rect[] = across ? [{ ...rect, x1: cut }, { ...rect, x0: cut }] : [{ ...rect, y1: cut }, { ...rect, y0: cut }];
  split(a, sorted.slice(0, k), out, stairs);
  split(b, sorted.slice(k), out, stairs);
}

// The rooms of a floor, as rectangles each
function layout(plan: InteriorPlan, floor: Floor): Map<string, Rect[]> {
  const rects = rectsOf(plan, floor);
  const all = box(rects);
  const rooms = floor.rooms.map(r => ({ id: r.id, at: [all.x0 + (r.x / 100) * (all.x1 - all.x0), all.y0 + (r.y / 100) * (all.y1 - all.y0)] as Point, weight: WEIGHT[r.size] }));
  const stairs = !floor.secret && plan.floors.filter(f => !f.secret).length > 1 ? stairsRect(plan) : null;
  const out = new Map<string, Rect[]>();
  // One rectangle, or one room in both
  if (rects.length === 1 || rooms.length === 1) {
    for (const rect of rects) split(rect, rooms, out, stairs);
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
  rects.forEach((rect, i) => split(rect, parts[i], out, stairs));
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

// The stretches of the building's outline along some rectangles, joined where they follow on
function outerWalls(outline: Point[], own: Rect[]): [Point, Point][] {
  const out: [Point, Point][] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const up = a[0] === b[0];
    const [lo, hi] = up ? [Math.min(a[1], b[1]), Math.max(a[1], b[1])] : [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    const level = up ? a[0] : a[1];
    const spans = own
      .filter(q => (up ? [q.x0, q.x1] : [q.y0, q.y1]).some(n => Math.abs(n - level) < 0.5))
      .map(q => (up ? [Math.max(lo, q.y0), Math.min(hi, q.y1)] : [Math.max(lo, q.x0), Math.min(hi, q.x1)]))
      .filter(([p, q]) => q - p > 1)
      .sort((p, q) => p[0] - q[0]);
    const joined: number[][] = [];
    for (const s of spans) {
      const last = joined[joined.length - 1];
      if (last && s[0] - last[1] < 1) last[1] = Math.max(last[1], s[1]);
      else joined.push([...s]);
    }
    for (const [p, q] of joined) out.push(up ? [[level, p], [level, q]] : [[p, level], [q, level]]);
  });
  return out;
}

// A door or a window on a segment, at a share of it
function opening([a, b]: [Point, Point], t: number): { at: Point; angle: number } {
  const len = length([a, b]);
  const pad = Math.min(len / 2, 35);
  const s = pad + (len - 2 * pad) * t;
  const along = a[0] === b[0] ? 1 : 0;
  const at: Point = along ? [a[0], Math.min(a[1], b[1]) + s] : [Math.min(a[0], b[0]) + s, a[1]];
  return { at, angle: along ? Math.PI / 2 : 0 };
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
  const rects = rectsOf(plan, floor);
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

  // Windows on outer walls, none below ground. Laid out for the rooms players see, so that
  // they tell nothing of a secret one.
  const windows: BuiltFloor['windows'] = [];
  const size = (id: string) => rooms.get(id)!.reduce((t, q) => t + rectArea(q), 0);
  if (floor.level !== 'cellar') {
    const open = joins(floor.rooms.map(q => (q.secret ? { ...q, hidden: true as const } : q)), touch, size);
    for (const id of ids.filter(q => open.get(q) === q)) {
      const own = ids.filter(q => open.get(q) === id).flatMap(q => rooms.get(q)!);
      const r = key('windows', id);
      for (const s of outerWalls(outline, own)) {
        const n = Math.max(1, Math.floor(length(s) / (3.5 * UNIT)));
        for (let k = 0; k < n; k++) {
          const w = opening(s, (k + 0.5 + (r() - 0.5) * 0.3) / n);
          if (doors.some(d => d.between[1] === null && Math.hypot(d.at[0] - w.at[0], d.at[1] - w.at[1]) < 50)) continue;
          if (length(s) < 60 || (stairs.some(q => q.kind === 'stairs') && inRect(w.at, { x0: spot.x0 - 4, y0: spot.y0 - 4, x1: spot.x1 + 4, y1: spot.y1 + 4 }))) continue;
          windows.push(w);
        }
      }
    }
  }

  // For players: a hidden room joins a neighbour
  const root = joins(floor.rooms, touch, size);
  const groups = new Map<string, string[]>();
  for (const id of ids) groups.set(root.get(id)!, [...(groups.get(root.get(id)!) ?? []), id]);
  const shown = (id: string) => root.get(id) === id;
  const built: BuiltRoom[] = floor.rooms.map(r => ({
    id: r.id,
    kind: r.kind,
    poly: shown(r.id) ? outlineOf(groups.get(r.id)!.flatMap(m => rooms.get(m)!)) : outlineOf(rooms.get(r.id)!),
    main: partsOf(shown(r.id) ? groups.get(r.id)!.flatMap(m => rooms.get(m)!) : rooms.get(r.id)!)[0],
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
  const things = [...groups.entries()].flatMap(([id, members]) => {
    const parts = partsOf(members.flatMap(m => rooms.get(m)!));
    const around = {
      doors: shownDoors.map(d => ({ at: d.at, angle: d.angle, street: d.between[1] === null })),
      stairs: stairs.map(q => ({ x0: q.poly[0][0], y0: q.poly[0][1], x1: q.poly[2][0], y1: q.poly[2][1] })),
      windows,
      building: (p: Point) => rects.some(q => inRect(p, q)),
    };
    return arrange(byId.get(id)!.kind, plan.craft, parts, around, key('furniture', id));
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

// Rooms people sleep or work in, and those they walk through
const QUIET: RoomKind[] = ['bedroom', 'study', 'library', 'privy', 'cell'];
const PASSAGE: RoomKind[] = ['stairs', 'corridor', 'hall', 'common-room'];

// The stairs stand where the building has them, whatever the rooms: on a floor of a new plan
// where they would come up into a bedroom, it changes place with the corridor.
export function stairsInPassage(plan: InteriorPlan): InteriorPlan {
  if (plan.floors.filter(f => !f.secret).length < 2) return plan;
  const s = stairsRect(plan);
  const middle: Point = [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2];
  const byStairs = (floor: Floor) => {
    const rooms = layout(plan, floor);
    return floor.rooms.find(r => rooms.get(r.id)!.some(q => inRect(middle, q)));
  };
  return {
    ...plan,
    floors: plan.floors.map(floor => {
      const at = floor.secret ? undefined : byStairs(floor);
      if (!at || !QUIET.includes(at.kind)) return floor;
      const ways = floor.rooms.filter(r => !r.secret && PASSAGE.includes(r.kind)).sort((a, b) => PASSAGE.indexOf(a.kind) - PASSAGE.indexOf(b.kind));
      for (const way of ways) {
        const next = { ...floor, rooms: floor.rooms.map(r => (r === at ? { ...r, x: way.x, y: way.y } : r === way ? { ...r, x: at.x, y: at.y } : r)) };
        if (byStairs(next)?.id === way.id) return next;
      }
      return floor;
    }),
  };
}
