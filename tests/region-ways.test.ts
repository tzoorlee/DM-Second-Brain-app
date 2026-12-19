import { describe, expect, it } from 'vitest';
import { generateRegion } from '../src/app/utils/generate/region';
import { toLine } from '../src/app/utils/city/geometry';
import { buildLand, Land } from '../src/app/utils/region/draw';
import { Area, Geography, Line, Place, Point } from '../src/app/utils/region/geography';

const note = { guess: false, reason: '' };
const place = (page: string, x: number, y: number, mark: Place['mark'] = 'village'): Place => ({ page, x, y, mark, ...note });
const line = (id: string, kind: Line['kind'], from: string | null, to: string | null, via: Point[] = []): Line => ({ id, kind, page: null, from, to, via, ...note });
const lake = (x: number, y: number, w: number, h: number, kind: Area['kind'] = 'lake'): Area => ({ id: 'a1', kind, page: null, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ...note });
const land = (change: Partial<Geography>): Geography => ({ version: 1, seed: 7, km: 60, ground: 'temperate', places: [], areas: [], lines: [], ...change });
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wet = (l: Land, p: Point) => l.layout.isWater(l.layout.top(p));

const lands: { name: string; land: Land }[] = [];
for (const ground of ['temperate', 'dry', 'cold'] as const)
  for (let seed = 1; seed <= 40; seed++) {
    const g = generateRegion({ what: 'region', ground, coast: seed % 2 ? 'yes' : 'no' }, seed);
    lands.push({ name: `${ground} ${seed}`, land: buildLand(g) });
    // As a DM changes it: places moved, and a lake put in the middle of the roads
    const moved: Geography = {
      ...g,
      places: g.places.map((p, i) => ({ ...p, x: Math.min(95, Math.max(5, p.x + ((i * 37 + seed) % 21) - 10)), y: Math.min(95, Math.max(5, p.y + ((i * 53 + seed) % 21) - 10)) })),
      areas: [...g.areas, { ...lake(35 + (seed % 9), 35 + (seed % 7), 14, 18), id: 'a90' }],
    };
    lands.push({ name: `edited ${ground} ${seed}`, land: buildLand(moved) });
    // Many waters close to each other, and rivers among the roads
    const spot = (k: number, over: number) => 8 + ((k * 7919 + seed * 613) % over);
    const wild: Geography = {
      ...g,
      areas: [...g.areas, ...[0, 1, 2, 3, 4].map(k => ({ ...lake(spot(k, 75), spot(k + 9, 70), 6 + (k * seed) % 11, 6 + (k + seed) % 12), id: `a${80 + k}` }))],
      lines: [...g.lines, ...[0, 1, 2].map(k => line(`l${80 + k}`, 'river', null, null, [[spot(k, 80), spot(k + 3, 80)], [spot(k + 5, 80), spot(k + 7, 80)], [spot(k + 11, 80), spot(k + 13, 80)]]))],
    };
    lands.push({ name: `wild ${ground} ${seed}`, land: buildLand(wild) });
  }

// Whether one can walk between two points
const joined = (l: Land, from: Point, to: Point) => {
  const key = (x: number, y: number) => y * 150 + x;
  const cell = (p: Point) => key(Math.min(149, Math.max(0, Math.floor(p[0] / 10))), Math.min(99, Math.max(0, Math.floor(p[1] / 10))));
  const seen = new Set([cell(from)]);
  for (const at of seen) {
    if (at === cell(to)) return true;
    const [x, y] = [at % 150, Math.floor(at / 150)];
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
      if (a >= 0 && b >= 0 && a < 150 && b < 100 && ![[2, 2], [7, 2], [2, 7], [7, 7]].some(([dx, dy]) => wet(l, [a * 10 + dx, b * 10 + dy]))) seen.add(key(a, b));
  }
  return false;
};

// The parts of a way between its first and its last point on land
const onLand = (l: Land, shape: Point[]) => {
  const seen = shape.map(p => p[0] >= 0 && p[1] >= 0 && p[0] < 1500 && p[1] < 1000);
  const from = shape.findIndex((p, i) => seen[i] && !wet(l, p));
  const to = shape.findLastIndex((p, i) => seen[i] && !wet(l, p));
  return from < 0 ? [] : shape.slice(from, to + 1);
};

