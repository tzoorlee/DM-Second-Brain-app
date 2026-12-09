import type { Point } from '../region/geography';
import { CityPlan, DistrictKind, Landmark, Size } from './plan';

// Builds a city around the plan's points: cells around a dense centre, each cell to its
// nearest district, a wall around the inner ones, gates on the wall, main streets along the
// cells' borders from the gates to the squares, blocks cut into houses. Numbers depend on the
// seed and on each cell, never on Math.random: the same plan gives the same city, and a place
// changes only the houses of its own cell.

export const CITY_WIDTH = 1500;
export const CITY_HEIGHT = 1000;

export interface Cell {
  seed: Point;
  poly: Point[];
  // Index in plan.districts, or -1
  district: number;
  kind: DistrictKind;
  inside: boolean;
  water: boolean;
  square: boolean;
}

export interface House {
  poly: Point[];
  cell: number;
  kind: DistrictKind;
  tone: number;
}

export interface City {
  cells: Cell[];
  wall: Point[] | null;
  gates: { id: string; at: Point }[];
  streets: Point[][];
  roads: Point[][];
  houses: House[];
  fields: { poly: Point[]; tone: number }[];
  trees: Point[];
  river: Point[] | null;
  sea: Point[] | null;
  piers: Point[][];
  bridges: { at: Point; angle: number }[];
  landmarks: { page: string; at: Point; kind: Landmark; size: number; cell: number; poly: Point[] }[];
  squares: Point[];
  // Parts of the wall on the sea are not built
  seaWall: boolean[];
}

const SIZE: Record<Size, { inner: number; radius: number }> = {
  village: { inner: 9, radius: 150 },
  town: { inner: 16, radius: 150 },
  small: { inner: 28, radius: 215 },
  medium: { inner: 46, radius: 285 },
  large: { inner: 80, radius: 370 },
};

// Area of a house, by kind of district
const HOUSE: Record<DistrictKind, { area: number; keep: number }> = {
  market: { area: 130, keep: 0.95 },
  rich: { area: 420, keep: 0.8 },
  crafts: { area: 150, keep: 0.93 },
  warehouses: { area: 560, keep: 0.9 },
  homes: { area: 140, keep: 0.92 },
  poor: { area: 85, keep: 0.88 },
  harbour: { area: 220, keep: 0.9 },
  temple: { area: 200, keep: 0.85 },
  castle: { area: 320, keep: 0.7 },
  park: { area: 0, keep: 0 },
};

const LANDMARK_SIZE: Record<Landmark, number> = { palace: 30, temple: 26, inn: 16, tower: 13, 'wizard-tower': 14, keep: 24, warehouse: 22, house: 11, none: 0 };

// --- Numbers

export function hash(...values: (number | string)[]): number {
  let h = 2166136261;
  for (const char of values.join('|')) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const random = (...key: (number | string)[]) => {
  let n = 0;
  return () => hash(...key, n++);
};

// --- Geometry

const P = (x: number, y: number): Point => [(x * CITY_WIDTH) / 100, (y * CITY_HEIGHT) / 100];
export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// A convex polygon cut by the half-plane n·p <= c
function clip(poly: Point[], n: Point, c: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = n[0] * a[0] + n[1] * a[1] - c;
    const db = n[0] * b[0] + n[1] * b[1] - c;
    if (da <= 0) out.push(a);
    if ((da < 0) !== (db < 0) && da !== db) out.push(lerp(a, b, da / (da - db)));
  }
  return out;
}

export const area = (p: Point[]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0)) / 2;
export const middle = (p: Point[]): Point => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

export function inside(p: Point, poly: Point[]): boolean {
  let yes = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
}

function toSegment(p: Point, a: Point, b: Point): number {
  const l = dist(a, b) ** 2;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
  return dist(p, lerp(a, b, t));
}

const toLine = (p: Point, line: Point[]) => Math.min(...line.slice(1).map((b, i) => toSegment(p, line[i], b)));

