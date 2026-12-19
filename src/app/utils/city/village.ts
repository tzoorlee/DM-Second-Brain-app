import type { Point } from '../region/geography';
import type { TopSymbol } from '../symbols/top';
import { curve, dist, inside, lerp, nearestOn, overlap, random, toLine } from './geometry';
import type { CityPlan, DistrictKind } from './plan';

// A village: no blocks of districts. Lanes run from the open space out through the roads in;
// houses stand along them, each with a yard, thick near the middle and thinning out, and a
// few farms lie apart along the roads.

export interface Thing {
  kind: TopSymbol;
  at: Point;
  size: number;
  angle: number;
}

export interface LaneContext {
  plan: CityPlan;
  centre: Point;
  radius: number;
  wet: (p: Point) => boolean;
  sea: Point[] | null;
  // Where the roads in are, on the map
  gates: Point[];
  // Over the river by a bridge, or along it on its bank
  cross: (lane: Point[]) => Point[];
}

export interface VillageContext {
  plan: CityPlan;
  centre: Point;
  radius: number;
  wet: (p: Point) => boolean;
  // Off the water, and off the bridges by a margin
  clear: (p: Point, margin: number) => boolean;
  roads: Point[][];
  districts: Point[];
  cellOf: (p: Point) => number;
  wall: Point[] | null;
  landmarks: { at: Point; size: number }[];
}

export interface Village {
  houses: { poly: Point[]; cell: number; kind: DistrictKind; tone: number }[];
  yards: Point[][];
  things: Thing[];
  plaza: Point[];
}

const OPEN = 42;

const rect = (c: Point, t: Point, w: number, h: number): Point[] => {
  const n: Point = [-t[1], t[0]];
  return [
    [c[0] - t[0] * w / 2 - n[0] * h / 2, c[1] - t[1] * w / 2 - n[1] * h / 2],
    [c[0] + t[0] * w / 2 - n[0] * h / 2, c[1] + t[1] * w / 2 - n[1] * h / 2],
    [c[0] + t[0] * w / 2 + n[0] * h / 2, c[1] + t[1] * w / 2 + n[1] * h / 2],
    [c[0] - t[0] * w / 2 + n[0] * h / 2, c[1] - t[1] * w / 2 + n[1] * h / 2],
  ];
};

// The roads in, from the open space out to the edge of the map, then the side lanes off them
export function villageLanes(ctx: LaneContext): Point[][] {
  const { plan, centre, radius, wet, sea } = ctx;
  const seedTurn = random(plan.seed, 'village')() * Math.PI * 2;

  // Where the lanes go: the roads in, or the four winds
  const targets = ctx.gates.length
    ? ctx.gates
    : [0, 1, 2, 3].map(k => [centre[0] + Math.cos(seedTurn + (k * Math.PI) / 2) * radius * 1.2, centre[1] + Math.sin(seedTurn + (k * Math.PI) / 2) * radius * 1.2] as Point);
  const roads = targets.map((target, i) => {
    const r = random(plan.seed, 'lane', i);
    let dir: Point = [target[0] - centre[0], target[1] - centre[1]];
    let len = Math.hypot(...dir);
    if (len < 20) {
      const a = seedTurn + i * 2.4;
      dir = [Math.cos(a), Math.sin(a)];
      len = 1;
    }
    const u: Point = [dir[0] / len, dir[1] / len];
    const lane: Point[] = [centre];
    // Bent a little, out to the edge of the map
    for (let k = 1; k <= 12; k++) {
      const t = k * 150;
      const bend = (r() - 0.5) * 50;
      lane.push([centre[0] + u[0] * t - u[1] * bend, centre[1] + u[1] * t + u[0] * bend]);
    }
    const wetAt = sea ? lane.findIndex(p => inside(p, sea)) : -1;
    return ctx.cross(curve(wetAt < 0 ? lane : lane.slice(0, Math.max(2, wetAt)), 5));
  });
  // Side lanes off the roads in, near the middle
  const mains = roads.length;
  for (let i = 0; i < mains; i++) {
    const r = random(plan.seed, 'side', i);
    const a = roads[i][0];
    const b = roads[i].find(p => dist(p, a) > 60) ?? roads[i][1];
    const l = dist(a, b) || 1;
    const u: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (let k = 0; k < 3; k++) {
      if (r() < 0.3) continue;
      const at = radius * (0.35 + r() * 0.5);
      const from = nearestOn([a[0] + u[0] * at, a[1] + u[1] * at], roads[i]);
      const side = r() < 0.5 ? -1 : 1;
      const turn = (side * Math.PI) / 2 + (r() - 0.5) * 0.6;
      const dir: Point = [u[0] * Math.cos(turn) - u[1] * Math.sin(turn), u[0] * Math.sin(turn) + u[1] * Math.cos(turn)];
      const len = radius * (0.5 + r() * 0.4);
      const mid: Point = [from[0] + dir[0] * len * 0.5 + u[0] * (r() - 0.5) * 20, from[1] + dir[1] * len * 0.5 + u[1] * (r() - 0.5) * 20];
      const lane = curve([from, mid, [from[0] + dir[0] * len, from[1] + dir[1] * len]], 5);
      // Clear of the other lanes but where it starts
      if (!lane.some(wet) && roads.every((o, j) => j === i || lane.slice(1).every(p => toLine(p, o) > 40)) && lane.slice(4).every(p => toLine(p, roads[i]) > 18)) roads.push(lane);
    }
  }

  return roads;
}

