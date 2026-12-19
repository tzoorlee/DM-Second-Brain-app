import type { Point } from '../region/geography';
import { dist, inside, lerp, nearestOn, spaced, toLine, toSegment } from './geometry';

// Streets and roads by the water. A way that only runs beside the river stays on its bank; one
// that goes to the other side crosses once, over a bridge at a right angle to the water, and
// enters it straight. Told nothing of the places: a hidden one moves no bridge.

export interface Bridge {
  // deck[0] to deck[1] is one railing, deck[3] to deck[2] the other
  deck: Point[];
  // Its middle line, from where the road is straight on one side to the other: nothing stands on it
  way: Point[];
}

// Half the width of a deck: that of the ways that cross it
export const DECK = 7;
// From the river to the deck's ends, and from there to where the road may bend
const FOOT = 9;
const STRAIGHT = 22;
// Two bridges are never closer than this, and ways that cross nearer share one
const APART = 130;
const SHARED = 175;

export interface WaysContext {
  river: Point[] | null;
  width: number;
  wall: Point[] | null;
  gates: Point[];
  // Where a bridge may stand: on the picture
  size: [number, number];
}

// Which side of the river a point is on
export function sideOf(p: Point, river: Point[]): 1 | -1 {
  let best = 0;
  let d = Infinity;
  river.slice(1).forEach((b, i) => {
    const to = toSegment(p, river[i], b);
    if (to < d) [d, best] = [to, i];
  });
  const [a, b] = [river[best], river[best + 1]];
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0 ? 1 : -1;
}

// The nearest point of the wall to a gate that is clear of the water
export function clearGate(p: Point, wall: Point[], river: Point[] | null, width: number, sea: Point[] | null): Point {
  const ring = [...wall, wall[0]];
  const shore = sea?.slice(0, -2);
  const wrong = (q: Point) => (river !== null && toLine(q, river) < width / 2 + 50) || (sea !== null && (inside(q, sea) || toLine(q, shore!) < 30));
  if (!wrong(p)) return p;
  const free = spaced(ring, 6).filter(q => !wrong(q));
  const same = river ? free.filter(q => sideOf(q, river) === sideOf(p, river)) : free;
  const from = same.length ? same : free;
  return from.length ? from.reduce((m, q) => (dist(q, p) < dist(m, p) ? q : m)) : p;
}

// A bend from a point and its direction into another, without the two
export function bend(p: Point, u: Point, q: Point, v: Point): Point[] {
  const k = dist(p, q) * 0.4;
  const [a, b]: Point[] = [[p[0] + u[0] * k, p[1] + u[1] * k], [q[0] - v[0] * k, q[1] - v[1] * k]];
  return Array.from({ length: 11 }, (_, i): Point => {
    const t = (i + 1) / 12;
    const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    return [w[0] * p[0] + w[1] * a[0] + w[2] * b[0] + w[3] * q[0], w[0] * p[1] + w[1] * a[1] + w[2] * b[1] + w[3] * q[1]];
  });
}

export const unit = (a: Point, b: Point): Point => {
  const l = dist(a, b) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};

// How much a line turns at its middle point
const turnAt = (a: Point, p: Point, b: Point): number => {
  const [u, v] = [unit(a, p), unit(p, b)];
  return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
};

