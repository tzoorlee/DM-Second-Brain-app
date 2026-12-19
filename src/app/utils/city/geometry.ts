import type { Point } from '../region/geography';

// Numbers and shapes shared by the city and village builders. Numbers come from hash, never
// from Math.random.

// --- Numbers

export function hash(...values: (number | string)[]): number {
  let h = 2166136261;
  for (const char of values.join('|')) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const random = (...key: (number | string)[]) => {
  let n = 0;
  return () => hash(...key, n++);
};

// --- Geometry

export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// A convex polygon cut by the half-plane n·p <= c
export function clip(poly: Point[], n: Point, c: number): Point[] {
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

export function toSegment(p: Point, a: Point, b: Point): number {
  const l = dist(a, b) ** 2;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
  return Math.hypot(p[0] - (a[0] + (b[0] - a[0]) * t), p[1] - (a[1] + (b[1] - a[1]) * t));
}

// Called for every point of a map: it makes no lists
export function toLine(p: Point, line: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    // Too far to be nearer, without measuring
    if (Math.min(a[0], b[0]) - p[0] > best || p[0] - Math.max(a[0], b[0]) > best || Math.min(a[1], b[1]) - p[1] > best || p[1] - Math.max(a[1], b[1]) > best) continue;
    const d = toSegment(p, a, b);
    if (d < best) best = d;
  }
  return best;
}

// A convex cell moved in from each border by gap(border)
export function shrink(poly: Point[], gap: (a: Point, b: Point) => number, seed: Point): Point[] {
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


// The point of a line nearest to p
export function nearestOn(p: Point, line: Point[]): Point {
  let best = line[0];
  line.slice(1).forEach((b, i) => {
    const a = line[i];
    const l = dist(a, b) ** 2;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
    const q = lerp(a, b, t);
    if (dist(q, p) < dist(best, p)) best = q;
  });
  return best;
}

// A smooth line through the points, `n` steps between two
export function curve(points: Point[], n = 6, closed = false): Point[] {
  if (points.length < 3) return points;
  const count = points.length;
  const at = (i: number): Point => (closed ? points[((i % count) + count) % count] : points[Math.max(0, Math.min(count - 1, i))]);
  const out: Point[] = [];
  for (let i = 0; i < (closed ? count : count - 1); i++) {
    const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const on = (d: 0 | 1) => 0.5 * (2 * a[d] + (b[d] - p[d]) * t + (2 * p[d] - 5 * a[d] + 4 * b[d] - q[d]) * t * t + (3 * a[d] - p[d] - 3 * b[d] + q[d]) * t * t * t);
      out.push([on(0), on(1)]);
    }
  }
  if (!closed) out.push(points[count - 1]);
  return out;
}

// Whether two convex shapes lie over each other by more than `by`
export function overlap(a: Point[], b: Point[], by = 0.5): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
      const l = dist(p, q);
      if (!l) continue;
      const n: Point = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
      const on = (s: Point[]) => s.map(v => v[0] * n[0] + v[1] * n[1]);
      const [u, v] = [on(a), on(b)];
      if (Math.min(...u) > Math.max(...v) - by || Math.min(...v) > Math.max(...u) - by) return false;
    }
  }
  return true;
}

// The same line with a point every `step` or less
export function spaced(line: Point[], step: number): Point[] {
  const out: Point[] = [line[0]];
  line.slice(1).forEach((b, i) => {
    const n = Math.max(1, Math.ceil(dist(line[i], b) / step));
    for (let k = 1; k <= n; k++) out.push(lerp(line[i], b, k / n));
  });
  return out;
}
