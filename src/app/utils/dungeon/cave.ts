import { dist, hash, lerp } from '../city/geometry';
import type { Point } from '../region/geography';

// The natural shapes of a cave: a chamber for each room's rectangle, a tunnel for each way's
// route. Each takes numbers of its own, and open ones are never told of secret ones.

// How far a chamber may swell out of its rectangle
const SWELL = 12;
// Between two steps of a tunnel
const STEP = 12.5;
// Kept between a tunnel's floor and another chamber's
const ROCK = 16;
// Two chambers nearer than this open into each other
const NEAR = 185;

export const centreOf = (rect: Point[]): Point => [(rect[0][0] + rect[2][0]) / 2, (rect[0][1] + rect[2][1]) / 2];

// A closed line around the middle of the room: no stretch of it hides behind another
export function chamber(rect: Point[], r: () => number): Point[] {
  const [cx, cy] = centreOf(rect);
  const [hw, hh] = [(rect[2][0] - rect[0][0]) / 2, (rect[2][1] - rect[0][1]) / 2];
  const [a, b] = [r() * 2 * Math.PI, r() * 2 * Math.PI];
  const raw = Array.from({ length: 28 }, (_, k): Point => {
    const t = (k / 28) * 2 * Math.PI;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    // Between an ellipse and the rectangle
    const full = (Math.abs(c / hw) ** 2.8 + Math.abs(s / hh) ** 2.8) ** (-1 / 2.8);
    const d = full * (0.95 + 0.1 * Math.sin(2 * t + a) + 0.1 * Math.sin(3 * t + b) + (r() - 0.5) * 0.16);
    const clamp = (n: number, half: number) => Math.max(-half - SWELL, Math.min(half + SWELL, n));
    return [cx + clamp(c * d, hw), cy + clamp(s * d, hh)];
  });
  // Corners cut once
  return raw.flatMap((p, i) => [lerp(p, raw[(i + 1) % raw.length], 0.25), lerp(p, raw[(i + 1) % raw.length], 0.75)]);
}

export function inside([x, y]: Point, line: Point[]): boolean {
  let is = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [[ax, ay], [bx, by]] = [line[i], line[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  }
  return is;
}

// From a point to a closed line
export function toLine(p: Point, line: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const [a, b] = [line[i], line[(i + 1) % line.length]];
    const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
    best = Math.min(best, dist(p, lerp(a, b, t)));
  }
  return best;
}

// From a chamber's centre to its wall, towards an angle
export function wallAt(line: Point[], [cx, cy]: Point, angle: number): number {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  let best = 0;
  for (let i = 0; i < line.length; i++) {
    const [a, b] = [line[i], line[(i + 1) % line.length]];
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const det = ex * dy - ey * dx;
    if (Math.abs(det) < 1e-9) continue;
    const [ax, ay] = [a[0] - cx, a[1] - cy];
    const t = (ex * ay - ey * ax) / det;
    const u = (dx * ay - dy * ax) / det;
    if (t > best && u >= 0 && u <= 1) best = t;
  }
  return best;
}

// What each cell costs a way of its own, smooth from one to the next: it makes a route wind
export function winding(seed: number, way: string): (x: number, y: number) => number {
  const known = new Map<number, number>();
  const at = (gx: number, gy: number) => {
    const key = gy * 1000 + gx;
    let n = known.get(key);
    if (n === undefined) known.set(key, (n = hash(seed, 'wind', way, gx, gy)));
    return n;
  };
  return (x, y) => {
    const [gx, gy] = [Math.floor(x / 5), Math.floor(y / 5)];
    const [fx, fy] = [x / 5 - gx, y / 5 - gy];
    const top = at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx;
    const low = at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx;
    // Squared: a few dear places to go around, not a little everywhere
    return 1 + 12 * (top * (1 - fy) + low * fy) ** 2;
  };
}

// A tunnel's middle and how wide it is on each side
export interface Step {
  at: Point;
  left: number;
  right: number;
}

function evenly(points: Point[]): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const n = Math.round(dist(a, b) / STEP);
    for (let k = 1; k <= n; k++) out.push(lerp(a, b, k / n));
  }
  return out;
}

const eased = (points: Point[]): Point[] =>
  points.map((_, i) => {
    const w = Math.min(4, i, points.length - 1 - i);
    const near = points.slice(i - w, i + w + 1);
    return [near.reduce((s, p) => s + p[0], 0) / near.length, near.reduce((s, p) => s + p[1], 0) / near.length];
  });