function voronoi(seeds: Point[]): Point[][] {
  const frame: Point[] = [[-150, -150], [CITY_WIDTH + 150, -150], [CITY_WIDTH + 150, CITY_HEIGHT + 150], [-150, CITY_HEIGHT + 150]];
  // Seeds by squares of a grid, so each cell looks only at its neighbours
  const SIDE = 60;
  const grid = new Map<string, number[]>();
  const at = (x: number, y: number) => `${x},${y}`;
  seeds.forEach((s, i) => {
    const k = at(Math.floor(s[0] / SIDE), Math.floor(s[1] / SIDE));
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  });
  const reachOf = (poly: Point[], s: Point) => Math.max(...poly.map(p => dist(p, s)));
  return seeds.map((s, i) => {
    let poly = frame;
    const [gx, gy] = [Math.floor(s[0] / SIDE), Math.floor(s[1] / SIDE)];
    // Ring by ring outwards: done once no seed in the next ring can cut the cell
    for (let ring = 0; ring < 40; ring++) {
      if (ring > 1 && (ring - 1) * SIDE > 2 * reachOf(poly, s)) break;
      const near: number[] = [];
      for (let x = gx - ring; x <= gx + ring; x++) {
        for (let y = gy - ring; y <= gy + ring; y++) {
          if (Math.max(Math.abs(x - gx), Math.abs(y - gy)) === ring) near.push(...(grid.get(at(x, y)) ?? []));
        }
      }
      near.sort((a, b) => dist(seeds[a], s) - dist(seeds[b], s) || a - b);
      for (const j of near) {
        if (j === i) continue;
        const t = seeds[j];
        const n: Point = [t[0] - s[0], t[1] - s[1]];
        poly = clip(poly, n, (n[0] * (s[0] + t[0]) + n[1] * (s[1] + t[1])) / 2);
      }
    }
    return poly;
  });
}

// --- The city

