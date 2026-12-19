import { hash } from '../city/geometry';
import { Area, AreaKind, Geography, Point } from './geography';

// The land of a region as it is drawn: the shape of each area, and which one is on top where.

export const WIDTH = 1500;
export const HEIGHT = 1000;

// How ragged the outline of an area is
const ROUGH: Record<AreaKind, number> = { sea: 20, lake: 14, mountains: 20, hills: 20, wood: 46, marsh: 40, desert: 26, salt: 22, pans: 0, 'ruined-pans': 0, snow: 30 };

const isWaterKind = (kind: AreaKind) => kind === 'sea' || kind === 'lake';

// Smooth noise, about -0.5 to 0.5
export function noiseFor(seed: number) {
  const cache = new Map<number, number>();
  const corner = (x: number, y: number) => {
    const key = x * 100003 + y;
    let value = cache.get(key);
    if (value === undefined) cache.set(key, (value = hash(seed, x, y)));
    return value;
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  const value = (x: number, y: number) => {
    const [a, b] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - a), ease(y - b)];
    return (corner(a, b) * (1 - u) + corner(a + 1, b) * u) * (1 - v) + (corner(a, b + 1) * (1 - u) + corner(a + 1, b + 1) * u) * v;
  };
  return (x: number, y: number) => (value(x, y) * 4 + value(x * 2.1 + 9, y * 2.1) * 2 + value(x * 4.3, y * 4.3 + 5)) / 7 - 0.5;
}

type Noise = ReturnType<typeof noiseFor>;

// --- Lines

export const toPixels = ([x, y]: Point): Point => [(x * WIDTH) / 100, (y * HEIGHT) / 100];
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const pairs = (points: Point[], closed: boolean): [Point, Point][] =>
  points.slice(0, closed ? undefined : -1).map((p, i) => [p, points[(i + 1) % points.length]]);

// Cuts the corners
export function round(points: Point[], closed: boolean): Point[] {
  for (let i = 0; i < 3; i++) {
    const cut = pairs(points, closed).flatMap(([a, b]) => [between(a, b, 0.25), between(a, b, 0.75)]);
    points = closed ? cut : [points[0], ...cut, points[points.length - 1]];
  }
  return points;
}

export function split(points: Point[], closed: boolean): Point[] {
  const cut = pairs(points, closed).flatMap(([a, b]) => {
    const parts = Math.max(1, Math.round(distance(a, b) / 8));
    return Array.from({ length: parts }, (_, i) => between(a, b, i / parts));
  });
  return closed ? cut : [...cut, points[points.length - 1]];
}

// The large bends are the same for everything, so that shapes that touch stay together
export function bend(noise: Noise, [x, y]: Point, large: number, rough: number): Point {
  return [
    x + noise(x / 170, y / 170) * large + noise(x / 34 + 70, y / 34) * rough,
    y + noise(x / 170 + 40, y / 170 + 40) * large + noise(x / 34, y / 34 + 70) * rough,
  ];
}

export const isPans = (kind: AreaKind) => kind === 'pans' || kind === 'ruined-pans';

const areaShape = (noise: Noise, area: Area) =>
  split(round(area.points.map(toPixels), true), true).map(p => bend(noise, p, isPans(area.kind) ? 25 : 110, ROUGH[area.kind]));

// Each point halfway to the middle of the two beside it, `times` over: no corners left
export function smooth(line: Point[], times: number, closed: boolean): Point[] {
  const n = line.length;
  for (let k = 0; k < times; k++) line = line.map((p, i) => (!closed && (i === 0 || i === n - 1) ? p : between(p, between(line[(i - 1 + n) % n], line[(i + 1) % n], 0.5), 0.5)));
  return line;
}

export const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');

// --- What is where: the area on top for each little square of the map

const CELL = 5;
const COLUMNS = WIDTH / CELL;
const ROWS = HEIGHT / CELL;

