import { hash, toSegment } from '../city/geometry';
import { Geography, Line, linePoints, Point } from './geography';
import { bend, between, distance, HEIGHT, Layout, OUTSIDE, round, smooth, split, toPixels, WIDTH } from './ground';

// Rivers, roads and bridges. A road goes around the water, joins one that runs beside it, keeps
// off the bank of a river and crosses it on a bridge.

export interface River {
  line: Line;
  // From its source to its mouth
  shape: Point[];
}

export interface Way {
  line: Line;
  shape: Point[];
}

export interface Bridge {
  at: Point;
  // Along the road, in radians
  turn: number;
  // Half its length
  reach: number;
}

// Wider towards the mouth: `t` from 0 to 1
export const riverWidth = (t: number) => 2 + 7.5 * Math.pow(t, 0.8);

// The nearest water to a point close to it, if it isn't in the water already
function waterNear({ top, isWater }: Layout, end: Point): Point | null {
  if (top(end) === OUTSIDE || isWater(top(end))) return null;
  for (let reach = 10; reach <= 100; reach += 10) {
    for (let turn = 0; turn < 24; turn++) {
      const angle = (turn * Math.PI) / 12;
      const at = (r: number): Point => [end[0] + Math.cos(angle) * r, end[1] + Math.sin(angle) * r];
      if (isWater(top(at(reach)))) return at(reach + 12);
    }
  }
  return null;
}

// The ends stay where they are, but a river that stops just before the water reaches it
function lineShape(layout: Layout, g: Geography, line: Line): Point[] {
  const river = line.kind === 'river';
  let points = linePoints(g, line).map(toPixels);
  if (river) {
    let [first, last] = [waterNear(layout, points[0]), waterNear(layout, points[points.length - 1])];
    // Not out of a lake and into it again
    const { top } = layout;
    if (first && top(first) === top(last ?? points[points.length - 1])) first = null;
    else if (last && top(last) === top(points[0])) last = null;
    points = [...(first ? [first] : []), ...points.slice(first && !line.from ? 1 : 0, last && !line.to ? -1 : undefined), ...(last ? [last] : [])];
  }
  points = split(round(points, false), false);
  // A short river has no room for wide bends
  const wide = river ? Math.min(1, points.length / 60) : 1;
  return points.map((p, i) => between(p, bend(layout.noise, p, river ? 130 : 75, river ? 12 : 4), wide * Math.min(1, Math.min(i, points.length - 1 - i) / 10)));
}

// Without the bits at its ends that only just come out of the water
function trim({ top, isWater }: Layout, shape: Point[]): Point[] {
  const wet = shape.map(p => isWater(top(p)));
  let from = 0;
  for (let i = 1, dry = 0; i < shape.length && wet[0]; i++) {
    if (!wet[i]) dry += distance(shape[i - 1], shape[i]);
    else {
      if (dry > 70) break;
      dry = 0;
      from = i;
    }
  }
  return shape.length - from < 4 ? shape : shape.slice(from);
}

// --- Around the water

const STEP = 10;
const ACROSS = WIDTH / STEP;
const DOWN = HEIGHT / STEP;
const [LAND, SHORE, WATER] = [1, 6, 0];