export function buildVillage(ctx: VillageContext): Village {
  const { plan, centre, radius, wet, roads } = ctx;
  // The roads in come first, then the side lanes
  const mains = plan.gates.length || 4;
  const houses: Village['houses'] = [];
  const yards: Point[][] = [];
  const things: Thing[] = [{ kind: 'well', at: centre, size: 7, angle: 0 }];
  const taken: { c: Point; r: number }[] = [{ c: centre, r: OPEN }];
  const free = (c: Point, r: number, own: number, off: number) =>
    !wet(c) &&
    (ctx.wall === null || toLine(c, [...ctx.wall, ctx.wall[0]]) > r + 6) &&
    !taken.some(o => dist(o.c, c) < (o.r + r) * 0.72) &&
    !ctx.landmarks.some(l => dist(l.at, c) < l.size * 1.3 + r) &&
    roads.every((lane, j) => toLine(c, lane) > (j === own ? off - 4 : off - 2));
  const kindAt = (p: Point): DistrictKind => {
    if (!ctx.districts.length) return 'homes';
    const near = ctx.districts.map(d => dist(d, p));
    return plan.districts[near.indexOf(Math.min(...near))].kind;
  };
  // A house on a bridge's foot, or over the bank, is not built
  const addHouse = (c: Point, t: Point, w: number, h: number, tone: number) => {
    const poly = rect(c, t, w, h);
    if (!poly.every(p => ctx.clear(p, 4)) || houses.some(o => overlap(o.poly, poly)) || yards.some(y => overlap(y, poly))) return;
    houses.push({ poly, cell: ctx.cellOf(c), kind: kindAt(c), tone });
    taken.push({ c, r: Math.max(w, h) / 2 });
  };

  const addYard = (poly: Point[]) => {
    if (poly.every(p => ctx.clear(p, 4) && roads.every(lane => toLine(p, lane) > 9)) && !houses.some(h => overlap(h.poly, poly)) && !yards.some(y => overlap(y, poly))) yards.push(poly);
  };

  // Each house takes its numbers from where it stands, all drawn before it is placed: a new
  // place moves only the houses next to it
  roads.forEach((lane, li) => {
    const lr = random(plan.seed, 'houses', li);
    let farm = li < mains && lr() < 0.75;
    const farmSide = lr() < 0.5 ? -1 : 1;
    let step = 0;
    let s = 0;
    for (let k = 1; k < lane.length; k++) {
      const [a, b] = [lane[k - 1], lane[k]];
      const l = dist(a, b);
      const t: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const n: Point = [-t[1], t[0]];
      // On from where the last stretch left
      for (; s < l; s += 23 + random(plan.seed, 'step', li, step++)() * 6) {
        const p = lerp(a, b, s / l);
        const d = dist(p, centre);
        if (d < OPEN + 6) continue;
        // A farm apart, out along the road
        if (farm && d > radius * 1.6 && d < radius * 2.3) {
          farm = false;
          const side = farmSide;
          const c: Point = [p[0] + n[0] * side * 34, p[1] + n[1] * side * 34];
          if (free(c, 30, li, 30)) {
            addHouse(c, t, 18, 12, lr());
            const barn: Point = [c[0] + t[0] * 26 + n[0] * side * 6, c[1] + t[1] * 26 + n[1] * side * 6];
            things.push({ kind: 'barn', at: barn, size: 14, angle: Math.atan2(t[1], t[0]) }, { kind: 'haystack', at: [c[0] - t[0] * 22 + n[0] * side * 14, c[1] - t[1] * 22 + n[1] * side * 14], size: 6, angle: 0 });
            taken.push({ c: barn, r: 16 });
            addYard(rect([c[0] + n[0] * side * 30, c[1] + n[1] * side * 30], t, 60, 34));
          }
          continue;
        }
        const thick = d < radius * 0.6 ? 0.97 : d < radius * 1.1 ? 0.95 - (0.5 * (d - radius * 0.6)) / (radius * 0.5) : d < radius * 1.9 ? 0.35 * (1 - (d - radius * 1.1) / (radius * 0.8)) : 0;
        for (const side of [-1, 1]) {
          const r = random(plan.seed, 'house', li, step, side);
          const [roll, w, h, jog, tone, more, w2, h2, tone2, depth] = [r(), 16 + r() * 10, 12 + r() * 6, r() * 4, r(), r(), 14 + r() * 10, 11 + r() * 6, r(), 10 + r() * 14];
          if (roll > thick) continue;
          const off = 10 + h / 2 + jog;
          const c: Point = [p[0] + n[0] * side * off, p[1] + n[1] * side * off];
          if (!free(c, Math.max(w, h) / 2, li, off)) continue;
          addHouse(c, t, w, h, tone);
          // Near the middle a second row behind, further out a yard or a garden
          if (d < radius * 0.8 && more < 0.75) {
            const back = off + h / 2 + h2 / 2 + 5;
            const c2: Point = [p[0] + n[0] * side * back, p[1] + n[1] * side * back];
            if (free(c2, Math.max(w2, h2) / 2, li, back)) addHouse(c2, t, w2, h2, tone2);
          } else if (d > radius * 0.3 && more < 0.8) {
            const y: Point = [c[0] + n[0] * side * (h / 2 + depth / 2 + 1), c[1] + n[1] * side * (h / 2 + depth / 2 + 1)];
            if (!wet(y) && !taken.some(o => dist(o.c, y) < o.r)) addYard(rect(y, t, w + 2, depth));
          }
        }
      }
      s -= l;
    }
  });

  const pr = random(plan.seed, 'plaza');
  const plaza = Array.from({ length: 10 }, (_, k): Point => {
    const a = (k / 10) * Math.PI * 2;
    const rr = OPEN * (0.85 + pr() * 0.3);
    return [centre[0] + Math.cos(a) * rr, centre[1] + Math.sin(a) * rr];
  });
  return { houses, yards, things, plaza };
}
