import type { Point } from '../region/geography';
import { dist, inside, random, toSegment } from './geometry';
import type { CityPlan, DistrictKind } from './plan';
import type { Thing } from './village';

// A castle: a curtain wall of a few straight sides around its buildings, a round tower at each
// corner, a gatehouse at each gate, a courtyard, and the outbuildings along the inside of the
// wall that the plan doesn't hold. Drawn at a larger scale than a town: see build.ts.

export interface Castle {
  wall: Point[];
  towers: Point[];
  gatehouses: { at: Point; angle: number }[];
  courtyard: Point[];
  moat: Point[] | null;
  houses: { poly: Point[]; cell: number; kind: DistrictKind; tone: number }[];
  // The builder's own keep, when no building of the plan is the keep
  keep: { at: Point; size: number } | null;
  things: Thing[];
}

// How much bigger a castle's buildings are drawn than a town's
export const CASTLE_SCALE = 3;
// From the wall to the courtyard, and from the wall to the moat's middle
const WALK = 16;
export const MOAT_OUT = 46;
export const MOAT_WIDTH = 34;

const rect = (c: Point, t: Point, w: number, h: number): Point[] => {
  const n: Point = [-t[1], t[0]];
  return [
    [c[0] - t[0] * w / 2 - n[0] * h / 2, c[1] - t[1] * w / 2 - n[1] * h / 2],
    [c[0] + t[0] * w / 2 - n[0] * h / 2, c[1] + t[1] * w / 2 - n[1] * h / 2],
    [c[0] + t[0] * w / 2 + n[0] * h / 2, c[1] + t[1] * w / 2 + n[1] * h / 2],
    [c[0] - t[0] * w / 2 + n[0] * h / 2, c[1] - t[1] * w / 2 + n[1] * h / 2],
  ];
};

// Each corner pushed out from the centre by `by`
const grown = (poly: Point[], centre: Point, by: number): Point[] =>
  poly.map(p => {
    const d = dist(p, centre) || 1;
    return [p[0] + ((p[0] - centre[0]) / d) * by, p[1] + ((p[1] - centre[1]) / d) * by];
  });

// The farthest a wall corner stands from the middle, and the moat beyond it: the castle and its
// water are kept on the picture, and the river and the sea beyond them
export const WALL_INNER = 230;
export const CASTLE_REACH = (WALL_INNER / Math.cos(Math.PI / 4)) * 1.12 + 46 + 34 / 2 + 3;

// A polygon of 4 to 7 sides, its size from the seed alone: never from the places, so a hidden
// building changes nothing of the players' wall, and a place dragged away doesn't pull it off the
// picture. What stands beyond it is warned.
export function castleWall(plan: CityPlan, centre: Point): Point[] {
  const r = random(plan.seed, 'castle-wall');
  const sides = 4 + Math.floor(r() * 4);
  const turn = r() * Math.PI * 2;
  const out = WALL_INNER / Math.cos(Math.PI / sides);
  // Corners pushed out a little each
  return Array.from({ length: sides }, (_, k): Point => {
    const a = turn + (k / sides) * Math.PI * 2;
    const rad = out * (1 + r() * 0.12);
    return [centre[0] + Math.cos(a) * rad, centre[1] + Math.sin(a) * rad];
  });
}

export interface CastleContext {
  plan: CityPlan;
  centre: Point;
  wall: Point[];
  gates: Point[];
  landmarks: { at: Point; size: number; kind: string }[];
  // The keep's size, as a building of the plan would have it
  keepSize: number;
}

export function buildCastle({ plan, centre, wall, gates, landmarks, keepSize }: CastleContext): Castle {
  const courtyard = grown(wall, centre, -WALK);
  // Each faces straight out of its side of the wall
  const gatehouses = gates.map(at => {
    let k = 0;
    wall.forEach((a, i) => {
      if (toSegment(at, a, wall[(i + 1) % wall.length]) < toSegment(at, wall[k], wall[(k + 1) % wall.length])) k = i;
    });
    const [a, b] = [wall[k], wall[(k + 1) % wall.length]];
    const n: Point = [b[1] - a[1], a[0] - b[0]];
    const away = n[0] * (at[0] - centre[0]) + n[1] * (at[1] - centre[1]) >= 0 ? 1 : -1;
    return { at, angle: Math.atan2(n[1] * away, n[0] * away) };
  });
  const moat = plan.moat ? grown(wall, centre, MOAT_OUT) : null;
  const way = (p: Point, margin: number) => gates.some(g => toSegment(p, g, centre) < margin);

  // The keep: on the far side from the first gate, where nothing stands
  let keep: Castle['keep'] = null;
  if (!landmarks.some(l => l.kind === 'keep')) {
    const r = random(plan.seed, 'castle-keep');
    const from = gates[0] ? Math.atan2(gates[0][1] - centre[1], gates[0][0] - centre[0]) + Math.PI : r() * Math.PI * 2;
    const reach = Math.min(...courtyard.map((a, i) => toSegment(centre, a, courtyard[(i + 1) % courtyard.length])));
    for (const shift of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, Math.PI]) {
      for (const far of [0.55, 0.4, 0.25]) {
        const at: Point = [centre[0] + Math.cos(from + shift) * reach * far, centre[1] + Math.sin(from + shift) * reach * far];
        if (landmarks.every(l => dist(l.at, at) > l.size + keepSize) && !way(at, keepSize) && inside(at, courtyard)) {
          keep = { at, size: keepSize };
          break;
        }
      }
      if (keep) break;
    }
    // No room: no keep of its own, rather than one on the well or on a building
  }
  const taken = [...landmarks.map(l => ({ at: l.at, size: l.size })), ...(keep ? [keep] : [])];

  // Outbuildings along the inside of the wall: stables, barracks, stores, lean-tos
  const houses: Castle['houses'] = [];
  courtyard.forEach((a, i) => {
    const b = courtyard[(i + 1) % courtyard.length];
    const len = dist(a, b);
    const t: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    // Into the courtyard
    let n: Point = [-t[1], t[0]];
    const probe: Point = [(a[0] + b[0]) / 2 + n[0] * 5, (a[1] + b[1]) / 2 + n[1] * 5];
    if (!inside(probe, courtyard)) n = [t[1], -t[0]];
    const r = random(plan.seed, 'castle-side', i);
    for (let along = 40; along < len - 40; ) {
      const w = 46 + r() * 50;
      const deep = 26 + r() * 12;
      if (along + w > len - 34) break;
      const c: Point = [a[0] + t[0] * (along + w / 2) + n[0] * (deep / 2 + 2), a[1] + t[1] * (along + w / 2) + n[1] * (deep / 2 + 2)];
      const poly = rect(c, t, w, deep);
      const clear =
        r() < 0.75 &&
        poly.every(p => inside(p, courtyard)) &&
        taken.every(o => dist(o.at, c) > o.size * 1.3 + w / 2) &&
        !way(c, 30 + w / 2) &&
        dist(c, centre) > 70;
      if (clear) houses.push({ poly, cell: -1, kind: 'castle', tone: r() });
      along += w + 6 + r() * 30;
    }
  });

  // A well in the middle of the courtyard
  const things: Thing[] = plan.squares.length ? [{ kind: 'well', at: centre, size: 16, angle: 0 }] : [];
  return { wall, towers: [...wall], gatehouses, courtyard, moat, houses, keep, things };
}
