import { Area, AreaKind, Geography, Line, linePoints, Place, placeKey, Point } from './geography';
import { MARK_DRAWINGS } from './marks';
import { SymbolName, SYMBOLS } from './symbols';

// Draws a region as SVG. The same geography always gives the same picture, and a change
// only touches what is near it: so the players' picture, drawn without hidden places, has
// no gap where they are. No names and no text: the Atlas's pins carry them.

export const WIDTH = 1500;
export const HEIGHT = 1000;

interface Look {
  fill?: string;
  water?: boolean;
  // Symbols: how far apart, and their size at the edge and in the middle
  symbols?: SymbolName[];
  gap?: number;
  size?: [number, number];
  // How ragged the outline is
  rough: number;
}

const LOOKS: Record<AreaKind, Look> = {
  sea: { fill: '#8fb4cc', water: true, rough: 20 },
  lake: { fill: '#8fb4cc', water: true, rough: 14 },
  mountains: { symbols: ['mount-1', 'mount-2', 'mount-3', 'mount-4', 'mount-5', 'mount-6'], gap: 50, size: [66, 118], rough: 20 },
  hills: { symbols: ['hill-1', 'hill-2', 'hill-3', 'hill-4'], gap: 46, size: [42, 70], rough: 20 },
  wood: { fill: '#b3c99b', symbols: ['deciduous-1', 'deciduous-2', 'deciduous-1', 'conifer-1'], gap: 27, size: [66, 82], rough: 46 },
  marsh: { fill: '#b4cdb4', symbols: ['swamp-1', 'swamp-2'], gap: 34, size: [84, 104], rough: 40 },
  desert: { fill: '#eddfae', symbols: ['dune-1', 'dune-1', 'dune-1', 'cactus-1'], gap: 72, size: [36, 48], rough: 26 },
  salt: { fill: '#ebe7dc', symbols: ['dune-1'], gap: 120, size: [30, 40], rough: 22 },
  pans: { rough: 0 },
  'ruined-pans': { rough: 0 },
  snow: { fill: '#f2f5f6', symbols: ['coniferSnow-1'], gap: 46, size: [66, 80], rough: 30 },
};

const GROUND = {
  temperate: { fill: '#d3dcbb', scattered: ['grass-1', 'grass-1', 'grass-1', 'deciduous-1'] },
  dry: { fill: '#e2dab4', scattered: ['grass-1', 'grass-1', 'acacia-1'] },
  cold: { fill: '#d9dfd3', scattered: ['grass-1', 'grass-1', 'conifer-1'] },
} satisfies Record<Geography['ground'], { fill: string; scattered: SymbolName[] }>;

// --- Numbers that look random but depend only on the seed and the position

