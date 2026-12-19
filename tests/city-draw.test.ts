import { describe, expect, it } from 'vitest';
import { buildCity } from '../src/app/utils/city/build';
import { cityForPlayers, defaultCity } from '../src/app/utils/city/check';
import { cityWarnings, drawCity } from '../src/app/utils/city/draw';
import { CityPlan, DISTRICT_KINDS, LANDMARKS, SIZES } from '../src/app/utils/city/plan';

const note = { guess: false, reason: 'secret-reason' };
const base = defaultCity(7);
const plan = (change: Partial<CityPlan> = {}): CityPlan => ({ ...base, ...change });
const withPlace = (page: string, x: number, y: number, landmark: CityPlan['places'][number]['landmark'] = 'palace') =>
  plan({ places: [...base.places, { page, x, y, landmark, ...note }] });
const time = (p: CityPlan) => {
  const start = performance.now();
  drawCity(p);
  return performance.now() - start;
};

describe('city drawing', () => {
  it('depends on the plan and the seed only', () => {
    expect(drawCity(plan())).toBe(drawCity(structuredClone(plan())));
    expect(drawCity(plan({ seed: 8 }))).not.toBe(drawCity(plan()));
  });

  it('draws every kind, landmark, size and water', () => {
    const svgs = new Set<string>();
    for (const kind of DISTRICT_KINDS) svgs.add(drawCity(plan({ districts: base.districts.map((d, i) => (i ? d : { ...d, kind })) })));
    for (const landmark of LANDMARKS) svgs.add(drawCity(withPlace('x', 55, 55, landmark)));
    for (const size of SIZES) svgs.add(drawCity(plan({ size })));
    for (const kind of ['river', 'coast'] as const) svgs.add(drawCity(plan({ water: { kind, angle: 30, harbour: kind === 'coast' } })));
    svgs.add(drawCity(plan({ walls: false })));
    // 'medium' and the default are the same plan, and so are 'none' and no place
    expect(svgs.size).toBe(DISTRICT_KINDS.length + LANDMARKS.length - 1 + SIZES.length - 1 + 3);
  });

  it('never writes a name, a page or a reason', () => {
    const svg = drawCity(plan({ ...withPlace('palazzo-dei-pesatori', 50, 40), gates: base.gates.map(g => ({ ...g, road: 'via-bianca' })) }));
    expect(svg).not.toMatch(/<text|palazzo|Market|Upper|West gate|via-bianca|secret-reason|NaN|undefined/);
  });

  it('a new place changes only the houses of its own cell', () => {
    const before = buildCity(plan());
    const after = buildCity(withPlace('x', 60, 55));
    const cell = after.landmarks[0].cell;
    const outside = (houses: typeof before.houses) => houses.filter(h => h.cell !== cell);
    expect(outside(after.houses)).toEqual(outside(before.houses));
    expect(after.houses.length).toBeLessThan(before.houses.length);
  });

  it('draws for players as if hidden places had never been there', () => {
    const full = withPlace('lair', 60, 55);
    expect(drawCity(cityForPlayers(full, page => page !== 'lair'))).toBe(drawCity(plan()));
  });

  it('builds odd plans quickly, without throwing', () => {
    const twin = { ...base.districts[0], id: 'd9' };
    const odd: CityPlan[] = [
      plan({ districts: [] }),
      plan({ districts: [...base.districts, twin] }),
      plan({ gates: [{ ...base.gates[0], x: 50, y: 50 }] }),
      plan({ squares: [{ ...base.squares[0], x: 2, y: 98 }] }),
      plan({ size: 'large', districts: Array.from({ length: 40 }, (_, i) => ({ ...base.districts[i % 4], id: `d${i + 1}`, x: (i * 37) % 100, y: (i * 61) % 100 })), places: Array.from({ length: 100 }, (_, i) => ({ page: `p${i}`, x: (i * 13) % 100, y: (i * 29) % 100, landmark: 'house' as const, ...note })) }),
      plan({ size: 'large', water: { kind: 'river', angle: 90, harbour: true } }),
      plan({ size: 'large', water: { kind: 'coast', angle: 200, harbour: true }, walls: false }),
    ];
    for (const p of odd) expect(time(p)).toBeLessThan(1000);
  });

  it('draws gates only in a wall', () => {
    expect(drawCity(plan())).toContain('class="city-gate"');
    expect(drawCity(plan({ walls: false }))).not.toContain('city-gate');
  });

  it('keeps the river beside the main square', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const city = buildCity(plan({ seed, water: { kind: 'river', angle: 90, harbour: false } }));
      expect(city.cells.some(c => c.square)).toBe(true);
    }
    expect(cityWarnings(plan({ water: { kind: 'river', angle: 90, harbour: false }, places: [{ page: 'p', x: 50, y: 50, landmark: 'house', ...note }] }))).toEqual([]);
  });

  it('gives each landmark a building of its own, under its pin', () => {
    const p = plan({ places: [{ page: 'a', x: 60, y: 40, landmark: 'temple', ...note }, { page: 'b', x: 60.5, y: 40.5, landmark: 'inn', ...note }] });
    const [a, b] = buildCity(p).landmarks;
    expect(a.cell).not.toBe(b.cell);
    expect(Math.hypot(a.at[0] - 900, a.at[1] - 400)).toBeLessThan(12);
  });

  it('warns of places in the water or outside the walls', () => {
    const p = plan({ water: { kind: 'coast', angle: 0, harbour: false }, places: [{ page: 'wet', x: 99, y: 50, landmark: 'house', ...note }, { page: 'far', x: 50, y: 2, landmark: 'house', ...note }, { page: 'ok', x: 50, y: 50, landmark: 'house', ...note }] });
    expect(cityWarnings(p)).toEqual([{ id: 'wet', problem: 'water' }, { id: 'far', problem: 'outside' }]);
  });
});
