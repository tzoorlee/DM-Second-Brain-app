import { describe, expect, it } from 'vitest';
import { generateRegion } from '../src/app/utils/generate/region';
import { inside } from '../src/app/utils/city/geometry';
import { buildLand, drawRegion, outlines } from '../src/app/utils/region/draw';
import { forPlayers } from '../src/app/utils/region/check';
import type { Area, Geography, Line, Point } from '../src/app/utils/region/geography';
import { SIZES } from '../src/app/utils/region/symbols';

const note = { guess: false, reason: '' };
const lands = (['temperate', 'dry', 'cold'] as const).flatMap(ground =>
  Array.from({ length: 25 }, (_, i) => ({ name: `${ground} ${i + 1}`, g: generateRegion({ what: 'region', ground, coast: i % 2 ? 'no' : 'yes' }, i + 1) })));

describe('the look of regions', () => {
  it('puts no mountain or hill on a road, a river, a lake or a place', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const { name, g } of lands) {
      const l = buildLand(g);
      const matter = [...l.ways, ...l.rivers].flatMap(w => w.shape).concat(l.marks.filter(m => m.place.mark !== 'none').map(m => m.at));
      for (const s of l.symbols) {
        const size = SIZES[s.kind];
        if (!size) continue;
        seen++;
        const [w, h] = size.map(v => v * s.size);
        const body: Point[] = [[s.at[0] - w, s.at[1]], [s.at[0] + w, s.at[1]], [s.at[0], s.at[1] - h]];
        if (matter.some(p => inside(p, body))) bad.push(`${name} ${s.kind} ${s.at.map(Math.round)}`);
        if (body.some(p => l.layout.isWater(l.layout.top(p)))) bad.push(`${name} ${s.kind} in water`);
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  });

  it('puts nothing in the water, and fields on open land only', () => {
    const bad: string[] = [];
    for (const { name, g } of lands) {
      const l = buildLand(g);
      for (const s of l.symbols) if (l.layout.isWater(l.layout.top(s.at))) bad.push(`${name} ${s.kind}`);
      for (const f of l.fields) for (const p of f.strips.flatMap(s => s.poly)) if (l.layout.top(p) !== -1) bad.push(`${name} field`);
    }
    expect(bad).toEqual([]);
  });

  it('draws a village on the shore inland, its road with it, and moves no point', () => {
    const coast = (x: number): Geography => ({
      version: 1, seed: 7, km: 60, ground: 'temperate', places: [{ page: 'port', x, y: 50, mark: 'village', ...note }, { page: 'b', x: 90, y: 50, mark: 'village', ...note }],
      areas: [{ id: 'a1', kind: 'sea', page: null, points: [[-20, -20], [40, -20], [40, 120], [-20, 120]], ...note }], lines: [{ id: 'l1', kind: 'road', page: null, from: 'port', to: 'b', via: [], ...note }],
    });
    let moved = 0;
    for (let x = 36; x < 44; x += 0.2) {
      const g = coast(x);
      const before = structuredClone(g);
      const l = buildLand(g);
      const { at } = l.marks[0];
      const wet = (dx: number) => l.layout.isWater(l.layout.top([at[0] + dx, at[1]]));
      expect(g).toEqual(before);
      expect(Math.hypot(l.ways[0].shape[0][0] - at[0], l.ways[0].shape[0][1] - at[1])).toBeLessThan(0.01);
      if (l.layout.isWater(l.layout.top([x * 15, 500]))) expect(at[0]).toBeCloseTo(x * 15);
      else expect([wet(-24), wet(0), wet(24)], String(x)).toEqual([false, false, false]);
      if (at[0] > x * 15 + 1) moved++;
    }
    expect(moved).toBeGreaterThan(3);
    // At the edge of the map it stays on the map
    const edge = { ...coast(100), areas: [{ ...coast(100).areas[0], points: [[97, -20], [120, -20], [120, 120], [97, 120]] as Point[] }] };
    for (let x = 95; x <= 100; x += 0.5) expect(buildLand({ ...edge, places: [{ ...edge.places[0], x }, edge.places[1]] }).marks[0].at[0]).toBeLessThanOrEqual(1500);
  });

  it('leaves no trace of hidden places, waters and lines', () => {
    for (const { g } of lands.slice(0, 12)) {
      const full: Geography = {
        ...g, places: [...g.places, { page: 'lair', x: 45, y: 45, mark: 'village', ...note }],
        areas: [...g.areas, { id: 'a80', kind: 'lake', page: 'lair', points: [[40, 30], [60, 30], [60, 60], [40, 60]], ...note }],
        lines: [{ id: 'l80', kind: 'river', page: 'lair', from: null, to: null, via: [[5, 5], [95, 95]], ...note }, { id: 'l81', kind: 'road', page: null, from: 'lair', to: g.places[0].id!, via: [], ...note }, ...g.lines],
      };
      const players = forPlayers(full, page => page !== 'lair');
      expect(drawRegion(players)).toBe(drawRegion(g));
      expect(drawRegion(full)).not.toBe(drawRegion(g));
    }
  });

  it('never ends a river where a hidden lake is', () => {
    const area = (id: string, kind: Area['kind'], page: string | null, x: number, y: number, w: number, h: number): Area => ({ id, kind, page, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ...note });
    const river = (id: string, ...via: Point[]): Line => ({ id, kind: 'river', page: null, from: null, to: null, via, ...note });
    const base: Geography = { version: 1, seed: 7, km: 60, ground: 'temperate', places: [], areas: [area('a1', 'sea', null, 80, -20, 40, 140), area('a2', 'lake', 'lair', 35, 35, 20, 25)], lines: [] };
    const seen = (...lines: Line[]) => forPlayers({ ...base, lines }, page => page !== 'lair').lines;
    // From the hills into the lake, or just short of it: gone
    expect(seen(river('l1', [10, 10], [45, 48]), river('l2', [10, 90], [33, 50]))).toEqual([]);
    // Between the lake and the sea, the edge or another river: it springs where the lake is
    expect(seen(river('l1', [45, 48], [90, 50]))).toEqual([river('l1', [45, 48], [90, 50])]);
    expect(seen(river('l1', [90, 50], [60, 55], [45, 48]))).toEqual([river('l1', [45, 48], [60, 55], [90, 50])]);
    expect(seen(river('l1', [-5, 50], [45, 48]))).toEqual([river('l1', [45, 48], [-5, 50])]);
    expect(seen(river('l1', [10, 80], [95, 80]), river('l2', [50, 80], [45, 48]))[1]).toEqual(river('l2', [45, 48], [50, 80]));
    // What flowed into a river left out goes with it; by the edge is as good as off it
    expect(seen(river('l1', [10, 10], [45, 48]), river('l2', [5, 40], [24, 25]))).toEqual([]);
    expect(seen(river('l1', [45, 48], [45, 98]))).toHaveLength(1);
    // One that only passes through, or never meets it, stays as it is
    expect(seen(river('l1', [10, 48], [90, 48]), river('l2', [10, 10], [20, 20]))).toHaveLength(2);
    // Known: nothing changes
    expect(forPlayers({ ...base, lines: [river('l1', [10, 10], [45, 48])] }, () => true).lines).toHaveLength(1);
  });

  it('gives the editor the outline of every area and line, as drawn', () => {
    for (const { g } of lands.slice(0, 8)) {
      const shapes = outlines(g);
      expect(Object.keys(shapes).sort()).toEqual([...g.areas, ...g.lines].map(i => i.id).sort());
      const l = buildLand(g);
      for (const w of l.ways) expect(shapes[w.line.id][0][0]).toBeCloseTo(w.shape[0][0] / 15);
    }
  });
});
