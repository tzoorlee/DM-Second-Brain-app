import { describe, expect, it } from 'vitest';
import { generate } from '../src/app/utils/generate/choice';
import { generateRegion } from '../src/app/utils/generate/region';
import { GeographySchema } from '../src/app/utils/region/check';
import { drawRegion, inWater } from '../src/app/utils/region/draw';
import { Geography, GROUNDS, Point } from '../src/app/utils/region/geography';
import { MAX_SEED } from '../src/app/utils/watabou';

type RegionChoice = Parameters<typeof generateRegion>[0];
const region = (seed: number, change: Partial<RegionChoice> = {}) => generateRegion({ what: 'region', ground: 'any', coast: 'any', ...change }, seed);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const insidePoly = ([x, y]: Point, poly: Point[]) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const water = (g: Geography) => g.areas.filter(a => a.kind === 'sea' || a.kind === 'lake');
const off = ([x, y]: Point) => x < 0 || x > 100 || y < 0 || y > 100;

describe('generated regions', () => {
  it('gives the same land for the same choices and seed, and others for others', () => {
    expect(region(42)).toEqual(region(42));
    expect(generate({ what: 'region', ground: 'any', coast: 'any' }, 42)).toEqual({ map: 'region', geography: region(42) });
    expect(new Set(seeds(30).map(s => JSON.stringify(region(s).areas.map(a => a.kind)))).size).toBeGreaterThanOrEqual(15);
    expect(new Set(seeds(30).map(s => region(s).ground)).size).toBe(3);
  });

  it('gives lands the app can save and draw', () => {
    for (const ground of ['any', ...GROUNDS] as const)
      for (const coast of ['any', 'yes', 'no'] as const)
        for (const seed of [1, MAX_SEED]) {
          const g = region(seed, { ground, coast });
          const what = `${ground} ${coast} ${seed}`;
          expect(GeographySchema.safeParse(g).success, what).toBe(true);
          expect(drawRegion(g), what).not.toMatch(/NaN|undefined|<text/);
        }
  });

  it('follows the land’s rules', () => {
    for (const seed of seeds(15)) {
      const coast = region(seed, { coast: 'yes' });
      const sea = coast.areas.filter(a => a.kind === 'sea');
      expect(sea.length).toBe(1);
      expect(sea[0].points.some(off)).toBe(true);
      expect(region(seed, { coast: 'no' }).areas.some(a => a.kind === 'sea')).toBe(false);
      for (const g of [coast, region(seed, { coast: 'no' })]) {
        for (const river of g.lines.filter(l => l.kind === 'river')) {
          const end = river.via[river.via.length - 1];
          expect(off(end) || water(g).some(a => insidePoly(end, a.points)), `${seed} ${river.id}`).toBe(true);
        }
        const ids = new Set(g.places.map(p => p.id));
        expect(g.places.length).toBeGreaterThanOrEqual(3);
        expect(g.places.length).toBeLessThanOrEqual(8);
        expect(g.places.every(p => p.page === null && /^p\d+$/.test(p.id!))).toBe(true);
        for (const road of g.lines.filter(l => l.kind !== 'river')) {
          expect(ids.has(road.from!), `${seed} ${road.id}`).toBe(true);
          expect(road.to === null || ids.has(road.to)).toBe(true);
        }
        expect(g.lines.some(l => l.kind !== 'river')).toBe(true);
        expect(inWater(g, g.places)).toEqual([]);
        expect(g.places.every(p => p.x >= 5 && p.x <= 95 && p.y >= 5 && p.y <= 95)).toBe(true);
        expect([...g.areas, ...g.lines, ...g.places].every(item => item.page === null && !item.guess && item.reason === '')).toBe(true);
      }
      expect(region(seed, { ground: 'temperate' }).areas.some(a => a.kind === 'snow' || a.kind === 'desert')).toBe(false);
      expect(region(seed, { ground: 'cold' }).areas.some(a => a.kind === 'desert')).toBe(false);
      expect(region(seed, { ground: 'dry' }).areas.some(a => a.kind === 'snow')).toBe(false);
    }
    expect(seeds(15).some(s => region(s, { ground: 'cold' }).areas.some(a => a.kind === 'snow'))).toBe(true);
    expect(seeds(15).some(s => region(s, { ground: 'dry' }).areas.some(a => a.kind === 'desert'))).toBe(true);
  });
});
