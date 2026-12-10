import { describe, expect, it } from 'vitest';
import { buildCity, inside } from '../src/app/utils/city/build';
import { CityPlanSchema } from '../src/app/utils/city/check';
import { cityWarnings, drawCity } from '../src/app/utils/city/draw';
import { generateCastle } from '../src/app/utils/generate/castle';
import { generate } from '../src/app/utils/generate/choice';
import { MAX_SEED } from '../src/app/utils/watabou';

type Moat = Parameters<typeof generateCastle>[0]['moat'];
const castle = (seed: number, moat: Moat = 'any') => generateCastle({ what: 'castle', moat }, seed);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const OTHERS = ['hall', 'chapel', 'stable', 'barracks', 'tower', 'warehouse'];

describe('generated castles', () => {
  it('gives the same castle for the same seed, and others for others', () => {
    expect(castle(42)).toEqual(castle(42));
    expect(generate({ what: 'castle', moat: 'any' }, 42)).toEqual({ map: 'city', plan: castle(42) });
    expect(new Set(seeds(30).map(s => JSON.stringify(castle(s).places.map(p => p.landmark).sort()))).size).toBeGreaterThanOrEqual(8);
  });

  it('has a keep and a few buildings, all inside its wall, and a gate', () => {
    for (const seed of [...seeds(15), MAX_SEED]) {
      const plan = castle(seed);
      expect(CityPlanSchema.safeParse(plan).success, `${seed}`).toBe(true);
      expect(plan).toMatchObject({ size: 'castle', walls: true, districts: [] });
      const marks = plan.places.map(p => p.landmark);
      expect(marks.filter(m => m === 'keep')).toHaveLength(1);
      expect(marks.length - 1).toBeGreaterThanOrEqual(2);
      expect(marks.length - 1).toBeLessThanOrEqual(5);
      expect(marks.every(m => m === 'keep' || OTHERS.includes(m))).toBe(true);
      expect(plan.places.every(p => p.page === null && /^a\d+$/.test(p.id!))).toBe(true);
      expect(plan.gates.length).toBeGreaterThanOrEqual(1);
      expect(plan.gates.length).toBeLessThanOrEqual(2);
      expect(cityWarnings(plan), `${seed}`).toEqual([]);
      const wall = buildCity(plan).castle!.wall;
      for (const l of buildCity(plan).landmarks) expect(inside(l.at, wall), `${seed} ${l.kind}`).toBe(true);
      expect(drawCity(plan)).not.toMatch(/NaN|undefined|<text/);
    }
    expect(seeds(30).some(s => castle(s).gates.length === 2)).toBe(true);
  });

  it('has a moat when the DM says, none when not, and sometimes when either', () => {
    expect(castle(3, 'yes').moat).toBe(true);
    expect('moat' in castle(3, 'no')).toBe(false);
    const any = seeds(20).map(s => castle(s).moat === true);
    expect(any).toContain(true);
    expect(any).toContain(false);
  });
});
