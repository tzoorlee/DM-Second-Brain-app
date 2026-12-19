import { placeKey } from '../region/geography';
import type { Point } from '../region/geography';
import { buildBlock, House } from './blocks';
import { buildCopses, buildFields, CountryContext, Field } from './country';
import { area, clip, curve, dist, hash, inside, lerp, middle, nearestOn, random, shrink, spaced, toLine, toSegment } from './geometry';
import { CityPlan, DistrictKind, Landmark, Size } from './plan';
import { buildLand, Land, LAND_RADIUS, type LandContext } from './surroundings';
import { buildCastle, Castle, CASTLE_REACH, CASTLE_SCALE, castleWall, MOAT_OUT, MOAT_WIDTH } from './castle';
import { buildVillage, Thing, villageLanes } from './village';
import { bend, Bridge, clearGate, crossings, DECK, sideOf, unit } from './ways';

export { area, dist, hash, inside, middle };
export type { House };

// Builds a city around the plan's points: cells around a dense centre, each cell to its
// nearest district, a wall around the inner ones, gates on the wall, main streets along the
// cells' borders from the gates to the squares, over the river by bridges (ways.ts), blocks cut
// into houses (blocks.ts), fields and trees around (country.ts). Numbers depend on the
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

export interface City {
  cells: Cell[];
  wall: Point[] | null;
  gates: { id: string; at: Point }[];
  streets: Point[][];
  roads: Point[][];
  houses: House[];
  fields: Field[];
  // In parks, and over the country
  trees: Point[];
  copses: Point[];
  parks: Point[][];
  // Houses of the town that its wall doesn't hold: the ground is beaten around them
  paving: Point[][];
  river: Point[] | null;
  sea: Point[] | null;
  piers: Point[][];
  // Each a deck across the whole river: see ways.ts
  bridges: Bridge[];
  yards: Point[][];
  things: Thing[];
  plazas: Point[][];
  lands: Land[];
  landmarks: { key: string; at: Point; kind: Landmark; size: number; cell: number; poly: Point[]; angle: number }[];
  squares: Point[];
  // In each square of a town, on land and off the ways over the river
  fountains: Point[];
  // The wall as built: not on the sea, and open where the river passes
  wallRuns: { line: Point[]; closed: boolean }[];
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

const LANDMARK_SIZE: Record<Landmark, number> = { palace: 30, temple: 26, inn: 16, tower: 13, 'wizard-tower': 14, keep: 24, warehouse: 22, house: 11, stable: 18, barracks: 20, chapel: 16, hall: 22, none: 0 };
// These have a precinct of their own, with no houses in it
const GRAND: Landmark[] = ['palace', 'temple', 'keep', 'barracks', 'hall'];
// Half as wide as a street, and as a road
export const STREET = 6.5;
export const ROAD = 6;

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

// `quick`: the ground only, with no streets, buildings, fields or trees, to check where things stand
export function buildCity(plan: CityPlan, { quick = false } = {}): City {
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
  if (plan.water.kind === 'river' || (plan.water.kind === 'coast' && plan.water.river)) {
    const r = random(plan.seed, 'river');
    // Beside the main square, on a side chosen by the seed
    // A castle's river runs outside its wall
    const aside = (plan.size === 'castle' ? CASTLE_REACH + 75 : radius * (plan.size === 'village' ? 0.6 : 0.3)) * (r() < 0.5 ? -1 : 1);
    river = Array.from({ length: 13 }, (_, k) => {
      const t = (k - 6) * 220;
      const bend = aside + (r() - 0.5) * 90 * Math.min(1, Math.abs(t) / 300);
      return [centre[0] + towards[0] * t + across[0] * bend, centre[1] + towards[1] * t + across[1] * bend] as Point;
    });
    river = curve(river, 8);
  }
  if (plan.water.kind === 'coast') {
    const r = random(plan.seed, 'coast');
    const shore = plan.size === 'castle' ? CASTLE_REACH + 60 : radius * 0.9;
    const line = Array.from({ length: 15 }, (_, k): Point => {
      const t = (k - 7) * 240;
      const bend = shore + (r() - 0.5) * 70;
      return [centre[0] + towards[0] * bend + across[0] * t, centre[1] + towards[1] * bend + across[1] * t];
    });
    const far = (p: Point): Point => [p[0] + towards[0] * 3000, p[1] + towards[1] * 3000];
    sea = [...curve(line, 8), far(line[line.length - 1]), far(line[0])];
    // It ends in the sea, a little out
    const mouth = river ? river.findIndex(p => inside(p, sea!)) : -1;
    if (river && mouth > 0) river = river.slice(0, mouth + 2);
  }
  const riverWidth = 20 + spacing * 0.35;
  const inRiver = (p: Point, margin: number) => river !== null && toLine(p, river) < riverWidth / 2 + margin;
  const wet = (p: Point) => (river !== null && toLine(p, river) < riverWidth / 2 + spacing * 0.25) || (sea !== null && inside(p, sea));

  const districts = plan.districts.map(d => P(d.x, d.y));
  const cells: Cell[] = seeds.map((seed, i) => {
    const near = districts.map(d => dist(d, seed));
    const district = near.length ? near.indexOf(Math.min(...near)) : -1;
    return { seed, poly: polys[i], district, kind: district < 0 ? 'homes' : plan.districts[district].kind, inside: false, water: (sea !== null && inside(seed, sea)) || inRiver(seed, 0), square: false };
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
  const gates = plan.gates.map(g => {
    const at = onWall(P(g.x, g.y));
    return { id: g.id, at: wall && !fortress ? clearGate(at, wall, river, riverWidth, sea) : at };
  });
  // Straight out of the wall at a gate, or away from the middle
  const outOf = (at: Point): Point => {
    const away: Point = [(at[0] - centre[0]) / (dist(at, centre) || 1), (at[1] - centre[1]) / (dist(at, centre) || 1)];
    if (!wall) return away;
    let k = 0;
    wall.forEach((a, i) => {
      if (toSegment(at, a, wall![(i + 1) % wall!.length]) < toSegment(at, wall![k], wall![(k + 1) % wall!.length])) k = i;
    });
    const [a, b] = [wall[k], wall[(k + 1) % wall.length]];
    const l = dist(a, b) || 1;
    const n: Point = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    return n[0] * away[0] + n[1] * away[1] < 0 ? [-n[0], -n[1]] : n;
  };
  const { bridges, cross, joined } = crossings({ river, width: riverWidth, wall, gates: gates.map(g => g.at), sea, size: [CITY_WIDTH, CITY_HEIGHT] });

  // Streets along the cells' borders, inside the town and on land
  const key = (p: Point) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const nodes = new Map<string, { p: Point; next: Set<string>; town: boolean; wet?: boolean }>();
  cells.forEach(c => {
    // Across the river by a bridge, if there is no other way
    const bridge = c.water && river !== null && dist(c.seed, centre) < radius * 1.3 && !(sea && inside(c.seed, sea));
    if (c.water && !bridge) return;
    c.poly.forEach((a, k) => {
      const b = c.poly[(k + 1) % c.poly.length];
      for (const [p, q] of [[a, b], [b, a]]) {
        const node = nodes.get(key(p)) ?? nodes.set(key(p), { p, next: new Set(), town: false }).get(key(p))!;
        node.next.add(key(q));
        node.town ||= (c.inside || bridge) && (!wall || inside(p, wall));
        node.wet = inRiver(p, 12);
      }
    });
  });
  const town = [...nodes.values()].filter(n => n.town && !n.wet);
  const nearest = (p: Point) => (town.length ? town.reduce((m, n) => (dist(n.p, p) < dist(m.p, p) ? n : m)) : null);
  // A street already there is the easier way: streets join, and share the bridges
  const used = new Set<string>();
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
        const w = best.get(u)! + dist(node.p, other.p) * (used.has(`${u}|${v}`) ? 0.55 : other.wet || node.wet ? 5 : 1);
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
    out.slice(1).forEach((k, i) => used.add(`${out[i]}|${k}`).add(`${k}|${out[i]}`));
    return out.map(k => nodes.get(k)!.p);
  };
  // With no wall, a road comes into the houses on its own bank
  const entry = (p: Point): Point => {
    const same = river ? town.filter(n => sideOf(n.p, river!) === sideOf(p, river!)) : [];
    return same.length ? same.reduce((m, n) => (dist(n.p, p) < dist(m.p, p) ? n : m)).p : p;
  };
  const squareAt = (p: Point) => plan.squares.map(s => P(s.x, s.y)).reduce((m, q) => (dist(q, p) < dist(m, p) ? q : m));
  let streets: Point[][] = quick || open ? [] : [
    ...gates.map(g => [...(wall ? [] : [g.at]), ...path(wall ? g.at : entry(g.at), squareAt(g.at))]),
    ...plan.squares.slice(1).map(s => path(P(s.x, s.y), centre)),
    ...districts.map(d => path(d, squareAt(d))),
  ].filter(s => s.length > 1 && !(river && sideOf(s[0], river) !== sideOf(s[s.length - 1], river) && !gates.some(g => s[0] === g.at) && toLine(s[0], river) < riverWidth / 2 + 70 && !wall));
  // Streets pulled straighter, and the blocks with them
  const next = new Map<string, { p: Point; to: Set<string> }>();
  for (const s of streets) s.forEach((p, i) => {
    const node = next.get(key(p)) ?? next.set(key(p), { p, to: new Set() }).get(key(p))!;
    if (i) node.to.add(key(s[i - 1]));
    if (i < s.length - 1) node.to.add(key(s[i + 1]));
  });
  for (let k = 0; k < 4; k++) {
    const pulled = [...next].map(([id, { p, to }]) => [id, to.size < 2 ? p : lerp(p, middle([...to].map(t => next.get(t)!.p)), 0.45)] as const);
    pulled.forEach(([id, p]) => (next.get(id)!.p = p));
  }
  if (next.size) for (const c of cells) c.poly = c.poly.map(p => next.get(key(p))?.p ?? p);
  const main = new Set<string>();
  streets = streets.map(s => s.map(p => next.get(key(p))!.p));
  streets.forEach(s => s.forEach((p, i) => i && main.add([key(s[i - 1]), key(p)].sort().join('|'))));
  // From a gate, straight in
  streets = streets.map(s => {
    const g = gates.find(q => dist(q.at, s[0]) < spacing * 1.6);
    if (!g || !wall) return s;
    const out = outOf(g.at);
    const foot: Point = [g.at[0] - out[0] * 18, g.at[1] - out[1] * 18];
    const smooth = curve(s, 4);
    const k = Math.max(1, smooth.findIndex(p => dist(p, foot) > 48));
    return [g.at, foot, ...bend(foot, [-out[0], -out[1]], smooth[k], unit(smooth[k - 1], smooth[k])), ...smooth.slice(k)];
  }).map(s => cross(s.length > 14 ? s : curve(s, 4))).filter(s => s.length > 1);

  // A road that came to nothing goes to the nearest street or square of its bank, or else to
  // the houses there
  if (!quick && !open && !wall)
    for (const g of gates) {
      // One put in the river starts from the bank
      const start = inRiver(g.at, 15) ? riverWidth + 15 : STREET * 2;
      if (streets.some(s => toLine(g.at, s) < start)) continue;
      const ends = [...streets.flat(), ...plan.squares.map(s => P(s.x, s.y))].filter(p => !river || sideOf(p, river) === sideOf(g.at, river));
      const way = cross([g.at, ends.length ? ends.reduce((m, p) => (dist(p, g.at) < dist(m, g.at) ? p : m)) : entry(g.at)]);
      if (way.length > 1) streets.push(way);
    }

  // What is off the picture has no say in which side of the river a road ends on
  const onSheet = (road: Point[]): Point[] => {
    const off = road.findIndex((p, i) => i > 0 && (p[0] < -60 || p[1] < -60 || p[0] > CITY_WIDTH + 60 || p[1] > CITY_HEIGHT + 60));
    return off < 0 ? road : road.slice(0, off + 1);
  };
  // Roads from the gates to the edge, a little bent
  const cityRoads = (): Point[][] => gates.map(g => {
    const r = random(plan.seed, 'road', g.id);
    const away: Point = [g.at[0] - centre[0], g.at[1] - centre[1]];
    const len = Math.hypot(...away) || 1;
    const dir: Point = [away[0] / len, away[1] / len];
    const out = outOf(g.at);
    // Straight out of the gate, over the moat if there is one
    const reach = fortress ? 100 : 22;
    const foot: Point = [g.at[0] + out[0] * reach, g.at[1] + out[1] * reach];
    const rest = Array.from({ length: 8 }, (_, k): Point => {
      const t = 110 + k * 160;
      const aside = k ? (r() - 0.5) * 60 : 0;
      return [foot[0] + dir[0] * t - dir[1] * aside, foot[1] + dir[1] * t + dir[0] * aside];
    });
    const far = curve(rest, 6);
    return [g.at, foot, ...bend(foot, out, far[0], unit(far[0], far[1])), ...far];
  }).map(road => {
    const wetAt = sea ? road.findIndex(p => inside(p, sea!)) : -1;
    return wetAt < 0 ? road : road.slice(0, Math.max(1, wetAt));
  }).map(road => cross(onSheet(road), true));

  // Landmarks: one to a cell, in its clearest spot over the place's point
  const roads: Point[][] = quick ? [] : village ? villageLanes({ plan, centre, radius, wet, sea, gates: gates.map(g => g.at), cross: lane => cross(onSheet(lane), true) }) : cityRoads();
  const bySquare = (foot: Point) => (village ? dist(foot, centre) < 50 : cells.some(c => c.square && (inside(foot, c.poly) || toLine(foot, [...c.poly, c.poly[0]]) < 14)));
  if (!quick) (open ? roads : streets).push(...joined([...streets, ...roads], bySquare));
  const shore = sea?.slice(0, -2) ?? null;
  const ring = wall ? [...wall, wall[0]] : null;
  const taken = new Set<number>();
  const cellFor = (p: Point, room = 7) => {
    const order = cells.map((c, i) => i).sort((a, b) => dist(cells[a].seed, p) - dist(cells[b].seed, p));
    const may = order.slice(0, 12).filter(i => !taken.has(i) && !cells[i].water && !cells[i].square);
    // Room enough, or else some
    const free = (open ? may[0] : may.find((i, k) => k < 5 && roomIn(cells[i].poly) > room) ?? may.find(i => roomIn(cells[i].poly) > 7)) ?? order[0];
    taken.add(free);
    return free;
  };
  // How far a point is from what a building may not cover
  const clearance = (lines: Point[][]) => (p: Point) =>
    Math.min(
      river ? toLine(p, river) - riverWidth / 2 - 5 : Infinity,
      sea ? (inside(p, sea) ? 0 : toLine(p, shore!) - 6) : Infinity,
      ring ? toLine(p, ring) - 9 : Infinity,
      ...bridges.map(b => toLine(p, b.way) - DECK - 4),
      ...lines.map(l => toLine(p, l) - STREET - 1),
    );
  const nearBy = (lines: Point[][], at: Point, reach: number) => lines.filter(l => toLine(at, l) < reach);
  const spots = (poly: Point[]): Point[] => {
    const inner = shrink(poly, () => 4, middle(poly));
    const [xs, ys] = [inner.map(p => p[0]), inner.map(p => p[1])];
    const out: Point[] = [middle(poly)];
    if (inner.length < 3) return out;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 5) for (let y = Math.min(...ys); y < Math.max(...ys); y += 5) if (inside([x, y], inner)) out.push([x, y]);
    return out;
  };
  const edgeOf = (poly: Point[]) => (p: Point) => Math.min(...poly.map((a, k) => toSegment(p, a, poly[(k + 1) % poly.length]))) - 2;
  const roomIn = (poly: Point[]) => {
    const [edge, clear] = [edgeOf(poly), clearance(nearBy([...streets, ...roads], middle(poly), 90))];
    return Math.max(...spots(poly).map(p => Math.min(edge(p), clear(p))));
  };
  // In a village, beside the lane and the bridge rather than on them
  const put: { at: Point; size: number }[] = [];
  const beside = (point: Point, size: number): Point => {
    const clear = clearance(roads);
    for (let d = 0; d <= 140; d += 5) {
      for (let k = 0; k < (d ? 16 : 1); k++) {
        const a = (k / 16) * Math.PI * 2;
        const p: Point = [point[0] + Math.cos(a) * d, point[1] + Math.sin(a) * d];
        if (clear(p) >= size * 0.85 && dist(p, centre) > size * (village ? 0.6 : 1) + (village ? 48 : 9) && !put.some(o => dist(o.at, p) < (o.size + size) * 1.2)) return p;
      }
    }
    return point;
  };
  // Put in the water it stays there, and the DM is told; but never on a bridge
  const stays = (point: Point, size: number) => (inRiver(point, 0) || (sea !== null && inside(point, sea))) && !bridges.some(b => toLine(point, b.way) < size * 0.6 + DECK + 6);
  const landmarks: City['landmarks'] = (quick ? [] : plan.places)
    .filter(p => p.landmark !== 'none')
    .map(p => {
      const point = P(p.x, p.y);
      // A castle's buildings stand where they are, drawn large, on no block
      if (fortress) {
        const size = LANDMARK_SIZE[p.landmark] * CASTLE_SCALE;
        const onBridge = bridges.some(b => toLine(point, b.way) < size * 0.6 + DECK + 6);
        return { key: placeKey(p), at: onBridge ? beside(point, size) : point, kind: p.landmark, size, cell: cellFor(point), poly: [] as Point[], angle: 0 };
      }
      if (village) {
        const size = LANDMARK_SIZE[p.landmark] * 0.8;
        const at = stays(point, size) ? point : beside(point, size);
        put.push({ at, size });
        return { key: placeKey(p), at, kind: p.landmark, size, cell: cellFor(point), poly: [] as Point[], angle: 0 };
      }
      const grand = GRAND.includes(p.landmark);
      const cell = cellFor(point, grand ? 12 : 10);
      const { poly } = cells[cell];
      const most = LANDMARK_SIZE[p.landmark] * 1.25;
      const [edge, clear] = [edgeOf(poly), clearance(nearBy([...streets, ...roads], middle(poly), 90))];
      // As large as it may be, with the place's point under it; or only near, where that
      // would make it too small to see
      const room = [...(inside(point, poly) ? [point] : []), ...spots(poly)].map(spot => ({ spot, s: Math.min(most, edge(spot), clear(spot)), far: dist(spot, point) }));
      const under = room.filter(q => q.far < Math.min(q.s * 0.8, 11.5) && q.s >= (grand ? 10 : 8));
      const from = under.length ? under : room;
      const { spot: at, s } = from.reduce((m, q) => (q.s - q.far * 0.1 > m.s - m.far * 0.1 ? q : m));
      const size = Math.max(6, s);
      let angle = 0;
      let long = 0;
      poly.forEach((a, k) => {
        const b = poly[(k + 1) % poly.length];
        if (dist(a, b) > long) [long, angle] = [dist(a, b), Math.atan2(b[1] - a[1], b[0] - a[0])];
      });
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle <= -Math.PI / 2) angle += Math.PI;
      return { key: placeKey(p), at, kind: p.landmark, size, cell, poly: grand ? shrink(poly, () => 5, middle(poly)) : [], angle };
    });