describe('roads and rivers', () => {
  it('take every road around the water', () => {
    const bad: string[] = [];
    for (const { name, land: l } of lands) for (const w of l.ways) {
      const part = onLand(l, w.shape);
      // A few pixels of shore under a bend don't show
      if (part.filter(p => wet(l, p)).length > 1 && joined(l, part[0], part[part.length - 1])) bad.push(`${name} ${w.line.id}`);
    }
    expect(bad).toEqual([]);
  });

  it('go around a lake by the shorter side, and leave an end in the water where it is', () => {
    const g = land({ areas: [lake(40, 20, 20, 40)], places: [place('a', 20, 50), place('b', 80, 50), place('island', 50, 40)], lines: [line('l1', 'road', 'a', 'b'), line('l2', 'road', 'a', 'island')] });
    const l = buildLand(g);
    const [road, ferry] = ['l1', 'l2'].map(id => l.ways.find(w => w.line.id === id)!.shape);
    expect(road.some(p => wet(l, p))).toBe(false);
    expect(Math.max(...road.map(p => p[1]))).toBeGreaterThan(550);
    expect(dist(ferry[ferry.length - 1], [750, 400])).toBeLessThan(1);
  });

  it('reach a place just in the water from the shore nearest to it', () => {
    let seen = 0;
    for (let x = 58; x < 64; x += 0.25) {
      const l = buildLand(land({ areas: [lake(40, 35, 22, 30)], places: [place('a', 15, 50), place('b', x, 50)], lines: [line('l1', 'road', 'a', 'b')] }));
      const road = l.ways[0].shape;
      if (!wet(l, [x * 15, 500])) continue;
      seen++;
      expect(dist(road[road.length - 1], [x * 15, 500])).toBeLessThan(1);
      const swum = road.slice(1).reduce((s, p, i) => s + (wet(l, p) && wet(l, road[i]) ? dist(p, road[i]) : 0), 0);
      expect(swum, String(x)).toBeLessThan(110);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('have one bridge where a road crosses a river, and none elsewhere', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const { name, land: l } of lands) {
      seen += l.bridges.length;
      l.bridges.forEach((b, i) => {
        if (l.bridges.some((o, k) => k > i && dist(o.at, b.at) < 7)) bad.push(`${name} twins`);
        if (wet(l, b.at)) bad.push(`${name} in the water`);
        if (!l.ways.some(w => toLine(b.at, w.shape) < 1) || !l.rivers.some(r => toLine(b.at, r.shape) < 1)) bad.push(`${name} off its road`);
      });
      for (const w of l.ways) for (const r of l.rivers) for (let i = 1; i < w.shape.length; i++) {
        const [a, b] = [w.shape[i - 1], w.shape[i]];
        const at = r.shape.slice(1).flatMap((d, k) => {
          const c = r.shape[k];
          const turn = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
          const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / turn;
          const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / turn;
          return turn && t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99 ? [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as Point] : [];
        });
        for (const p of at) if (!wet(l, p) && !l.bridges.some(o => dist(o.at, p) < 8)) bad.push(`${name} ${w.line.id} no bridge`);
      }
    }
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThan(30);
    // Side by side on one river only when a road can't reach the other bridge
    const beside = lands.reduce((n, { land: l }) => n + l.bridges.filter((b, i) => l.bridges.some((o, k) => k > i && dist(o.at, b.at) < 30 && l.rivers.some(r => toLine(o.at, r.shape) < 1 && toLine(b.at, r.shape) < 1))).length, 0);
    expect(beside / seen).toBeLessThan(0.03);
  });

  it('take two roads that cross beside each other over one bridge', () => {
    const l = buildLand(land({ places: [place('a', 10, 40), place('b', 10, 50), place('c', 40, 46)], lines: [line('l1', 'river', null, null, [[30, -5], [30, 50], [30, 105]]), line('l2', 'road', 'a', 'c'), line('l3', 'road', 'b', 'c')] }));
    expect(l.bridges).toHaveLength(1);
    for (const w of l.ways) expect(toLine(l.bridges[0].at, w.shape)).toBeLessThan(7);
  });

  it('keep a road that weaves along a river on one bank', () => {
    const weave = Array.from({ length: 9 }, (_, i): Point => [15 + i * 8, i % 2 ? 50.8 : 49.2]);
    const l = buildLand(land({ places: [place('a', 8, 40), place('b', 92, 40)], lines: [line('l1', 'river', null, null, [[-5, 50], [50, 50], [105, 50]]), line('l2', 'road', 'a', 'b', weave)] }));
    expect(l.bridges.length).toBeLessThanOrEqual(1);
  });

  it('make one road of two that run side by side', () => {
    const l = buildLand(land({ places: [place('a', 10, 50), place('b', 90, 49), place('c', 90, 52)], lines: [line('l1', 'road', 'a', 'b', [[50, 49.5]]), line('l2', 'road', 'a', 'c', [[50, 50.6]])] }));
    const [one, two] = l.ways.map(w => w.shape);
    const middle = two.filter(p => p[0] > 250 && p[0] < 900);
    expect(middle.length).toBeGreaterThan(50);
    for (const p of middle) expect(toLine(p, one)).toBeLessThan(2);
  });

  it('make one river of two from the same spring that meet again', () => {
    const l = buildLand(land({ lines: [line('l1', 'river', null, null, [[20, 50], [45, 30], [70, 50], [95, 50]]), line('l2', 'river', null, null, [[20, 51], [45, 70], [70, 45], [90, 20]])] }));
    const two = l.rivers[1].shape;
    expect(two[two.length - 1][1]).toBeGreaterThan(350);
  });

  it('end a river where it meets another, and turn one drawn from its mouth', () => {
    const l = buildLand(land({ areas: [lake(80, -20, 40, 140, 'sea')], lines: [line('l1', 'river', null, null, [[10, 50], [90, 50]]), line('l2', 'river', null, null, [[50, 5], [50, 95]]), line('l3', 'river', null, null, [[90, 80], [20, 80]])] }));
    expect(Math.max(...l.rivers[1].shape.map(p => p[1]))).toBeLessThan(560);
    expect(l.rivers[2].shape[0][0]).toBeLessThan(400);
  });

  it('run no river out of a lake and into it again', () => {
    const g = land({ areas: [lake(30, 30, 30, 30)], lines: [line('l1', 'river', null, null, [[29, 35], [20, 45], [29, 55]]), line('l2', 'river', null, null, [[5, 80], [40, 64]])] });
    const [loop, river] = buildLand(g).rivers.map(r => r.shape);
    const l = buildLand(g);
    expect([loop[0], loop[loop.length - 1]].filter(p => wet(l, p))).toHaveLength(1);
    expect(wet(l, river[river.length - 1])).toBe(true);
    // Not the wild ones, with every point of a river in the same lake
    const bad = lands.filter(({ name, land: l }) => !name.startsWith('wild') && l.rivers.some(({ shape: s }) => wet(l, s[0]) && l.layout.top(s[0]) === l.layout.top(s[s.length - 1]) && s.some(p => !wet(l, p) && p[0] > 0 && p[1] > 0 && p[0] < 1500 && p[1] < 1000)));
    expect(bad.map(b => b.name)).toEqual([]);
  });

  it('have no elbow', () => {
    const bad: string[] = [];
    for (const { name, land: l } of lands)
      for (const { line: { id }, shape } of [...l.ways, ...l.rivers])
        for (let i = 2; i < shape.length - 3; i++) {
          const [a, b, c] = [shape[i - 1], shape[i], shape[i + 1]];
          // Those under the drawing of a place don't show
          if (dist(a, b) < 1 || dist(b, c) < 1 || l.marks.some(m => dist(m.at, b) < 45)) continue;
          const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
          if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 1.1) bad.push(`${name} ${id} ${b.map(Math.round)}`);
        }
    expect(bad).toEqual([]);
  });
});