// What a step costs in each square: dear near the water, so that a road leaves it some room
function costs({ top, isWater }: Layout): Uint8Array {
  const cost = new Uint8Array(ACROSS * DOWN).fill(LAND);
  const wet: number[] = [];
  for (let i = 0; i < cost.length; i++) {
    const [x, y] = [(i % ACROSS) * STEP, Math.floor(i / ACROSS) * STEP];
    if ([[2, 2], [7, 2], [2, 7], [7, 7]].some(([a, b]) => isWater(top([x + a, y + b])))) wet.push(i);
  }
  for (const i of wet) {
    const [c, r] = [i % ACROSS, Math.floor(i / ACROSS)];
    for (let y = Math.max(0, r - 1); y <= Math.min(DOWN - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(ACROSS - 1, c + 1); x++) cost[y * ACROSS + x] = SHORE;
  }
  for (const i of wet) cost[i] = WATER;
  return cost;
}

// The shortest way on land between two points, or null
function route(cost: Uint8Array, from: Point, to: Point): Point[] | null {
  const cell = ([x, y]: Point) => Math.min(DOWN - 1, Math.max(0, Math.floor(y / STEP))) * ACROSS + Math.min(ACROSS - 1, Math.max(0, Math.floor(x / STEP)));
  // A point on the shore may have water in its square: then the next one
  const dry = (i: number) => {
    for (let reach = 0; reach <= 2; reach++) {
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const [x, y] = [(i % ACROSS) + dx, Math.floor(i / ACROSS) + dy];
          if (Math.max(Math.abs(dx), Math.abs(dy)) === reach && x >= 0 && y >= 0 && x < ACROSS && y < DOWN && cost[y * ACROSS + x]) return y * ACROSS + x;
        }
      }
    }
    return -1;
  };
  const [start, goal] = [dry(cell(from)), dry(cell(to))];
  if (start < 0 || goal < 0) return null;
  const left = (i: number) => {
    const [dx, dy] = [Math.abs((i % ACROSS) - (goal % ACROSS)), Math.abs(Math.floor(i / ACROSS) - Math.floor(goal / ACROSS))];
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  const best = new Float32Array(cost.length).fill(Infinity);
  const back = new Int32Array(cost.length).fill(-1);
  // A heap of squares, the most promising first
  const heap: [number, number][] = [[left(start), start]];
  const push = (item: [number, number]) => {
    let i = heap.push(item) - 1;
    while (i > 0 && heap[(i - 1) >> 1][0] > heap[i][0]) {
      const up = (i - 1) >> 1;
      [heap[i], heap[up]] = [heap[up], heap[i]];
      i = up;
    }
  };
  const pop = () => {
    const first = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let low = i;
        for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[low][0]) low = k;
        if (low === i) break;
        [heap[i], heap[low]] = [heap[low], heap[i]];
        i = low;
      }
    }
    return first;
  };
  best[start] = 0;
  while (heap.length) {
    const [score, i] = pop();
    if (i === goal) break;
    if (score > best[i] + left(i) + 0.001) continue;
    const [c, r] = [i % ACROSS, Math.floor(i / ACROSS)];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const [x, y] = [c + dx, r + dy];
        if ((!dx && !dy) || x < 0 || y < 0 || x >= ACROSS || y >= DOWN) continue;
        const j = y * ACROSS + x;
        const so = best[i] + cost[j] * (dx && dy ? 1.414 : 1);
        if (!cost[j] || so >= best[j]) continue;
        best[j] = so;
        back[j] = i;
        push([so + left(j), j]);
      }
    }
  }
  if (goal !== start && back[goal] < 0) return null;
  const path: Point[] = [to];
  for (let i = back[goal]; i >= 0 && i !== start; i = back[i]) path.push([((i % ACROSS) + 0.5) * STEP, (Math.floor(i / ACROSS) + 0.5) * STEP]);
  return [...path, from].reverse();
}

// Smoothed, but for what would end up in the water
function settle({ top, isWater }: Layout, line: Point[], times: number): Point[] {
  const wet = ([x, y]: Point) => [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].some(([a, b]) => isWater(top([x + a, y + b])));
  for (let k = 0; k < times; k++) {
    line = line.map((p, i) => {
      if (i === 0 || i === line.length - 1) return p;
      const q = between(p, between(line[i - 1], line[i + 1], 0.5), 0.6);
      return wet(q) ? p : q;
    });
  }
  return line;
}

// No elbow left, nor a fold where a line was moved beside another. A road stays out of the water.
function unbend({ top, isWater }: Layout, line: Point[], river = false): Point[] {
  const sharp = (a: Point, b: Point, c: Point) => {
    const [x, y, u, v] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    return x * u + y * v < 0.82 * Math.hypot(x, y) * Math.hypot(u, v);
  };
  for (let k = 0; k < 60; k++) {
    // Points on top of each other turn any way
    line = line.filter((p, i) => i === 0 || i === line.length - 1 || (distance(p, line[i - 1]) > 2.5 && distance(p, line[line.length - 1]) > 2.5));
    const bent = line.map((p, i) => i > 0 && i < line.length - 1 && sharp(line[i - 1], p, line[i + 1]));
    if (!bent.includes(true)) break;
    line = line.map((p, i) => {
      if (i === 0 || i === line.length - 1 || !(bent[i - 1] || bent[i] || bent[i + 1])) return p;
      const q = between(line[i - 1], line[i + 1], 0.5);
      return !river && isWater(top(q)) && !isWater(top(p)) ? p : between(p, q, 0.7);
    });
  }
  return line;
}

