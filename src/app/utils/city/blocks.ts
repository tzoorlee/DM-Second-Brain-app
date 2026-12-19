import type { Point } from '../region/geography';
import { area, clip, dist, lerp, middle, shrink, toSegment } from './geometry';
import type { DistrictKind } from './plan';

// A block of a town: alleys cut it into smaller ones, each with rows of joined houses along its
// edges round a courtyard. Small blocks, villas, sheds and castles are cut into lots instead.
// A piece too thin for a house is left to the street or the garden.

export interface House {
  poly: Point[];
  cell: number;
  kind: DistrictKind;
  tone: number;
  // The way its ridge runs: along the street, for a house in a row
  front?: Point;
}

interface Lots {
  // Area of a block between alleys
  block: number;
  // A house's width along the street, and how deep it is
  w: number;
  d: number;
  keep: number;
  gap: number;
  // Area of a lot, where houses stand apart
  lot?: number;
}

const LOTS: Record<Exclude<DistrictKind, 'park'>, Lots> = {
  market: { block: 2700, w: 12, d: 14, keep: 0.98, gap: 0 },
  homes: { block: 3000, w: 12, d: 12.5, keep: 0.95, gap: 0 },
  crafts: { block: 3100, w: 15, d: 15, keep: 0.96, gap: 0 },
  temple: { block: 3200, w: 15, d: 13, keep: 0.92, gap: 0 },
  poor: { block: 1100, w: 9, d: 9, keep: 0.86, gap: 0.8, lot: 120 },
  rich: { block: 4200, w: 0, d: 0, keep: 0.93, gap: 3.4, lot: 620 },
  warehouses: { block: 2600, w: 0, d: 0, keep: 0.94, gap: 0.8, lot: 430 },
  harbour: { block: 2000, w: 0, d: 0, keep: 0.94, gap: 0.6, lot: 270 },
  castle: { block: 4200, w: 0, d: 0, keep: 0.88, gap: 2.4, lot: 620 },
};

const longest = (p: Point[]) => {
  let [k, l] = [0, 0];
  p.forEach((a, i) => {
    const d = dist(a, p[(i + 1) % p.length]);
    if (d > l) [k, l] = [i, d];
  });
  return { a: p[k], b: p[(k + 1) % p.length], l };
};

// Not a sliver: as round as a house may be
export function sound(p: Point[]): boolean {
  if (p.length < 3) return false;
  const round = p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0);
  return area(p) > 28 && (4 * Math.PI * area(p)) / (round * round) > (p.length === 3 ? 0.52 : 0.4);
}

// The part of a block along each of its edges, down to a depth
function rows(block: Point[], depth: number): { poly: Point[]; t: Point }[] {
  const m = middle(block);
  const edges = block.flatMap((a, i) => {
    const b = block[(i + 1) % block.length];
    const l = dist(a, b);
    if (l < 1) return [];
    let u: Point = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    if ((m[0] - a[0]) * u[0] + (m[1] - a[1]) * u[1] < 0) u = [-u[0], -u[1]];
    return [{ u, o: u[0] * a[0] + u[1] * a[1], t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as Point }];
  });
  return edges.flatMap((e, k) => {
    let poly = clip(block, e.u, e.o + depth);
    // A corner belongs to both sides: cut along its bisector
    edges.forEach((f, j) => {
      if (j !== k && poly.length > 2) poly = clip(poly, [e.u[0] - f.u[0], e.u[1] - f.u[1]], e.o - f.o);
    });
    return poly.length > 2 ? [{ poly, t: e.t }] : [];
  });
}

export interface Block {
  houses: { poly: Point[]; tone: number; front?: Point }[];
  yards: Point[][];
}

// `fits`: clear of the water, the wall, the ways and what stands there already
export function buildBlock(poly: Point[], kind: Exclude<DistrictKind, 'park'>, r: () => number, fits: (p: Point[]) => boolean, sparse: boolean): Block {
  const spec = LOTS[kind];
  const out: Block = { houses: [], yards: [] };
  const keep = spec.keep * (sparse ? 0.82 : 1);

  // Halved across its longest side until each piece is a lot
  const lots = (p: Point[], size: number, depth: number) => {
    if (p.length < 3) return;
    const { a, b, l } = longest(p);
    if (area(p) < size * (0.75 + r() * 0.7) || depth > 7) {
      const [roll, tone] = [r(), r()];
      if (kind === 'rich') {
        const garden = shrink(p, () => 0.8, middle(p));
        if (sound(garden) && fits(garden)) out.yards.push(garden);
      }
      const house = shrink(p, () => spec.gap, middle(p));
      if (roll < keep && sound(house) && fits(house)) out.houses.push({ poly: house, tone });
      return;
    }
    const t: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const m = lerp(a, b, 0.42 + r() * 0.16);
    const at = t[0] * m[0] + t[1] * m[1];
    lots(clip(p, t, at), size, depth + 1);
    lots(clip(p, [-t[0], -t[1]], -at), size, depth + 1);
  };

  const build = (b: Point[]) => {
    const c = middle(b);
    const reach = Math.min(...b.map((p, i) => toSegment(c, p, b[(i + 1) % b.length])));
    // Too small for a courtyard
    if (spec.lot || reach < spec.d * 1.04) return lots(b, spec.lot ?? spec.w * spec.d * 1.15, 0);
    const back = shrink(b, () => spec.d + 1.5, c);
    if (back.length > 2 && area(back) > 70 && fits(back)) out.yards.push(back);
    for (const row of rows(b, spec.d)) {
      const on = row.poly.map(p => p[0] * row.t[0] + p[1] * row.t[1]);
      const [lo, hi] = [Math.min(...on), Math.max(...on)];
      const widths: number[] = [];
      for (let s = 0; s < hi - lo; s += widths[widths.length - 1]) widths.push(spec.w * (0.7 + r() * 0.7));
      const sum = widths.reduce((x, y) => x + y, 0);
      let s = lo;
      for (const width of widths) {
        const w = (width * (hi - lo)) / sum;
        const p = clip(clip(row.poly, row.t, s + w), [-row.t[0], -row.t[1]], -s);
        s += w;
        const [roll, tone] = [r(), r()];
        if (roll < keep && sound(p) && fits(p)) out.houses.push({ poly: p, tone, front: row.t });
      }
    }
  };

  // Alleys
  const split = (p: Point[], depth: number) => {
    if (p.length < 3 || area(p) < 60) return;
    if (area(p) < spec.block * (0.7 + r() * 0.7) || depth > 6) return build(p);
    const { a, b, l } = longest(p);
    const m = lerp(a, b, 0.4 + r() * 0.2);
    const turn = (r() - 0.5) * 0.3;
    const e: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const t: Point = [e[0] * Math.cos(turn) - e[1] * Math.sin(turn), e[0] * Math.sin(turn) + e[1] * Math.cos(turn)];
    const at = t[0] * m[0] + t[1] * m[1];
    split(clip(p, t, at - 2.6), depth + 1);
    split(clip(p, [-t[0], -t[1]], -at - 2.6), depth + 1);
  };
  split(poly, 0);
  return out;
}
