import { random } from '../city/geometry';
import { inWater } from '../region/draw';
import { Area, AreaKind, Geography, Line, Mark, Place, Point } from '../region/geography';
import type { Choice } from './choice';

// A region from its ground, its coast and its seed: high ground, woods and water, rivers that
// run down to the sea or a lake or off the map, and settlements with no page joined by roads.

type RegionChoice = Extract<Choice, { what: 'region' }>;

const plain = { page: null, guess: false, reason: '' };
// The map is 3 wide and 2 high: in percent, a round blob is 1.5 times taller
const ASPECT = 1.5;
const near = (n: number) => Math.round(Math.min(120, Math.max(-20, n)) * 10) / 10;
const on = (n: number) => Math.round(Math.min(95, Math.max(5, n)) * 10) / 10;
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], (a[1] - b[1]) / ASPECT);

function insidePoly([x, y]: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function generateRegion(choice: RegionChoice, seed: number): Geography {
  const next = random(seed, 'region', choice.ground, choice.coast);
  const between = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const ground = choice.ground !== 'any' ? choice.ground : (([r]) => (r < 0.55 ? 'temperate' : r < 0.8 ? 'dry' : 'cold'))([next()] as const);
  const coast = choice.coast === 'yes' || (choice.coast === 'any' && next() < 0.45);
  const km = 40 + Math.round(next() * 16) * 5;

  const areas: Area[] = [];
  const area = (kind: AreaKind, points: Point[]) => {
    const a: Area = { id: `a${areas.length + 1}`, kind, points, ...plain };
    areas.push(a);
    return a;
  };
  const blob = ([cx, cy]: Point, r: number): Point[] => {
    const n = between(8, 12);
    const turn = next() * Math.PI * 2;
    return Array.from({ length: n }, (_, k): Point => {
      const a = turn + (k / n) * Math.PI * 2;
      const rad = r * (0.7 + next() * 0.6);
      return [near(cx + Math.cos(a) * rad), near(cy + Math.sin(a) * rad * ASPECT)];
    });
  };
  const spot = (margin: number): Point => [margin + next() * (100 - 2 * margin), margin + next() * (100 - 2 * margin)];

  // The sea, along one edge: its shore a ragged line across the map
  let sea: Point[] | null = null;
  let seaSide: Point = [0, 0];
  if (coast) {
    const edge = between(0, 3);
    const depth = 18 + next() * 14;
    const shore: Point[] = [];
    for (let k = 0; k <= 10; k++) {
      const t = -10 + k * 12;
      const d = depth + (next() - 0.5) * 12;
      shore.push(edge === 0 ? [t, d] : edge === 1 ? [100 - d, t] : edge === 2 ? [t, 100 - d] : [d, t]);
    }
    const outer: Point[] = edge === 0 ? [[120, -20], [-20, -20]] : edge === 1 ? [[120, 120], [120, -20]] : edge === 2 ? [[120, 120], [-20, 120]] : [[-20, 120], [-20, -20]];
    // Ordered round the ring: along the shore, then back by the far corners
    sea = [...shore.map(([x, y]): Point => [near(x), near(y)]), ...outer];
    seaSide = edge === 0 ? [0, -1] : edge === 1 ? [1, 0] : edge === 2 ? [0, 1] : [-1, 0];
  }
  const wet = (p: Point) => (sea !== null && insidePoly(p, sea)) || lakes.some(l => insidePoly(p, l));
  const lakes: Point[][] = [];

  // High ground first: rivers start there
  const high: Point[] = [];
  // Away from the sea by r, so that land doesn't stand in it
  const dry = (p: Point, r: number) => sea === null || [-r, 0, r].every(k => !insidePoly([p[0] + seaSide[0] * k, p[1] + seaSide[1] * k], sea!));
  const landSpot = (margin: number, r: number) => {
    for (let t = 0; t < 20; t++) {
      const p = spot(margin);
      if (dry(p, r)) return p;
    }
    return null;
  };
  for (let i = between(0, 2); i > 0; i--) {
    const c = landSpot(5, 14);
    if (!c) continue;
    area('mountains', blob(c, 9 + next() * 7));
    high.push(c);
  }
  for (let i = between(1, 3); i > 0; i--) {
    const c = high.length && next() < 0.6 ? [pick(high)[0] + (next() - 0.5) * 30, pick(high)[1] + (next() - 0.5) * 30] as Point : landSpot(5, 10);
    if (!c || !dry(c, 8)) continue;
    area('hills', blob(c, 7 + next() * 7));
    high.push(c);
  }
  if (ground === 'cold' && next() < 0.8) {
    const c = landSpot(8, 10);
    if (c) area('snow', blob(c, 8 + next() * 8));
  }
  if (ground === 'dry') for (let i = between(1, 2); i > 0; i--) {
    const c = landSpot(8, 12);
    if (c) area('desert', blob(c, 10 + next() * 10));
  }
  for (let i = ground === 'dry' ? between(0, 1) : between(1, 4); i > 0; i--) {
    const c = landSpot(3, 8);
    if (c) area('wood', blob(c, 6 + next() * 9));
  }
  if (ground !== 'dry' && next() < 0.35) {
    const c = landSpot(8, 8);
    if (c) area('marsh', blob(c, 5 + next() * 5));
  }
  for (let i = ground === 'dry' ? between(0, 1) : between(0, 2); i > 0; i--) {
    const c = landSpot(15, 10);
    if (!c) continue;
    const lake = blob(c, 3 + next() * 4);
    lakes.push(lake);
    area('lake', lake);
  }
  if (sea) area('sea', sea);

  // Rivers: from high ground, or from an edge, down to the nearest water or off the map
  const lines: Line[] = [];
  const line = (kind: Line['kind'], from: string | null, to: string | null, via: Point[]) => lines.push({ id: `l${lines.length + 1}`, kind, from, to, via, ...plain });
  const rivers = ground === 'dry' ? between(0, 1) : between(1, 2);
  for (let i = 0; i < rivers; i++) {
    const source: Point = high.length ? high[i % high.length] : [next() < 0.5 ? -10 : 110, 20 + next() * 60];
    const targets: Point[] = [
      ...lakes.map(l => l.reduce<Point>((m, p) => [m[0] + p[0] / l.length, m[1] + p[1] / l.length], [0, 0])),
      ...(sea ? [[50 + seaSide[0] * 60, 50 + seaSide[1] * 60] as Point] : []),
    ];
    const edges: Point[] = [[-10, source[1]], [110, source[1]], [source[0], -10], [source[0], 110]];
    const mouth = (targets.length ? targets : edges).reduce((m, p) => (apart(p, source) < apart(m, source) ? p : m));
    const steps = between(3, 6);
    const via: Point[] = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const bend = k === 0 || k === steps ? 0 : (next() - 0.5) * 14;
      const [dx, dy] = [mouth[0] - source[0], mouth[1] - source[1]];
      const len = Math.hypot(dx, dy) || 1;
      via.push([near(source[0] + dx * t - (dy / len) * bend), near(source[1] + dy * t + (dx / len) * bend)]);
    }
    line('river', null, null, via);
  }

  // Settlements with no page, off the water
  const marks: Mark[] = ['village', 'village', 'village', 'inn', 'castle', 'ruin', 'tower', 'temple', 'village'];
  const wanted = between(3, 8);
  const places: Place[] = [];
  const candidates: Point[] = [];
  for (let t = 0; t < 80 && candidates.length < wanted * 2; t++) {
    const p: Point = [on(spot(8)[0]), on(spot(8)[1])];
    if (!wet(p) && candidates.every(c => apart(c, p) >= 12)) candidates.push(p);
  }
  const probe: Geography = { version: 1, seed, km, ground, places: candidates.map((p, i) => ({ id: `p${i + 1}`, x: p[0], y: p[1], mark: 'village' as Mark, ...plain })), areas, lines };
  const soaked = new Set(inWater(probe));
  for (const [i, p] of candidates.entries()) {
    if (places.length >= wanted || soaked.has(`p${i + 1}`)) continue;
    const mark: Mark = places.length === 0 ? (next() < 0.6 ? 'city' : 'village') : pick(marks);
    places.push({ id: `p${places.length + 1}`, x: p[0], y: p[1], mark, ...plain });
  }

  // Roads: a tree joining them, the nearest first; ruins and towers on paths
  const joined = [0];
  while (joined.length < places.length) {
    let best: [number, number] | null = null;
    for (const a of joined)
      for (let b = 0; b < places.length; b++) {
        if (joined.includes(b)) continue;
        const d = apart([places[a].x, places[a].y], [places[b].x, places[b].y]);
        if (!best || d < apart([places[best[0]].x, places[best[0]].y], [places[best[1]].x, places[best[1]].y])) best = [a, b];
      }
    const [a, b] = best!;
    joined.push(b);
    const [pa, pb] = [places[a], places[b]];
    const small = ['ruin', 'tower', 'inn'].includes(pb.mark);
    const mid: Point = [near((pa.x + pb.x) / 2 + (next() - 0.5) * 8), near((pa.y + pb.y) / 2 + (next() - 0.5) * 8)];
    line(small && next() < 0.6 ? 'path' : 'road', pa.id!, pb.id!, [mid]);
  }
  // A road or two off the map, from the biggest
  for (let i = between(1, 2); i > 0 && places.length; i--) {
    const from = places[0];
    const out = pick<Point>([[-10, from.y], [110, from.y], [from.x, -10], [from.x, 110]]);
    if (wet([Math.min(99, Math.max(1, out[0])), Math.min(99, Math.max(1, out[1]))])) continue;
    line('road', from.id!, null, [[near((from.x + out[0]) / 2 + (next() - 0.5) * 10), near((from.y + out[1]) / 2)], out]);
  }

  return { version: 1, seed, km, ground, places, areas, lines };
}