// A road that would cross water goes around it. An end in the water stays there, and so does a
// road with no way on land.
function around(layout: Layout, cost: Uint8Array, line: Point[]): Point[] {
  const wet = (p: Point) => layout.isWater(layout.top(p));
  if (!line.some(wet)) return line;
  const out: Point[] = [];
  let changed = false;
  for (let i = 0; i < line.length; i++) {
    out.push(line[i]);
    if (wet(line[i]) || i + 1 >= line.length || !wet(line[i + 1])) continue;
    let j = i + 1;
    while (j < line.length && wet(line[j])) j++;
    if (j === line.length) continue;
    // From a little before to a little after, for a softer bend
    let [before, after] = [i, j];
    while (before > 0 && i - before < 5 && !wet(line[before - 1])) before--;
    while (after + 1 < line.length && after - j < 5 && !wet(line[after + 1])) after++;
    const way = route(cost, line[before], line[after]);
    if (!way) continue;
    out.splice(Math.max(1, out.length - (i - before)));
    out.push(...way.slice(1, -1));
    changed = true;
    i = after - 1;
  }
  return changed ? settle(layout, split(out, false), 16) : line;
}

// --- Beside each other

// Segments found by where they are
class Near<T extends { a: Point; b: Point }> {
  private cells = new Map<number, T[]>();
  private key = (x: number, y: number) => Math.floor(x / 40) * 10007 + Math.floor(y / 40);
  add(item: T) {
    const key = this.key(item.a[0], item.a[1]);
    const cell = this.cells.get(key);
    if (cell) cell.push(item);
    else this.cells.set(key, [item]);
  }
  *around([x, y]: Point): Generator<T> {
    for (let dx = -40; dx <= 40; dx += 40) for (let dy = -40; dy <= 40; dy += 40) yield* this.cells.get(this.key(x + dx, y + dy)) ?? [];
  }
  // The nearest to a point, no farther than `reach` (at most 32)
  nearest(p: Point, reach: number): { at: Point; d: number; item: T } | null {
    let found: { at: Point; d: number; item: T } | null = null;
    for (const item of this.around(p)) {
      const d = toSegment(p, item.a, item.b);
      if (d < (found?.d ?? reach)) found = { at: onto(p, item.a, item.b), d, item };
    }
    return found;
  }
}

function onto(p: Point, a: Point, b: Point): Point {
  const l = distance(a, b) ** 2;
  return between(a, b, l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0);
}

// The ends of a line stay, and what is near them moves less
const loose = (i: number, n: number) => Math.min(1, Math.min(i, n - 1 - i) / 4);

// Within TOGETHER of another road it is the same road; by APART it is on its own again
const TOGETHER = 18;
const APART = 32;

function join({ top, isWater }: Layout, roads: Near<{ a: Point; b: Point }>, line: Point[]): Point[] {
  return line.map((p, i) => {
    const other = roads.nearest(p, APART);
    if (!other) return p;
    const q = between(p, other.at, loose(i, line.length) * Math.min(1, (APART - other.d) / (APART - TOGETHER)));
    return isWater(top(q)) ? p : q;
  });
}

interface Stretch {
  a: Point;
  b: Point;
  river: number;
  width: number;
}

// Where a line passes over rivers, in its order
function crossings({ top, isWater }: Layout, rivers: Near<Stretch>, line: Point[]): { i: number; at: Point; over: Stretch }[] {
  const out: { i: number; at: Point; over: Stretch }[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    for (const over of rivers.around(a)) {
      const [c, d] = [over.a, over.b];
      const turn = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (!turn) continue;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / turn;
      const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / turn;
      if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const at = between(a, b, t);
      if (!isWater(top(at))) out.push({ i, at, over });
    }
  }
  return out;
}

// A road that only weaves along a river stays on one bank, with room for it
function bank(layout: Layout, rivers: Near<Stretch>, line: Point[]): Point[] {
  const { top, isWater } = layout;
  const length = (from: number, to: number) => line.slice(from + 1, to).reduce((s, p, k) => s + distance(p, line[from + k]), 0);
  const over = crossings(layout, rivers, line);
  if (over.length === 0 && !line.some(p => rivers.nearest(p, 14))) return line;
  const side = (p: Point, s: Stretch) => Math.sign((s.b[0] - s.a[0]) * (p[1] - s.a[1]) - (s.b[1] - s.a[1]) * (p[0] - s.a[0])) || 1;
  const moved = [...line];
  const kept: Point[] = [];
  for (let k = 0; k < over.length; k++) {
    const [one, two] = [over[k], over[k + 1]];
    if (!two || one.over.river !== two.over.river || length(one.i, two.i) > 170) {
      kept.push(one.at);
      continue;
    }
    // Over and back: the stretch between goes to the bank it came from
    const from = side(line[one.i - 1], one.over);
    for (let i = one.i; i < two.i; i++) {
      const near = rivers.nearest(line[i], 32);
      if (!near) continue;
      const [a, b] = [near.item.a, near.item.b];
      const l = distance(a, b) || 1;
      const off = (near.item.width / 2 + 10) * from;
      moved[i] = [near.at[0] - ((b[1] - a[1]) / l) * off, near.at[1] + ((b[0] - a[0]) / l) * off];
    }
    k++;
  }
  const pushed = moved.map((p, i): Point => {
    const near = rivers.nearest(p, 16);
    if (!near || near.d < 0.01 || kept.some(q => distance(q, p) < 30)) return p;
    const room = near.item.width / 2 + 9;
    if (near.d >= room) return p;
    const q = between(near.at, p, 1 + ((room - near.d) / near.d) * loose(i, line.length));
    return isWater(top(q)) ? p : q;
  });
  return settle(layout, pushed, 4);
}