// From inside one chamber to inside the other, along the route; `from` and `to` are the steps
// at the two walls. `others`: the chambers it must keep off.
export function tunnel(route: Point[], ends: { line: Point[]; centre: Point }[], others: Point[][], narrow: boolean, r: () => number): { steps: Step[]; from: number; to: number } {
  const into = ({ line, centre }: (typeof ends)[number], at: Point): Point => {
    const angle = Math.atan2(at[1] - centre[1], at[0] - centre[0]);
    const d = Math.max(0, wallAt(line, centre, angle) - 45);
    return [centre[0] + Math.cos(angle) * d, centre[1] + Math.sin(angle) * d];
  };
  const raw = evenly([into(ends[0], route[0]), ...route, into(ends[1], route[route.length - 1])]);
  const soft = eased(eased(raw));
  // Chambers further than this narrow nothing
  const FAR = 60;
  const boxes = others.map(line => ({ line, x0: Math.min(...line.map(p => p[0])) - FAR, x1: Math.max(...line.map(p => p[0])) + FAR, y0: Math.min(...line.map(p => p[1])) - FAR, y1: Math.max(...line.map(p => p[1])) + FAR }));
  const room = (p: Point) =>
    boxes.reduce((d, b) => (p[0] < b.x0 || p[0] > b.x1 || p[1] < b.y0 || p[1] > b.y1 ? d : inside(p, b.line) ? 0 : Math.min(d, toLine(p, b.line))), Infinity);
  const middle = soft.map((p, i) => (room(p) < 30 ? raw[i] : p));
  const last = middle.length - 1;
  const out = middle.findIndex(p => !inside(p, ends[0].line));
  const from = Math.max(0, out);
  const back = [...middle].reverse().findIndex(p => !inside(p, ends[1].line));
  const to = Math.max(Math.min(from + 1, last), last - Math.max(0, back));

  // A short plain way is a wide mouth, in proportion to the smaller chamber
  const mouth = !narrow && (to - from) * STEP < NEAR;
  const small = Math.min(...ends.flatMap(e => [0, 1, 2, 3].map(k => wallAt(e.line, e.centre, (k * Math.PI) / 2))));
  const [least, more] = mouth ? [Math.min(46, small * 0.5), Math.min(22, small * 0.2)] : [17, 14];
  // Widths drawn every few steps, even between
  const knots = Array.from({ length: Math.ceil(middle.length / 5) + 2 }, () => [least + r() * more, least + r() * more]);
  const steps = middle.map((at, i): Step => {
    const [k, t] = [Math.floor(i / 5), (i % 5) / 5];
    const wall = Math.min(Math.abs(i - from), Math.abs(i - to)) * STEP;
    const pinch = narrow ? 1 - 0.62 * Math.exp(-((wall / 26) ** 2)) : 1;
    // Past its own mouths it keeps off its own chambers too
    const own = i > from && i < to && wall > 70 ? Math.min(...ends.map(e => toLine(at, e.line))) : Infinity;
    const most = Math.max(12, Math.min(room(at), own) - ROCK);
    const half = (side: 0 | 1) => Math.max(8, Math.min(most, knots[k][side] * (1 - t) + knots[k + 1][side] * t) * pinch);
    return { at, left: half(0), right: half(1) };
  });
  return { steps, from, to };
}

// The two sides of a tunnel, as one closed line
export function tunnelLine(steps: Step[]): Point[] {
  const left: Point[] = [];
  const right: Point[] = [];
  steps.forEach(({ at, left: l, right: w }, i) => {
    const [a, b] = [steps[Math.max(0, i - 2)].at, steps[Math.min(steps.length - 1, i + 2)].at];
    const d = dist(a, b) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
    left.push([at[0] + nx * l, at[1] + ny * l]);
    right.push([at[0] - nx * w, at[1] - ny * w]);
  });
  return [...left, ...right.reverse()];
}

// The steps up to a length past the first wall: nothing of what lies further
export function cutTunnel(steps: Step[], from: number, length: number): Step[] {
  const out = steps.slice(0, from + 1);
  let left = length;
  for (let i = from + 1; i < steps.length && left > 0; i++) {
    const [a, b] = [steps[i - 1], steps[i]];
    const d = dist(a.at, b.at);
    if (d <= left) out.push(b);
    else {
      const t = left / d;
      out.push({ at: lerp(a.at, b.at, t), left: a.left + (b.left - a.left) * t, right: a.right + (b.right - a.right) * t });
    }
    left -= d;
  }
  return out;
}