// The same way with its corners worn round. Its ends, its first stretch out of a gate and its
// bridges stay as they are; `keep` puts a point back where a way may be
const ROUND = 0.28;
function wear(way: Point[], straight: Point[][], keep: (p: Point) => Point): Point[] {
  if (way.length < 3) return way;
  let line = spaced(way, 9);
  // Points on top of each other turn any way they like
  const still = (p: Point) => straight.some(s => toLine(p, s) < 0.5);
  line = line.filter((p, i) => i === 0 || i === line.length - 1 || still(p) || dist(p, line[i - 1]) > 3);
  // Nor one that comes back to where it was
  for (let i = 0; i < line.length; i++)
    for (let j = Math.min(line.length - 1, i + 14); j > i + 2; j--)
      if (dist(line[i], line[j]) < (j - i) * 3.6 && !line.slice(i + 1, j).some(still)) {
        line.splice(i + 1, j - i - 1);
        break;
      }
  line = spaced(line, 9);
  const fixed = line.map((p, i) => i === 0 || i === line.length - 1 || still(p));
  for (let k = 0; k < 150; k++) {
    const near = new Set<number>();
    // Like a bent rod: the bend is shared among more and more points around it
    const reach = 3 + Math.floor(k / 12);
    for (let i = 1; i < line.length - 1; i++)
      if (turnAt(line[i - 1], line[i], line[i + 1]) > ROUND) for (let j = i - reach; j <= i + reach; j++) if (j > 0 && j < line.length - 1 && !fixed[j]) near.add(j);
    if (!near.size) break;
    for (const i of near) {
      const [a, b, p, c, d] = [line[i - 2], line[i - 1], line[i], line[i + 1], line[i + 2]];
      const to: Point = a && d ? [(4 * (b[0] + c[0]) - a[0] - d[0]) / 6, (4 * (b[1] + c[1]) - a[1] - d[1]) / 6] : lerp(b, c, 0.5);
      line[i] = keep(lerp(p, to, 0.9));
    }
  }
  return line;
}