  const v = village && !quick
    ? buildVillage({
        plan, centre, radius, wet, roads,
        clear: (p, margin) => !inRiver(p, 5) && !(sea !== null && inside(p, sea)) && bridges.every(b => toLine(p, b.way) > DECK + margin),
        districts,
        wall,
        cellOf: p => cells.indexOf(cells.reduce((m, q) => (dist(q.seed, p) < dist(m.seed, p) ? q : m))),
        landmarks,
      })
    : null;
  const fort = fortress
    ? buildCastle({ plan, centre, wall: wall!, gates: gates.map(g => g.at), landmarks: landmarks.map(l => ({ at: l.at, size: l.size, kind: l.kind })), keepSize: LANDMARK_SIZE.keep * CASTLE_SCALE })
    : null;
  // A bridge over the moat at each gate
  if (fort?.moat)
    for (const g of fort.gatehouses) {
      const t: Point = [Math.cos(g.angle), Math.sin(g.angle)];
      const n: Point = [-t[1], t[0]];
      const [from, to, w] = [8, MOAT_OUT + MOAT_WIDTH / 2 + 12, DECK];
      bridges.push({
        way: [from, from, to, to].map((d): Point => [g.at[0] + t[0] * d, g.at[1] + t[1] * d]),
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
  const yards: Point[][] = v ? [...v.yards] : [];
  const trees: Point[] = [];
  const parks: Point[][] = [];
  const paving: Point[][] = [];
  const lines = [...streets, ...roads];
  // The borders, the water and the ways near a cell, so that each house looks only at those
  const nearTo = (line: Point[] | null, at: Point, reach: number): [Point, Point][] =>
    (line ?? []).slice(1).flatMap((b, i) => (toSegment(at, line![i], b) < reach ? [[line![i], b] as [Point, Point]] : []));
  const off = (p: Point, segments: [Point, Point][], margin: number) => segments.every(([a, b]) => toSegment(p, a, b) > margin);
  const boroughs = cells.map(c => !open && outsideDistrict(c) && !c.water && dist(c.seed, districts[c.district]) < spacing * 2.2);
  cells.forEach((c, i) => {
    if (quick || open || c.square || (c.water && sea && inside(c.seed, sea))) return;
    const borough = boroughs[i];
    // Also the land a cell outside, or with its middle in the river, has within the wall
    const partly = wall !== null && dist(c.seed, centre) < radius * 2 && c.poly.some(q => inside(q, wall!));
    if (!c.inside && !borough && !partly) return;
    const r = random(plan.seed, 'cell', i);
    const reach = Math.max(...c.poly.map(q => dist(q, c.seed))) + 12;
    const rim = nearTo(ring, c.seed, reach);
    const bank = nearTo(river, c.seed, reach + riverWidth / 2);
    const beach = nearTo(shore, c.seed, reach);
    const way = lines.flatMap(l => nearTo(l, c.seed, reach));
    const foot = bridges.flatMap(b => nearTo(b.way, c.seed, reach + 12));
    const own = landmarks.find(l => l.cell === i);
    if (own && GRAND.includes(own.kind)) return;
    const fits = (p: Point[]) =>
      // Corners, and the middle of each side
      p.flatMap((a, k) => [a, lerp(a, p[(k + 1) % p.length], 0.5)]).every(
        q =>
          off(q, bank, riverWidth / 2 + 6) &&
          off(q, beach, 6) &&
          !(beach.length && inside(q, sea!)) &&
          off(q, rim, 11) &&
          (wall === null || inside(q, wall) === inside(p[0], wall)) &&
          off(q, way, STREET + 1.5) &&
          off(q, foot, DECK + 4) &&
          !(own && dist(q, own.at) < own.size * 1.25),
      ) && (wall === null || borough || inside(p[0], wall));
    const block = shrink(c.poly, (a, b) => (main.has([key(a), key(b)].sort().join('|')) ? 9 : 3.5), middle(c.poly));
    if (block.length < 3) return;
    if (c.kind === 'park') {
      const lawn = shrink(c.poly, () => 8, middle(c.poly));
      if (lawn.length > 2 && fits(lawn)) parks.push(lawn);
      for (let k = 0; k < area(block) / 190; k++) {
        const side = lerp(block[Math.floor(r() * block.length)], block[Math.floor(r() * block.length)], r());
        const p = lerp(middle(block), side, 0.5 + r() * 0.5);
        if (fits([p]) && off(p, rim, 15)) trees.push(p);
      }
      return;
    }
    const built = buildBlock(block, c.kind, r, fits, borough);
    for (const h of built.houses) {
      houses.push({ ...h, cell: i, kind: c.kind });
      if (!wall || !inside(h.poly[0], wall)) paving.push(h.poly);
    }
    yards.push(...built.yards);
  });

  // Fields and trees over the country. The DM's surroundings take the place of the fields.
  const underLand = (p: Point, by = 1.15) => plan.surroundings.some(l => dist(p, P(l.x, l.y)) < LAND_RADIUS[l.size] * by);
  const townCells = cells.filter((c, i) => c.inside || boroughs[i]);
  const edge = fort?.moat ?? wall;
  const edgeRing = edge ? [...edge, edge[0]] : null;
  const country: CountryContext = {
    seed: plan.seed,
    centre,
    radius: village ? radius * 0.75 : radius,
    size: [CITY_WIDTH, CITY_HEIGHT],
    busy: (p, margin) =>
      underLand(p) ||
      (edge !== null && (inside(p, edge) || toLine(p, edgeRing!) < margin + (fort?.moat ? MOAT_WIDTH / 2 + 4 : 8))) ||
      townCells.some(c => dist(p, c.seed) < spacing * 1.1 + margin) ||
      inRiver(p, margin) ||
      (sea !== null && (inside(p, sea) || toLine(p, shore!) < margin + 8)) ||
      streets.some(l => toLine(p, l) < margin + 4) ||
      bridges.some(b => toLine(p, b.way) < DECK + margin) ||
      // Houses stand along a village's lanes
      roads.some(l => toLine(p, l) < (village && dist(p, centre) < radius * 2.4 ? 62 : margin + 4)) ||
      (village && dist(p, centre) < 70),
  };
  const fields = quick ? [] : buildFields(country);
  const boxes = fields.map(f => ({ at: middle(f.poly), poly: f.poly }));
  const copses = quick ? [] : buildCopses(country, p => boxes.some(b => dist(b.at, p) < 60 && (inside(p, b.poly) || toLine(p, [...b.poly, b.poly[0]]) < 6)));

  // Piers from the harbour into the sea
  const piers: Point[][] = [];
  if (shore && plan.water.harbour) {
    const land = cells.filter(c => c.inside && !c.water && toLine(c.seed, shore) < spacing * 3 && !inRiver(nearestOn(c.seed, shore), 24));
    const quay = land.some(c => c.kind === 'harbour') ? land.filter(c => c.kind === 'harbour') : land;
    quay
      .sort((a, b) => toLine(a.seed, shore) - toLine(b.seed, shore))
      .slice(0, 5)
      .forEach((c, k) => {
        const r = random(plan.seed, 'pier', k);
        const bank = nearestOn(c.seed, shore);
        const base: Point = [bank[0] - towards[0] * 4, bank[1] - towards[1] * 4];
        const end: Point = [base[0] + towards[0] * (toLine(base, shore) + 40 + r() * 50), base[1] + towards[1] * (toLine(base, shore) + 40 + r() * 50)];
        const w = 6;
        piers.push([[base[0] - across[0] * w, base[1] - across[1] * w], [base[0] + across[0] * w, base[1] + across[1] * w], [end[0] + across[0] * w, end[1] + across[1] * w], [end[0] - across[0] * w, end[1] - across[1] * w]]);
      });
  }

  // The wall, but for the sea and where the river passes
  const wallRuns: City['wallRuns'] = [];
  if (wall && ring) {
    const points = spaced(ring, 4).slice(0, -1);
    const gone = points.map(p => (sea !== null && inside(p, sea)) || inRiver(p, 4));
    const start = gone.indexOf(true);
    if (start < 0) wallRuns.push({ line: wall, closed: true });
    else {
      let run: Point[] = [];
      for (let k = 1; k <= points.length; k++) {
        const i = (start + k) % points.length;
        if (!gone[i]) run.push(points[i]);
        else {
          if (run.length > 4) wallRuns.push({ line: run, closed: false });
          run = [];
        }
      }
    }
  }
  const squares = plan.squares.map(q => P(q.x, q.y));
  const centres = houses.map(h => middle(h.poly));
  // A fountain in each square, where nothing passes and no water runs
  const fountains = open
    ? []
    : squares.flatMap(at => {
        const ground = cells.filter(c => c.square && dist(c.seed, at) < spacing * 1.6);
        const dry = (p: Point) => !inRiver(p, 20) && !(sea !== null && (inside(p, sea) || toLine(p, shore!) < 18)) && bridges.every(b => toLine(p, b.way) > 24);
        const free = [at, ...ground.flatMap(c => [middle(c.poly), ...c.poly.map(q => lerp(middle(c.poly), q, 0.5))])].filter(dry);
        return free.length ? [free.reduce((m, p) => (dist(p, at) < dist(m, at) ? p : m))] : [];
      });
  // The river's bank nearest to a point, and the way to the water
  const stream: LandContext['stream'] = p => {
    if (!river) return null;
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
  };
  const lands = buildLand(plan.surroundings, {
    at: P,
    seed: plan.seed,
    stream,
    shore: p => {
      const [bank, beach] = [stream(p), sea ? { at: nearestOn(p, sea.slice(0, -2)), dir: towards, reach: 80 } : null];
      return bank && (!beach || dist(bank.at, p) < dist(beach.at, p)) ? bank : beach;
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
    cells, wall, gates, streets, roads, houses, fields, trees, copses, parks, paving, river, sea, piers, bridges, landmarks, squares, fountains, wallRuns, yards,
    things: [...(v?.things ?? []), ...(fort?.things ?? [])], plazas: v ? [v.plaza] : [], lands, castle: fort,
  };
}

export const riverWidthFor = (plan: CityPlan) => 20 + (SIZE[plan.size].radius / Math.sqrt(SIZE[plan.size].inner)) * 0.35;