function hash(...values: (number | string)[]): number {
  let h = 2166136261;
  for (const char of values.join('|')) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Smooth noise, about -0.5 to 0.5
function noiseFor(seed: number) {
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

const toPixels = ([x, y]: Point): Point => [(x * WIDTH) / 100, (y * HEIGHT) / 100];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const pairs = (points: Point[], closed: boolean): [Point, Point][] =>
  points.slice(0, closed ? undefined : -1).map((p, i) => [p, points[(i + 1) % points.length]]);

// Cuts the corners
function round(points: Point[], closed: boolean): Point[] {
  for (let i = 0; i < 3; i++) {
    const cut = pairs(points, closed).flatMap(([a, b]) => [between(a, b, 0.25), between(a, b, 0.75)]);
    points = closed ? cut : [points[0], ...cut, points[points.length - 1]];
  }
  return points;
}

function split(points: Point[], closed: boolean): Point[] {
  const cut = pairs(points, closed).flatMap(([a, b]) => {
    const parts = Math.max(1, Math.round(distance(a, b) / 8));
    return Array.from({ length: parts }, (_, i) => between(a, b, i / parts));
  });
  return closed ? cut : [...cut, points[points.length - 1]];
}

// The large bends are the same for everything, so that shapes that touch stay together
function bend(noise: Noise, [x, y]: Point, large: number, rough: number): Point {
  return [
    x + noise(x / 170, y / 170) * large + noise(x / 34 + 70, y / 34) * rough,
    y + noise(x / 170 + 40, y / 170 + 40) * large + noise(x / 34, y / 34 + 70) * rough,
  ];
}

const isPans = (kind: AreaKind) => kind === 'pans' || kind === 'ruined-pans';

const areaShape = (noise: Noise, area: Area) =>
  split(round(area.points.map(toPixels), true), true).map(p => bend(noise, p, isPans(area.kind) ? 25 : 110, LOOKS[area.kind].rough));

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');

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

const NOTHING = -1;
const OUTSIDE = -2;

function layOut(g: Geography) {
  const noise = noiseFor(g.seed);
  const shapes = g.areas.map(area => areaShape(noise, area));
  const grid = new Int16Array(COLUMNS * ROWS).fill(NOTHING);
  const isWater = (i: number) => i >= 0 && !!LOOKS[g.areas[i].kind].water;
  // Water is above everything else
  for (const water of [false, true]) shapes.forEach((shape, i) => isWater(i) === water && fill(grid, shape, i));
  const top = ([x, y]: Point) => (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? OUTSIDE : grid[Math.floor(y / CELL) * COLUMNS + Math.floor(x / CELL)]);
  return { noise, shapes, top, isWater };
}

type Layout = ReturnType<typeof layOut>;

// No water at the foot of a symbol
const onLand = ({ top, isWater }: Layout, [x, y]: Point) => [[0, 0], [-16, 8], [16, 8], [0, 18], [0, -12]].every(([a, b]) => !isWater(top([x + a, y + b])));

// The nearest water to a point close to it, if it isn't in the water already
function waterNear({ top, isWater }: Layout, end: Point): Point | null {
  if (top(end) === OUTSIDE || isWater(top(end))) return null;
  for (let reach = 10; reach <= 100; reach += 10) {
    for (let turn = 0; turn < 24; turn++) {
      const angle = (turn * Math.PI) / 12;
      const at = (r: number): Point => [end[0] + Math.cos(angle) * r, end[1] + Math.sin(angle) * r];
      if (isWater(top(at(reach)))) return at(reach + 12);
    }
  }
  return null;
}

// The ends stay where they are, but a river that stops just before the water reaches it
function lineShape(layout: Layout, g: Geography, line: Line): Point[] {
  const river = line.kind === 'river';
  let points = linePoints(g, line).map(toPixels);
  if (river) {
    const [first, last] = [waterNear(layout, points[0]), waterNear(layout, points[points.length - 1])];
    points = [...(first ? [first] : []), ...points.slice(first && !line.from ? 1 : 0, last && !line.to ? -1 : undefined), ...(last ? [last] : [])];
  }
  points = split(round(points, false), false);
  return points.map((p, i) => between(p, bend(layout.noise, p, river ? 130 : 75, river ? 12 : 4), Math.min(1, Math.min(i, points.length - 1 - i) / 10)));
}

// Points symbols stay away from, found by position
function keepClear(points: { at: Point; room: number }[]) {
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
function* spread(key: string, gapX: number, gapY: number): Generator<{ at: Point; pick: (n: number) => number }> {
  for (let row = -1; row * gapY < HEIGHT + gapY; row++) {
    for (let column = -1; column * gapX < WIDTH + gapX; column++) {
      const pick = (n: number) => hash(key, row, column, n);
      yield { at: [(column + (row % 2 ? 0.5 : 0) + (pick(0) - 0.5) * 0.8) * gapX, (row + (pick(1) - 0.5) * 1.2) * gapY], pick };
    }
  }
}

// --- The picture

const PAPER =
  '<filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/>' +
  '<feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>';

// The paper grain is slow to draw: leave it out while something is dragged
export function drawRegion(g: Geography, { paper = true } = {}): string {
  const layout = layOut(g);
  const { noise, shapes, top } = layout;
  const lines = g.lines.map(line => ({ line, shape: lineShape(layout, g, line) }));
  const free = keepClear([
    ...lines.flatMap(({ line, shape }) => shape.map(at => ({ at, room: line.kind === 'road' ? 13 : 10 }))),
    ...g.places.map(p => ({ at: toPixels([p.x, p.y]), room: p.mark === 'none' ? 12 : p.mark === 'city' ? 38 : 28 })),
  ]);
  const areas = (wanted: (kind: AreaKind) => boolean, draw: (area: Area, shape: Point[], i: number) => string) =>
    g.areas.map((area, i) => (wanted(area.kind) ? draw(area, shapes[i], i) : '')).join('');

  const symbols: { at: Point; size: number; name: SymbolName }[] = [];
  g.areas.forEach((area, i) => {
    const { symbols: names, gap, size } = LOOKS[area.kind];
    if (!names || !gap || !size) return;
    for (const { at, pick } of spread(`${g.seed}|${area.id}`, gap, gap * 0.8)) {
      if (top(at) !== i || !onLand(layout, at)) continue;
      // Smaller near the edge of their area
      const around = Array.from({ length: 12 }, (_, k): Point => [at[0] + Math.cos(k) * (30 + 8 * k), at[1] + Math.sin(k) * (30 + 8 * k)]);
      const depth = around.filter(p => top(p) === i || top(p) === OUTSIDE).length / around.length;
      const scale = size[0] + (size[1] - size[0]) * depth * (0.6 + 0.4 * pick(2));
      if (free(at, scale)) symbols.push({ at, size: scale, name: names[Math.floor(pick(3) * names.length)] });
    }
  });
  const { fill: ground, scattered } = GROUND[g.ground];
  for (const { at, pick } of spread(`${g.seed}|ground`, 115, 90)) {
    const name: SymbolName = scattered[Math.floor(pick(3) * scattered.length)];
    const size = name === 'grass-1' ? 48 : 70;
    if (top(at) === NOTHING && onLand(layout, at) && pick(4) < 0.75 && free(at, size)) symbols.push({ at, size, name });
  }
  symbols.sort((a, b) => a.at[1] + a.size * 0.3 - b.at[1] - b.size * 0.3);

  const pools = (area: Area, i: number) => {
    let drawn = '';
    for (const { at, pick } of spread(`${g.seed}|${area.id}|pools`, 105, 60)) {
      const size = 6 + pick(2) * 15;
      if (pick(3) > 0.4 || top(at) !== i || !free(at, size * 3)) continue;
      const pool = Array.from({ length: 9 }, (_, k): Point => {
        const radius = size * (0.65 + pick(10 + k) * 0.5);
        return [at[0] + Math.cos((k * 2 * Math.PI) / 9) * radius * 1.5, at[1] + Math.sin((k * 2 * Math.PI) / 9) * radius * 0.7];
      });
      drawn += `<path d="${path(round(pool, true), true)}" fill="#cbdfe6" stroke="#a9bcc0"/>`;
    }
    return drawn;
  };

  const pans = (area: Area, i: number) => {
    const ruined = area.kind === 'ruined-pans';
    const colors = ruined ? ['#d5dcdb', '#e6ebea', '#c3d0d2'] : ['#f8fbfb', '#e4f0f3', '#cfe3ea'];
    let drawn = '';
    for (let y = 0; y < HEIGHT; y += 19) {
      for (let x = 0; x < WIDTH; x += 27) {
        if (hash(g.seed, area.id, x, y) < (ruined ? 0.3 : 0.05)) continue;
        const middle = bend(noise, [x + 11, y + 7], 60, 0);
        if (top(middle) !== i || !free(middle, 5)) continue;
        const pan = [[x, y], [x + 23, y], [x + 23, y + 15], [x, y + 15]].map(p => bend(noise, p as Point, 60, 0));
        drawn += `<path d="${path(pan, true)}" fill="${colors[Math.floor(hash(g.seed, y, x) * 3)]}" stroke="#a9a692" stroke-width="1.2"/>`;
      }
    }
    return drawn;
  };

  // Wider towards the mouth
  const river = (shape: Point[]) =>
    Array.from({ length: 12 }, (_, i) => shape.slice(Math.floor((i * shape.length) / 12), Math.floor(((i + 1) * shape.length) / 12) + 1))
      .map((part, i) => (part.length > 1 ? `<path class="river" d="${path(part)}" fill="none" stroke="#7da7c2" stroke-width="${2 + i * 0.5}" stroke-linecap="round" stroke-linejoin="round"/>` : ''))
      .join('');

  const way = (kind: Line['kind'], shape: Point[]) =>
    kind === 'road'
      ? `<path d="${path(shape)}" fill="none" stroke="#8d7f66" stroke-width="8.5" stroke-linecap="round"/><path d="${path(shape)}" fill="none" stroke="#f7f2e4" stroke-width="5" stroke-linecap="round"/>`
      : `<path d="${path(shape)}" fill="none" stroke="#7d6a50" stroke-width="3" stroke-dasharray="9 7"/>`;

  const water = (kind: AreaKind) => !!LOOKS[kind].water;
  const used = [...new Set(symbols.map(s => s.name))];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><defs>`,
    ...used.map(name => `<symbol id="${name}" viewBox="${SYMBOLS[name].viewBox}">${SYMBOLS[name].body}</symbol>`),
    `<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>${paper ? PAPER : ''}</defs>`,
    `<rect width="100%" height="100%" fill="${ground}"/>`,
    areas(kind => kind === 'hills' || kind === 'mountains', (a, shape) => `<path d="${path(shape, true)}" fill="${a.kind === 'hills' ? '#bdc694' : '#b9b59c'}" fill-rule="evenodd" opacity=".6" filter="url(#soft)"/>`),
    areas(
      kind => !!LOOKS[kind].fill && !water(kind),
      (a, shape, i) => `<path d="${path(shape, true)}" fill="${LOOKS[a.kind].fill}" fill-rule="evenodd" ${a.kind === 'salt' ? 'stroke="#b9b295" stroke-width="2.5"' : 'opacity=".85"'}/>${a.kind === 'salt' ? pools(a, i) : ''}`,
    ),
    ...lines.filter(l => l.line.kind === 'river').map(l => river(l.shape)),
    areas(water, (_, shape) => `<path d="${path(shape, true)}" fill="none" stroke="#b3cedb" stroke-width="16"/>`),
    areas(water, (_, shape) => `<path d="${path(shape, true)}" fill="none" stroke="#5f869f" stroke-width="4"/>`),
    areas(water, (a, shape) => `<path d="${path(shape, true)}" fill="${LOOKS[a.kind].fill}" fill-rule="evenodd"/>`),
    areas(isPans, (a, _, i) => pans(a, i)),
    ...lines.filter(l => l.line.kind !== 'river').map(l => way(l.line.kind, l.shape)),
    ...symbols.map(({ at, size, name }) => `<use href="#${name}" x="${(at[0] - size / 2).toFixed(1)}" y="${(at[1] - size / 2).toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}"/>`),
    ...g.places.map(p => (p.mark === 'none' ? '' : `<g transform="translate(${toPixels([p.x, p.y]).map(v => v.toFixed(1)).join(' ')}) scale(1.15)">${MARK_DRAWINGS[p.mark]}</g>`)),
    paper ? '<rect width="100%" height="100%" filter="url(#paper)" opacity=".35"/>' : '',
    '</svg>',
  ].join('');
}

// Areas and lines as they are drawn, in percent, for the editor to click on
export function outlines(g: Geography): Record<string, Point[]> {
  const layout = layOut(g);
  const toPercent = ([x, y]: Point): Point => [(x * 100) / WIDTH, (y * 100) / HEIGHT];
  return Object.fromEntries([
    ...g.areas.map((a, i) => [a.id, layout.shapes[i].map(toPercent)]),
    ...g.lines.map(l => [l.id, lineShape(layout, g, l).map(toPercent)]),
  ]);
}

// The keys (page, or id when there is none) of the places that stand in a sea or a lake
export function inWater(g: Geography, places: Place[] = g.places): string[] {
  const { top, isWater } = layOut(g);
  return places.filter(p => isWater(top(toPixels([Math.min(p.x, 99.9), Math.min(p.y, 99.9)])))).map(placeKey);
}