export function crossings(ctx: WaysContext) {
  const { river, width, wall, gates, size } = ctx;
  const bridges: Bridge[] = [];
  // The first stretch of a way out of a gate is straight
  const out = (way: Point[]) => (way.length > 2 && gates.some(g => dist(g, way[0]) < 1) && dist(way[0], way[1]) > 15 ? [[way[0], way[1]]] : []);
  if (!river) return { bridges, cross: (way: Point[]) => wear(way, out(way), p => p) };
  const ring = wall ? [...wall, wall[0]] : null;
  const line = spaced(river, 10);
  const bank = width / 2 + 15;

  // Off the water, on its side
  const ashore = (p: Point, side: 1 | -1): Point => {
    const q = nearestOn(p, river);
    const right = sideOf(p, river) === side;
    const d = dist(p, q);
    if (right && d >= bank) return p;
    let i = 0;
    line.forEach((r, k) => {
      if (dist(r, q) < dist(line[i], q)) i = k;
    });
    const u = unit(line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]);
    const n: Point = [-u[1] * side, u[0] * side];
    return [q[0] + n[0] * bank, q[1] + n[1] * bank];
  };
  const along = (points: Point[], side: 1 | -1): Point[] => {
    const off = points.map(p => ashore(p, side));
    if (off.every((p, i) => p === points[i])) return points;
    // Where the bank pushed it, a way bends there gently
    let out = off;
    for (let k = 0; k < 6; k++) out = out.map((p, i) => (i === 0 || i === out.length - 1 ? p : ashore(lerp(p, lerp(out[i - 1], out[i + 1], 0.5), 0.5), side)));
    return out;
  };

  const bridgeAt = (i: number): Bridge => {
    const c = line[i];
    const t = unit(line[Math.max(0, i - 2)], line[Math.min(line.length - 1, i + 2)]);
    const n: Point = [-t[1], t[0]];
    const at = (along: number, over: number): Point => [c[0] + t[0] * along + n[0] * over, c[1] + t[1] * along + n[1] * over];
    const half = width / 2 + FOOT;
    return { deck: [at(-DECK, -half), at(-DECK, half), at(DECK, half), at(DECK, -half)], way: [at(0, -half - STRAIGHT), at(0, -half), at(0, half), at(0, half + STRAIGHT)] };
  };
  const within = (p: Point) => (wall ? inside(p, wall) : true);
  const onPicture = (p: Point) => p[0] > 20 && p[1] > 20 && p[0] < size[0] - 20 && p[1] < size[1] - 20;
  const centre = (b: Bridge) => lerp(b.way[1], b.way[2], 0.5);

  // The nearest spot to `p` where a bridge may stand, or one that is there already
  const bridgeBy = (p: Point): Bridge => {
    const near = bridges.filter(b => within(centre(b)) === within(p)).sort((a, b) => dist(centre(a), p) - dist(centre(b), p));
    if (near[0] && dist(centre(near[0]), p) < SHARED) return near[0];
    let from = 0;
    line.forEach((q, i) => {
      if (dist(q, p) < dist(line[from], p)) from = i;
    });
    const seen = onPicture(line[from]);
    // Where the rules leave no room, as far from the wall and the gates as can be
    let fallback: Bridge | null = null;
    let room = -1;
    for (let k = 0; k < 80; k++) {
      const i = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      if (i < 1 || i >= line.length - 1) continue;
      const b = bridgeAt(i);
      const [a, , , z] = b.way;
      // Not where the river turns back under it
      if (toLine(a, river) < width / 2 + FOOT + STRAIGHT - 5 || toLine(z, river) < width / 2 + FOOT + STRAIGHT - 5) continue;
      if (bridges.some(o => dist(centre(o), centre(b)) < APART)) continue;
      const free = ring ? Math.min(...spaced([a, z], 10).map(q => toLine(q, ring)), ...gates.map(g => Math.min(dist(g, a), dist(g, z)) - 21)) : 0;
      if (free > room) [fallback, room] = [b, free];
      if (seen && !onPicture(line[i])) continue;
      if (ring && (within(a) !== within(p) || within(z) !== within(p) || spaced([a, z], 10).some(q => toLine(q, ring) < 24))) continue;
      if (gates.some(g => dist(g, a) < 45 || dist(g, z) < 45)) continue;
      bridges.push(b);
      return b;
    }
    if (near[0]) return near[0];
    const b = fallback ?? bridges[0] ?? bridgeAt(Math.min(Math.max(1, from), line.length - 2));
    if (!bridges.includes(b)) bridges.push(b);
    return b;
  };

  // `loose`: a road out to the edge of the map, which need not cross to follow the river
  const cross = (way: Point[], loose = false): Point[] => {
    if (way.length < 2) return way;
    const points = spaced(way, 12);
    const first = sideOf(points[0], river);
    const end = points[points.length - 1];
    const last = loose && toLine(end, river) < 110 ? first : sideOf(end, river);
    if (first === last) {
      const kept = along(points, first);
      return wear(kept === points ? way : kept, out(way), p => ashore(p, first));
    }
    const i = points.findIndex(p => sideOf(p, river) !== first);
    const bridge = bridgeBy(nearestOn(points[i], river));
    const [a, e1, e2, z] = sideOf(bridge.way[0], river) === first ? bridge.way : [...bridge.way].reverse();
    // Into the bridge from where the way comes nearest to it, from far enough to bend
    const into = (part: Point[], to: Point, v: Point): Point[] => {
      let k = 0;
      part.forEach((p, j) => {
        if (dist(p, to) < dist(part[k], to)) k = j;
      });
      // The more it must turn, the wider the bend
      const towards = (j: number) => (j > 0 ? unit(part[j - 1], part[j]) : unit(part[j], to));
      const sharp = (j: number) => 1 - (towards(j)[0] * v[0] + towards(j)[1] * v[1]);
      while (k > 0 && dist(part[k], to) < 52 + sharp(k) * 48) k--;
      const u = towards(k);
      return [...part.slice(0, k + 1), ...bend(part[k], u, to, v).map(p => ashore(p, sideOf(to, river))), to];
    };
    const before = into(along(points.slice(0, i), first), a, unit(a, e1));
    const after = into(along(points.slice(i), last).reverse(), z, unit(z, e2)).reverse();
    // One that ends by the foot of its bridge, too near to bend to, ends at the bridge
    const beside = (p: Point, foot: Point, v: Point) => {
      const aside = turnAt([foot[0] - v[0], foot[1] - v[1]], foot, p);
      return aside > 0.4 && dist(p, foot) < 62 * Math.sin(Math.min(aside, Math.PI / 2));
    };
    const whole = [...(!out(way).length && beside(before[0], a, unit(e1, a)) ? [a] : before), e1, e2, ...(beside(end, z, unit(e2, z)) ? [z] : after)];
    const mid = lerp(e1, e2, 0.5);
    const n = unit(e1, e2);
    // Each point stays on its own side of the bridge
    return wear(whole, [...out(way), bridge.way], p => ashore(p, (p[0] - mid[0]) * n[0] + (p[1] - mid[1]) * n[1] < 0 ? first : last));
  };
  return { bridges, cross };
}
