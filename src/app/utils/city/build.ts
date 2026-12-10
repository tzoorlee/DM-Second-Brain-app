import { placeKey } from '../region/geography';
import type { Point } from '../region/geography';
import { area, clip, dist, hash, inside, lerp, middle, nearestOn, random, shrink, toLine, toSegment } from './geometry';
import { CityPlan, DistrictKind, Landmark, Size } from './plan';
import { buildLand, Land, LAND_RADIUS } from './surroundings';
import { buildCastle, Castle, CASTLE_REACH, CASTLE_SCALE, castleWall, MOAT_OUT, MOAT_WIDTH } from './castle';
import { buildVillage, Thing } from './village';

export { area, dist, hash, inside, middle };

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
  // Each a deck across the whole river: deck[0] to deck[1] is one railing
  bridges: { deck: Point[] }[];
  yards: Point[][];
  things: Thing[];
  plazas: Point[][];
  lands: Land[];
  landmarks: { key: string; at: Point; kind: Landmark; size: number; cell: number; poly: Point[] }[];
  squares: Point[];
  // Parts of the wall on the sea are not built
  seaWall: boolean[];
  // Its towers, gatehouses, courtyard and moat, for a castle
  castle: Castle | null;
}

const SIZE: Record<Size, { inner: number; radius: number }> = {
  village: { inner: 9, radius: 170 },
  town: { inner: 16, radius: 150 },
  small: { inner: 28, radius: 215 },
  medium: { inner: 46, radius: 285 },
  large: { inner: 80, radius: 370 },
  // Drawn at its own scale: see castle.ts
  castle: { inner: 9, radius: 330 },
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

const LANDMARK_SIZE: Record<Landmark, number> = { palace: 30, temple: 26, inn: 16, tower: 13, 'wizard-tower': 14, keep: 24, warehouse: 22, house: 11, stable: 18, barracks: 20, chapel: 16, hall: 22, none: 0 };

const P = (x: number, y: number): Point => [(x * CITY_WIDTH) / 100, (y * CITY_HEIGHT) / 100];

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
  // A castle and its moat stay on the picture, wherever its courtyard is dragged
  const square = P(plan.squares[0].x, plan.squares[0].y);
  const centre: Point =
    plan.size === 'castle'
      ? [Math.min(Math.max(square[0], CASTLE_REACH), CITY_WIDTH - CASTLE_REACH), Math.min(Math.max(square[1], CASTLE_REACH), CITY_HEIGHT - CASTLE_REACH)]
      : square;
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
    // A castle's river runs outside its wall
    const aside = (plan.size === 'castle' ? CASTLE_REACH + 75 : radius * (plan.size === 'village' ? 0.6 : 0.3)) * (r() < 0.5 ? -1 : 1);
    river = Array.from({ length: 13 }, (_, k) => {
      const t = (k - 6) * 220;
      const bend = aside + (r() - 0.5) * 90 * Math.min(1, Math.abs(t) / 300);
      return [centre[0] + towards[0] * t + across[0] * bend, centre[1] + towards[1] * t + across[1] * bend] as Point;
    });
  } else if (plan.water.kind === 'coast') {
    const r = random(plan.seed, 'coast');
    const shore = plan.size === 'castle' ? CASTLE_REACH + 60 : radius * 0.9;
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
  const fortress = plan.size === 'castle';
  if (plan.walls && core.length && !fortress) {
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
  // A village's wall rings its houses, which stand along the roads rather than in cells
  if (plan.size === 'village' && plan.walls) {
    const r = random(plan.seed, 'village-wall');
    wall = Array.from({ length: 24 }, (_, k): Point => {
      const a = (k / 24) * 2 * Math.PI - Math.PI;
      const rad = radius * (1.05 + r() * 0.1);
      return [centre[0] + Math.cos(a) * rad, centre[1] + Math.sin(a) * rad];
    });
  }
  // A castle is always walled, around its buildings
  if (fortress) wall = castleWall(plan, centre);
  const village = plan.size === 'village';
  // Neither a village's houses nor a castle's courtyard stand in cells
  const open = village || fortress;
  for (const c of cells) c.inside = !open && !c.water && !outsideDistrict(c) && (wall ? inside(c.seed, wall) : core.includes(c));
  for (const s of open ? [] : plan.squares) {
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
  const streets: Point[][] = open ? [] : [
    ...gates.map(g => [g.at, ...path(g.at, squareAt(g.at))]),
    ...plan.squares.slice(1).map(s => path(P(s.x, s.y), centre)),
    ...districts.map(d => path(d, squareAt(d))),
  ].filter(s => s.length > 1);
  const main = new Set<string>();
  streets.forEach(s => s.forEach((p, i) => i && main.add([key(s[i - 1]), key(p)].sort().join('|'))));

  // Roads from the gates to the edge, a little bent
  const cityRoads = (): Point[][] => gates.map(g => {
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
      // A castle's buildings stand where they are, drawn large, on no block
      if (fortress) return { key: placeKey(p), at: point, kind: p.landmark, size: LANDMARK_SIZE[p.landmark] * CASTLE_SCALE, cell, poly: [] as Point[] };
      if (village) {
        const vs = LANDMARK_SIZE[p.landmark] * 0.8;
        return { key: placeKey(p), at: point, kind: p.landmark, size: vs, cell, poly: [[point[0] - vs * 1.2, point[1] - vs * 1.2], [point[0] + vs * 1.2, point[1] - vs * 1.2], [point[0] + vs * 1.2, point[1] + vs * 1.2], [point[0] - vs * 1.2, point[1] + vs * 1.2]] as Point[] };
      }
      const block = shrink(poly, () => (p.landmark === 'house' || p.landmark === 'inn' || p.landmark === 'tower' || p.landmark === 'wizard-tower' ? room * 0.35 : 6), at);
      return { key: placeKey(p), at, kind: p.landmark, size, cell, poly: block };
    });

  const v = village
    ? buildVillage({
        plan, centre, radius, wet, sea,
        gates: gates.map(g => g.at),
        districts,
        wall,
        cellOf: p => cells.indexOf(cells.reduce((m, q) => (dist(q.seed, p) < dist(m.seed, p) ? q : m))),
        landmarks,
      })
    : null;
  const fort = fortress
    ? buildCastle({ plan, centre, wall: wall!, gates: gates.map(g => g.at), landmarks: landmarks.map(l => ({ at: l.at, size: l.size, kind: l.kind })), keepSize: LANDMARK_SIZE.keep * CASTLE_SCALE })
    : null;
  const roads = v ? v.roads : cityRoads();

  // Bridges: one deck across the whole river where a street or a road crosses it
  const bridges: City['bridges'] = [];
  if (river) {
    const band = riverWidth / 2;
    for (const line of [...streets, ...roads]) {
      line.slice(1).forEach((b, i) => {
        const a = line[i];
        const steps = Math.ceil(dist(a, b) / 4);
        let from = -1;
        for (let k = 0; k <= steps; k++) {
          const wetNow = toLine(lerp(a, b, k / steps), river!) < band;
          if (wetNow && from < 0) from = k;
          if ((!wetNow || k === steps) && from >= 0) {
            const mid = lerp(a, b, (from + k) / 2 / steps);
            from = -1;
            let j = 0;
            river!.slice(1).forEach((q, m) => {
              if (toSegment(mid, river![m], q) < toSegment(mid, river![j], river![j + 1])) j = m;
            });
            const [p0, p1] = [river![j], river![j + 1]];
            const l = dist(p0, p1) || 1;
            const t: Point = [(p1[0] - p0[0]) / l, (p1[1] - p0[1]) / l];
            const n: Point = [-t[1], t[0]];
            const along = (mid[0] - p0[0]) * t[0] + (mid[1] - p0[1]) * t[1];
            const c: Point = [p0[0] + t[0] * along, p0[1] + t[1] * along];
            if (bridges.some(br => dist(middle(br.deck), c) < riverWidth * 1.5)) continue;
            const [half, wide] = [band + 12, 8];
            bridges.push({
              deck: [
                [c[0] - n[0] * half - t[0] * wide, c[1] - n[1] * half - t[1] * wide],
                [c[0] + n[0] * half - t[0] * wide, c[1] + n[1] * half - t[1] * wide],
                [c[0] + n[0] * half + t[0] * wide, c[1] + n[1] * half + t[1] * wide],
                [c[0] - n[0] * half + t[0] * wide, c[1] - n[1] * half + t[1] * wide],
              ],
            });
          }
        }
      });
    }
  }

  // A bridge over the moat at each gate
  if (fort?.moat)
    for (const g of fort.gatehouses) {
      const t: Point = [Math.cos(g.angle), Math.sin(g.angle)];
      const n: Point = [-t[1], t[0]];
      const [from, to, w] = [8, MOAT_OUT + MOAT_WIDTH / 2 + 14, 11];
      bridges.push({
        deck: [
          [g.at[0] + t[0] * from - n[0] * w, g.at[1] + t[1] * from - n[1] * w],
          [g.at[0] + t[0] * to - n[0] * w, g.at[1] + t[1] * to - n[1] * w],
          [g.at[0] + t[0] * to + n[0] * w, g.at[1] + t[1] * to + n[1] * w],
          [g.at[0] + t[0] * from + n[0] * w, g.at[1] + t[1] * from + n[1] * w],
        ],
      });
    }

  // Houses
  const houses: House[] = v ? [...v.houses] : fort ? [...fort.houses] : [];
  const fields: City['fields'] = [];
  const trees: Point[] = [];
  // The DM's surroundings take the place of the generic fields
  const underLand = (p: Point) => plan.surroundings.some(l => dist(p, P(l.x, l.y)) < LAND_RADIUS[l.size] * 1.15);
  cells.forEach((c, i) => {
    if (c.water || c.square) return;
    const r = random(plan.seed, 'cell', i);
    const d = dist(c.seed, centre);
    if (fort) {
      // Fields beyond the wall and the moat, apart from the roads
      const far = fort.moat ?? wall!;
      if (!inside(c.seed, far) && !c.poly.some(q => inside(q, far)) && d < radius * 3 && r() < 0.45 && roads.every(l => toLine(c.seed, l) > spacing * 0.5) && !underLand(c.seed)) fields.push({ poly: shrink(c.poly, () => 6, c.seed), tone: r() });
      return;
    }
    if (v) {
      // Fewer fields, apart from the lanes and the houses
      const clear = roads.every(lane => toLine(c.seed, lane) > spacing * 0.6) && !v.houses.some(h => dist(middle(h.poly), c.seed) < spacing * 0.7) && !v.yards.some(y => dist(middle(y), c.seed) < spacing * 0.6);
      if (d > radius * 1.15 && d < radius * 3 && r() < 0.4 && clear && !underLand(c.seed)) fields.push({ poly: shrink(c.poly, () => 6, c.seed), tone: r() });
      return;
    }
    const borough = outsideDistrict(c) && dist(c.seed, districts[c.district]) < spacing * 2.2;
    if (!c.inside && !borough) {
      if (d < radius * 1.9 && r() < 0.7 && !c.poly.some(q => wall && inside(q, wall)) && !underLand(c.seed)) fields.push({ poly: shrink(c.poly, () => 2.5, c.seed), tone: r() });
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
  const squares = plan.squares.map(q => P(q.x, q.y));
  const centres = houses.map(h => middle(h.poly));
  const lines = [...streets, ...roads];
  const lands = buildLand(plan.surroundings, {
    at: P,
    seed: plan.seed,
    shore: p => {
      if (river) {
        const q = nearestOn(p, river);
        const d = dist(p, q);
        const seg = river.findIndex((a, i) => i < river!.length - 1 && toSegment(q, a, river![i + 1]) < 0.01);
        const [a, b] = [river[Math.max(0, seg)], river[Math.max(0, seg) + 1]];
        const l = dist(a, b) || 1;
        // Which side of the river the point is on, even in the water
        const n: Point = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        const side = (p[0] - q[0]) * n[0] + (p[1] - q[1]) * n[1] >= 0 || d < 1 ? 1 : -1;
        const dir: Point = [-n[0] * side, -n[1] * side];
        return { at: [q[0] - dir[0] * (riverWidth / 2), q[1] - dir[1] * (riverWidth / 2)], dir, reach: riverWidth * 0.55 };
      }
      if (sea) return { at: nearestOn(p, sea.slice(0, -2)), dir: towards, reach: 80 };
      return null;
    },
    wet: p => wet(p) || cells.some(c => c.water && inside(p, c.poly)),
    busy: (p, margin) =>
      centres.some(h => dist(h, p) < margin + 10) ||
      lines.some(l => toLine(p, l) < margin + 9) ||
      squares.some(q => dist(q, p) < margin + (village ? 36 : spacing * 0.8)) ||
      landmarks.some(l => dist(l.at, p) < margin + l.size * 1.3) ||
      (wall !== null && inside(p, wall)) ||
      (fort?.moat != null && inside(p, fort.moat)) ||
      cells.some(c => c.inside && inside(p, c.poly)),
  });
  return {
    cells, wall, gates, streets, roads, houses, fields, trees, river, sea, piers, bridges, landmarks, squares, seaWall,
    yards: v?.yards ?? [], things: [...(v?.things ?? []), ...(fort?.things ?? [])], plazas: v ? [v.plaza] : [], lands, castle: fort,
  };
}

export const riverWidthFor = (plan: CityPlan) => 20 + (SIZE[plan.size].radius / Math.sqrt(SIZE[plan.size].inner)) * 0.35;