function fill(grid: Int16Array, shape: Point[], value: number) {
  const crossings: number[][] = Array.from({ length: ROWS }, () => []);
  for (const [a, b] of pairs(shape, true)) {
    const [top, bottom] = a[1] < b[1] ? [a, b] : [b, a];
    for (let row = Math.max(0, Math.ceil(top[1] / CELL - 0.5)); row < ROWS && (row + 0.5) * CELL < bottom[1]; row++) {
      crossings[row].push(top[0] + (((row + 0.5) * CELL - top[1]) / (bottom[1] - top[1])) * (bottom[0] - top[0]));
    }
  }
  crossings.forEach((xs, row) => {
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let column = Math.max(0, Math.ceil(xs[i] / CELL - 0.5)); column < COLUMNS && (column + 0.5) * CELL < xs[i + 1]; column++) grid[row * COLUMNS + column] = value;
    }
  });
}

export const NOTHING = -1;
export const OUTSIDE = -2;

export function layOut(g: Geography) {
  const noise = noiseFor(g.seed);
  const shapes = g.areas.map(area => (isWaterKind(area.kind) ? smooth(areaShape(noise, area), area.kind === 'lake' ? 14 : 8, true) : areaShape(noise, area)));
  const grid = new Int16Array(COLUMNS * ROWS).fill(NOTHING);
  const isWater = (i: number) => i >= 0 && isWaterKind(g.areas[i].kind);
  // Water is above everything else
  for (const water of [false, true]) shapes.forEach((shape, i) => isWater(i) === water && fill(grid, shape, i));
  const top = ([x, y]: Point) => (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? OUTSIDE : grid[Math.floor(y / CELL) * COLUMNS + Math.floor(x / CELL)]);
  return { noise, shapes, top, isWater };
}

export type Layout = ReturnType<typeof layOut>;

// No water at the foot of a symbol
export const onLand = ({ top, isWater }: Layout, [x, y]: Point) => [[0, 0], [-16, 8], [16, 8], [0, 18], [0, -12]].every(([a, b]) => !isWater(top([x + a, y + b])));

// Points symbols stay away from, found by position
export function keepClear(points: { at: Point; room: number }[]) {
  const SIZE = 100;
  const cells = new Map<string, typeof points>();
  for (const p of points) {
    const key = `${Math.floor(p.at[0] / SIZE)},${Math.floor(p.at[1] / SIZE)}`;
    const cell = cells.get(key);
    if (cell) cell.push(p);
    else cells.set(key, [p]);
  }
  return ([x, y]: Point, size: number) => {
    for (let c = Math.floor(x / SIZE) - 1; c <= Math.floor(x / SIZE) + 1; c++) {
      for (let r = Math.floor(y / SIZE) - 1; r <= Math.floor(y / SIZE) + 1; r++) {
        // Symbols are drawn upwards: they need more room when the point is above them
        if (cells.get(`${c},${r}`)?.some(p => distance(p.at, [x, y]) < p.room + size * (p.at[1] < y ? 0.36 : 0.22))) return false;
      }
    }
    return true;
  };
}

// Points spread over the map, each moved a little from a regular pattern. They depend on
// the key only, not on the shapes.
// `within`: only those that may fall in the box of a shape.
export function* spread(key: string, gapX: number, gapY: number, within?: Point[]): Generator<{ at: Point; pick: (n: number) => number }> {
  const range = (axis: 0 | 1, gap: number, size: number): [number, number] => {
    const [lo, hi] = within ? [within.reduce((m, p) => Math.min(m, p[axis]), size), within.reduce((m, p) => Math.max(m, p[axis]), 0)] : [0, size];
    return [Math.max(-1, Math.floor(lo / gap) - 1), Math.min(Math.ceil(size / gap), Math.ceil(hi / gap) + 1)];
  };
  const [rows, columns] = [range(1, gapY, HEIGHT), range(0, gapX, WIDTH)];
  for (let row = rows[0]; row <= rows[1]; row++) {
    for (let column = columns[0]; column <= columns[1]; column++) {
      const pick = (n: number) => hash(key, row, column, n);
      yield { at: [(column + (row % 2 ? 0.5 : 0) + (pick(0) - 0.5) * 0.8) * gapX, (row + (pick(1) - 0.5) * 1.2) * gapY], pick };
    }
  }
}