// Points of road in all, far more than a map can show: past them roads are drawn as they are
const MOST = 40000;

// `marks`: where the places are drawn, for what ends there
export function layWays(layout: Layout, land: Geography, marks: { at: Point }[]): { rivers: River[]; ways: Way[]; bridges: Bridge[] } {
  const { noise, top, isWater } = layout;
  const g: Geography = { ...land, places: land.places.map((p, i) => ({ ...p, x: (marks[i].at[0] * 100) / WIDTH, y: (marks[i].at[1] * 100) / HEIGHT })) };
  const wet = (p: Point) => isWater(top(p));
  const all = g.lines.filter(l => l.kind === 'river').map((line): River => {
    const raw = lineShape(layout, g, line);
    const own = hash(g.seed, line.id) * 97;
    const bent = raw.map((p, i): Point => {
      const [a, b] = [raw[Math.max(0, i - 1)], raw[Math.min(raw.length - 1, i + 1)]];
      const l = distance(a, b) || 1;
      const by = noise(i / 5.5, own) * 34 * Math.min(1, raw.length / 60) * Math.min(1, Math.min(i, raw.length - 1 - i) / 8);
      return [p[0] - ((b[1] - a[1]) / l) * by, p[1] + ((b[0] - a[0]) / l) * by];
    });
    const shape = trim(layout, trim(layout, smooth(bent, 24, false)).reverse()).reverse();
    // Drawn from its mouth: the other way round
    return { line, shape: wet(shape[0]) && !wet(shape[shape.length - 1]) ? shape.reverse() : shape };
  });
  const banks = new Near<Stretch>();
  const rivers = all.map(({ line, shape }, river): River => {
    // A river that meets another ends there
    const meets = banks.nearest(shape[0], 32) ? -1 : shape.findIndex((p, i) => i >= 8 && !wet(p) && banks.nearest(p, 10));
    const own = meets < 0 ? shape : [...shape.slice(0, meets), banks.nearest(shape[meets], 10)!.at];
    own.slice(1).forEach((b, i) => banks.add({ a: own[i], b, river, width: riverWidth(i / own.length) }));
    return { line, shape: unbend(layout, own, true) };
  });

  // Roads first: a path joins a road, not the other way
  const raw = g.lines.filter(l => l.kind !== 'river').map(line => ({ line, shape: lineShape(layout, g, line) }));
  const order = [...raw.filter(w => w.line.kind === 'road'), ...raw.filter(w => w.line.kind !== 'road')];
  const ways: Way[] = [];
  if (raw.reduce((n, w) => n + w.shape.length, 0) > MOST) ways.push(...order);
  else {
    const cost = costs(layout);
    const roads = new Near<{ a: Point; b: Point }>();
    for (const { line, shape } of order) {
      const done = unbend(layout, bank(layout, banks, settle(layout, join(layout, roads, around(layout, cost, shape)), 3)));
      done.slice(1).forEach((b, i) => roads.add({ a: done[i], b }));
      ways.push({ line, shape: done });
    }
  }

  const bridges: Bridge[] = [];
  for (const { shape } of ways) {
    for (const { i, at, over } of crossings(layout, banks, shape)) {
      if (bridges.some(b => distance(b.at, at) < 30)) continue;
      const [a, b] = [shape[Math.max(0, i - 2)], shape[Math.min(shape.length - 1, i + 1)]];
      const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const slant = Math.abs(Math.sin(turn - Math.atan2(over.b[1] - over.a[1], over.b[0] - over.a[0])));
      bridges.push({ at, turn, reach: over.width / 2 / Math.max(0.4, slant) + 6 });
    }
  }
  return { rivers, ways, bridges };
}