export function buildCity(plan: CityPlan): City {
  const { inner, radius } = SIZE[plan.size];
  const centre = P(plan.squares[0].x, plan.squares[0].y);
  const spacing = radius / Math.sqrt(inner);
  const angle = (plan.water.angle * Math.PI) / 180;
  const towards: Point = [Math.cos(angle), -Math.sin(angle)];

  // Seeds in a spiral: dense up to the wall, sparser beyond
  const seeds: Point[] = [];
  for (let i = 0; seeds.length < 1600; i++) {
    const r = random(plan.seed, 'seed', i);
    const reach = Math.sqrt(i) * spacing * 0.56;
    const rad = reach < radius ? reach : radius + (reach - radius) * 1.9;
    if (rad > 1400) break;
    const turn = i * 2.39996;
    const p: Point = [centre[0] + Math.cos(turn) * rad + (r() - 0.5) * spacing * 0.5, centre[1] + Math.sin(turn) * rad + (r() - 0.5) * spacing * 0.5];
    if (p[0] > -100 && p[0] < CITY_WIDTH + 100 && p[1] > -100 && p[1] < CITY_HEIGHT + 100) seeds.push(p);
  }
  const polys = voronoi(seeds);

  // Water
  let river: Point[] | null = null;
  let sea: Point[] | null = null;
  const across: Point = [-towards[1], towards[0]];
  if (plan.water.kind === 'river') {
    const r = random(plan.seed, 'river');
    // Beside the main square, on a side chosen by the seed
    const aside = radius * 0.3 * (r() < 0.5 ? -1 : 1);
    river = Array.from({ length: 13 }, (_, k) => {
      const t = (k - 6) * 220;
      const bend = aside + (r() - 0.5) * 90 * Math.min(1, Math.abs(t) / 300);
      return [centre[0] + towards[0] * t + across[0] * bend, centre[1] + towards[1] * t + across[1] * bend] as Point;
    });
  } else if (plan.water.kind === 'coast') {
    const r = random(plan.seed, 'coast');
    const shore = radius * 0.9;
    const line = Array.from({ length: 15 }, (_, k): Point => {
      const t = (k - 7) * 240;
      const bend = shore + (r() - 0.5) * 70;
      return [centre[0] + towards[0] * bend + across[0] * t, centre[1] + towards[1] * bend + across[1] * t];
    });
    const far = (p: Point): Point => [p[0] + towards[0] * 3000, p[1] + towards[1] * 3000];
    sea = [...line, far(line[line.length - 1]), far(line[0])];
  }
  const riverWidth = 20 + spacing * 0.35;
  const wet = (p: Point) => (river !== null && toLine(p, river) < riverWidth / 2 + spacing * 0.25) || (sea !== null && inside(p, sea));

  const districts = plan.districts.map(d => P(d.x, d.y));
  const cells: Cell[] = seeds.map((seed, i) => {
    const near = districts.map(d => dist(d, seed));
    const district = near.length ? near.indexOf(Math.min(...near)) : -1;
    return { seed, poly: polys[i], district, kind: district < 0 ? 'homes' : plan.districts[district].kind, inside: false, water: wet(seed), square: false };
  });
  const outsideDistrict = (c: Cell) => c.district >= 0 && plan.districts[c.district].outside;
  // The town: cells near an inner district or a square, so that the wall follows them
  const hubs = [...plan.districts.filter(d => !d.outside).map(d => P(d.x, d.y)), ...plan.squares.map(s => P(s.x, s.y))];
  const reach = radius * 0.62;
  const core = cells.filter(c => !c.water && !outsideDistrict(c) && dist(c.seed, centre) < radius * 1.35 && hubs.some(h => dist(h, c.seed) < reach));

  // The wall: by sector, just outside the farthest corner of the core cells
  let wall: Point[] | null = null;
  if (plan.walls && core.length) {
    const SECTORS = 28;
    const far = Array.from({ length: SECTORS }, () => radius * 0.3);
    for (const c of core) {
      for (const p of c.poly) {
        const k = Math.floor(((Math.atan2(p[1] - centre[1], p[0] - centre[0]) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS;
        far[k] = Math.max(far[k], Math.min(dist(p, centre), radius * 1.4));
      }
    }
    const smooth = far.map((f, k) => (far[(k + SECTORS - 1) % SECTORS] + 2 * f + far[(k + 1) % SECTORS]) / 4 + 4);
    wall = smooth.map((rad, k) => {
      const a = ((k + 0.5) / SECTORS) * 2 * Math.PI - Math.PI;
      return [centre[0] + Math.cos(a) * rad, centre[1] + Math.sin(a) * rad] as Point;
    });
    // Open to the sea: near the shore the wall goes out into the water, and isn't built there
    if (sea) {
      const shore = sea.slice(0, -2);
      wall = wall.map(p => (inside(p, sea!) || toLine(p, shore) < spacing * 2.2 ? [p[0] + towards[0] * (toLine(p, shore) + 15) * (inside(p, sea!) ? 0 : 1), p[1] + towards[1] * (toLine(p, shore) + 15) * (inside(p, sea!) ? 0 : 1)] : p));
    }
  }
  for (const c of cells) c.inside = !c.water && !outsideDistrict(c) && (wall ? inside(c.seed, wall) : core.includes(c));
  for (const s of plan.squares) {
    const at = P(s.x, s.y);
    const c = cells.reduce((m, q) => (dist(q.seed, at) < dist(m.seed, at) ? q : m));
    for (const q of cells) if (!q.water && (q === c || dist(q.seed, at) < spacing * 0.8)) q.square = true;
  }

  // Gates on the wall, or where they are
  const onWall = (p: Point): Point => {
    if (!wall) return p;
    let best = wall[0];
    wall.forEach((a, i) => {
      const b = wall![(i + 1) % wall!.length];
      const l = dist(a, b) ** 2;
      const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
      const q = lerp(a, b, t);
      if (dist(q, p) < dist(best, p)) best = q;
    });
    return best;
  };
  const gates = plan.gates.map(g => ({ id: g.id, at: onWall(P(g.x, g.y)) }));

  // Streets along the cells' borders, inside the town and on land
  const key = (p: Point) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const nodes = new Map<string, { p: Point; next: Set<string>; town: boolean; wet?: boolean }>();
  cells.forEach(c => {
    // Across the river by a bridge, if there is no other way
    const bridge = c.water && river !== null && dist(c.seed, centre) < radius * 1.3;
    if (c.water && !bridge) return;
    c.poly.forEach((a, k) => {
      const b = c.poly[(k + 1) % c.poly.length];
      for (const [p, q] of [[a, b], [b, a]]) {
        const node = nodes.get(key(p)) ?? nodes.set(key(p), { p, next: new Set(), town: false }).get(key(p))!;
        node.next.add(key(q));
        node.town ||= c.inside || bridge;
        if (bridge) node.wet = true;
      }
    });
  });
  const town = [...nodes.values()].filter(n => n.town && !n.wet);
  const nearest = (p: Point) => (town.length ? town.reduce((m, n) => (dist(n.p, p) < dist(m.p, p) ? n : m)) : null);
  const path = (from: Point, to: Point): Point[] => {
    const [s, t] = [nearest(from), nearest(to)];
    if (!s || !t) return [];
    const sk = key(s.p);
    const tk = key(t.p);
    const best = new Map([[sk, 0]]);
    const prev = new Map<string, string>();
    const todo = new Set([sk]);
    while (todo.size) {
      let u = '';
      for (const k of todo) if (!u || best.get(k)! < best.get(u)!) u = k;
      todo.delete(u);
      if (u === tk) break;
      const node = nodes.get(u)!;
      for (const v of node.next) {
        const other = nodes.get(v);
        if (!other?.town) continue;
        const w = best.get(u)! + dist(node.p, other.p) * (other.wet || node.wet ? 3 : 1);
        if (w < (best.get(v) ?? Infinity)) {
          best.set(v, w);
          prev.set(v, u);
          todo.add(v);
        }
      }
    }
    if (!best.has(tk)) return [];
    const out = [tk];
    while (out[0] !== sk) out.unshift(prev.get(out[0])!);
    return out.map(k => nodes.get(k)!.p);
  };
  const squareAt = (p: Point) => plan.squares.map(s => P(s.x, s.y)).reduce((m, q) => (dist(q, p) < dist(m, p) ? q : m));
  const streets: Point[][] = [
    ...gates.map(g => [g.at, ...path(g.at, squareAt(g.at))]),
    ...plan.squares.slice(1).map(s => path(P(s.x, s.y), centre)),
    ...districts.map(d => path(d, squareAt(d))),
  ].filter(s => s.length > 1);
  const main = new Set<string>();
  streets.forEach(s => s.forEach((p, i) => i && main.add([key(s[i - 1]), key(p)].sort().join('|'))));

  // Roads from the gates to the edge, a little bent
  const roads = gates.map(g => {
    const r = random(plan.seed, 'road', g.id);
    const out: Point = [g.at[0] - centre[0], g.at[1] - centre[1]];
    const len = Math.hypot(...out) || 1;
    const dir: Point = [out[0] / len, out[1] / len];
    return Array.from({ length: 8 }, (_, k): Point => {
      const t = k * 180;
      const bend = k ? (r() - 0.5) * 60 : 0;
      return [g.at[0] + dir[0] * t - dir[1] * bend, g.at[1] + dir[1] * t + dir[0] * bend];
    });
  }).map(road => {
    const wetAt = sea ? road.findIndex(p => inside(p, sea!)) : -1;
    return wetAt < 0 ? road : road.slice(0, Math.max(1, wetAt));
  });

  // Bridges where a street or a road crosses the river
  const bridges: City['bridges'] = [];
  if (river) {
    for (const s of [...streets, ...roads]) {
      s.slice(1).forEach((b, i) => {
        const a = s[i];
        const [da, db] = [toLine(a, river!), toLine(b, river!)];
        if (Math.min(da, db) < riverWidth && (da < riverWidth / 2) !== (db < riverWidth / 2)) bridges.push({ at: lerp(a, b, 0.5), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) });
      });
    }
  }

  // Landmarks: one to a cell, the nearest free one, at the place's point as far as its block allows
  const taken = new Set<number>();
  const cellFor = (p: Point) => {
    const order = cells.map((c, i) => i).sort((a, b) => dist(cells[a].seed, p) - dist(cells[b].seed, p));
    const free = order.slice(0, 12).find(i => !taken.has(i) && !cells[i].water && !cells[i].square) ?? order[0];
    taken.add(free);
    return free;
  };
  const landmarks = plan.places
    .filter(p => p.landmark !== 'none')
    .map(p => {
      const point = P(p.x, p.y);
      const cell = cellFor(point);
      const poly = cells[cell].poly;
      const inner = shrink(poly, () => 8, middle(poly));
      let at = point;
      for (let t = 0.1; inner.length > 2 && !inside(at, inner) && t <= 1; t += 0.1) at = lerp(point, middle(poly), t);
      const room = Math.min(...poly.map((a, k) => toSegment(at, a, poly[(k + 1) % poly.length])));
      const size = Math.max(6, Math.min(LANDMARK_SIZE[p.landmark], room * 0.75));
      const block = shrink(poly, () => (p.landmark === 'house' || p.landmark === 'inn' || p.landmark === 'tower' || p.landmark === 'wizard-tower' ? room * 0.35 : 6), at);
      return { page: p.page, at, kind: p.landmark, size, cell, poly: block };
    });

  // Houses
  const houses: House[] = [];
  const fields: City['fields'] = [];
  const trees: Point[] = [];
  cells.forEach((c, i) => {
    if (c.water || c.square) return;
    const r = random(plan.seed, 'cell', i);
    const d = dist(c.seed, centre);
    const borough = outsideDistrict(c) && dist(c.seed, districts[c.district]) < spacing * 2.2;
    if (!c.inside && !borough) {
      if (d < radius * 1.9 && r() < 0.7 && !c.poly.some(q => wall && inside(q, wall))) fields.push({ poly: shrink(c.poly, () => 2.5, c.seed), tone: r() });
      return;
    }
    const block = shrink(c.poly, (a, b) => (main.has([key(a), key(b)].sort().join('|')) ? 9 : 3.5), c.seed);
    if (block.length < 3) return;
    if (c.kind === 'park') {
      for (let k = 0; k < area(block) / 500; k++) {
        const p = lerp(middle(block), block[Math.floor(r() * block.length)], r() * 0.8);
        trees.push(p);
      }
      return;
    }
    const { area: size, keep } = HOUSE[c.kind];
    const own = landmarks.filter(l => l.cell === i);
    if (own.length) return;
    const cut = (p: Point[], depth: number) => {
      if (p.length < 3) return;
      if (area(p) < size * (0.6 + r() * 0.8) || depth > 10) {
        const m = middle(p);
        const inWall = !wall || borough || p.every(q => inside(q, wall!));
        if (r() < (borough ? keep * 0.85 : keep) && inWall && !wet(m)) houses.push({ poly: p, cell: i, kind: c.kind, tone: r() });
        return;
      }
      let li = 0;
      let longest = 0;
      p.forEach((a, k) => {
        const l = dist(a, p[(k + 1) % p.length]);
        if (l > longest) [longest, li] = [l, k];
      });
      const [a, b] = [p[li], p[(li + 1) % p.length]];
      const m = lerp(a, b, 0.4 + r() * 0.2);
      const dir: Point = [b[0] - a[0], b[1] - a[1]];
      const at = dir[0] * m[0] + dir[1] * m[1];
      const gap = Math.hypot(...dir) * (c.kind === 'rich' ? 2.5 : 0.8);
      cut(clip(p, dir, at - gap), depth + 1);
      cut(clip(p, [-dir[0], -dir[1]], -at - gap), depth + 1);
    };
    cut(block, 0);
  });

  // Piers from the harbour into the sea
  const piers: Point[][] = [];
  if (sea && plan.water.harbour) {
    const shore = sea.slice(0, -2);
    const land = cells.filter(c => c.inside && !c.water && toLine(c.seed, shore) < spacing * 3);
    const quay = land.some(c => c.kind === 'harbour') ? land.filter(c => c.kind === 'harbour') : land;
    quay
      .sort((a, b) => toLine(a.seed, shore) - toLine(b.seed, shore))
      .slice(0, 5)
      .forEach((c, k) => {
        const r = random(plan.seed, 'pier', k);
        const base = c.seed;
        const end: Point = [base[0] + towards[0] * (toLine(base, shore) + 40 + r() * 50), base[1] + towards[1] * (toLine(base, shore) + 40 + r() * 50)];
        const w = 6;
        piers.push([[base[0] - across[0] * w, base[1] - across[1] * w], [base[0] + across[0] * w, base[1] + across[1] * w], [end[0] + across[0] * w, end[1] + across[1] * w], [end[0] - across[0] * w, end[1] - across[1] * w]]);
      });
  }

  const seaWall = (wall ?? []).map(p => sea !== null && inside(p, sea));
  return { cells, wall, gates, streets, roads, houses, fields, trees, river, sea, piers, bridges, landmarks, squares: plan.squares.map(q => P(q.x, q.y)), seaWall };
}

// A convex cell moved in from each border by gap(border)
function shrink(poly: Point[], gap: (a: Point, b: Point) => number, seed: Point): Point[] {
  let out = poly;
  poly.forEach((a, k) => {
    const b = poly[(k + 1) % poly.length];
    const n: Point = [b[1] - a[1], a[0] - b[0]];
    const l = Math.hypot(...n);
    if (!l || out.length < 3) return;
    let u: Point = [n[0] / l, n[1] / l];
    if ((seed[0] - a[0]) * u[0] + (seed[1] - a[1]) * u[1] > 0) u = [-u[0], -u[1]];
    out = clip(out, u, u[0] * a[0] + u[1] * a[1] - gap(a, b));
  });
  return out;
}

export const riverWidthFor = (plan: CityPlan) => 20 + (SIZE[plan.size].radius / Math.sqrt(SIZE[plan.size].inner)) * 0.35;
