import { describe, expect, it } from 'vitest';
import { cityWarnings, drawCity } from '../src/app/utils/city/draw';
import { CityPlanSchema } from '../src/app/utils/city/check';
import { MAX_CITY, WATER } from '../src/app/utils/city/plan';
import { generate } from '../src/app/utils/generate/choice';
import { generateCity } from '../src/app/utils/generate/city';
import { MAX_SEED } from '../src/app/utils/watabou';

type CityChoice = Parameters<typeof generateCity>[0];
const SIZES = ['village', 'town', 'small', 'medium', 'large'] as const;
const city = (seed: number, change: Partial<CityChoice> = {}) => generateCity({ what: 'city', size: 'medium', water: 'any', walls: 'any', ...change }, seed);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, (a.y - b.y) / 1.5);

describe('generated cities', () => {
  it('gives the same city for the same choices and seed, and others for others', () => {
    expect(city(42)).toEqual(city(42));
    expect(generate({ what: 'city', size: 'medium', water: 'any', walls: 'any' }, 42)).toEqual({ map: 'city', plan: city(42) });
    expect(new Set(seeds(50).map(s => JSON.stringify(city(s).districts.map(d => d.kind)))).size).toBeGreaterThanOrEqual(10);
    expect(new Set(seeds(50).map(s => city(s).water.kind)).size).toBe(3);
  });

  it('gives plans the app can save and draw, with nothing in the water or out of place', () => {
    for (const size of SIZES)
      // 'any' is one of these, by the seed
      for (const water of WATER)
        for (const walls of ['any', 'yes', 'no'] as const)
          for (const seed of [1, MAX_SEED]) {
            const plan = city(seed, { size, water, walls });
            const what = `${size} ${water} ${walls} ${seed}`;
            expect(CityPlanSchema.safeParse(plan).success, what).toBe(true);
            expect(cityWarnings(plan), what).toEqual([]);
            expect(drawCity(plan), what).not.toMatch(/NaN|undefined|<text/);
            expect(plan.moat, what).toBeUndefined();
          }
  }, 60_000);

  it('follows what the DM chose, and the rules of each size', () => {
    for (const seed of seeds(10)) {
      const coast = city(seed, { water: 'coast' });
      expect(coast.water.kind).toBe('coast');
      expect(coast.districts.some(d => d.kind === 'harbour' || d.kind === 'warehouses')).toBe(true);
      const village = city(seed, { size: 'village', water: 'coast', walls: 'yes' });
      expect(village.walls).toBe(false);
      expect(village.districts.length).toBeLessThanOrEqual(3);
      expect(village.surroundings.some(l => l.kind === 'docks')).toBe(true);
      expect(city(seed, { walls: 'no' }).walls).toBe(false);
      const walled = city(seed, { walls: 'yes', water: 'river' });
      expect(walled.walls).toBe(true);
      expect(walled.water.kind).toBe('river');
      expect(walled.gates.length).toBeGreaterThanOrEqual(1);
      expect(walled.gates.length).toBeLessThanOrEqual(MAX_CITY.gates);
      const town = city(seed, { size: 'town' });
      expect(town.districts.length).toBeGreaterThanOrEqual(2);
      expect(town.districts.length).toBeLessThanOrEqual(4);
      for (const size of SIZES) {
        const plan = city(seed, { size });
        expect(plan.size).toBe(size);
        if (size !== 'village' && size !== 'town') expect(plan.districts.length).toBeGreaterThanOrEqual(4);
        for (const [i, d] of plan.districts.entries()) for (const e of plan.districts.slice(i + 1)) expect(apart(d, e), `${size} ${seed}`).toBeGreaterThanOrEqual(10);
        for (const named of [...plan.districts, ...plan.gates]) expect(named).toMatchObject({ name: '', known: false, guess: false, reason: '' });
        expect(plan.places.every(p => p.page === null && /^a\d+$/.test(p.id!) && !p.guess)).toBe(true);
        expect(plan.surroundings.every(l => l.page === null)).toBe(true);
        expect(plan.gates.every(g => g.road === null)).toBe(true);
      }
    }
  });

  it('puts in the places a city of its size has', () => {
    const marks = (size: CityChoice['size']) => seeds(10).flatMap(s => city(s, { size }).places.map(p => p.landmark));
    expect(marks('medium')).toEqual(expect.arrayContaining(['temple', 'inn']));
    expect(marks('large')).toContain('palace');
    expect(seeds(10).every(s => city(s, { size: 'medium' }).places.some(p => p.landmark === 'temple'))).toBe(true);
  });
});
