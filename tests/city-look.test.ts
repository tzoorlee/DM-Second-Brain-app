import { describe, expect, it } from 'vitest';
import { area, buildCity, City, dist, inside, middle, riverWidthFor, STREET } from '../src/app/utils/city/build';
import { spaced, toLine } from '../src/app/utils/city/geometry';
import type { CityPlan } from '../src/app/utils/city/plan';
import { drawCity } from '../src/app/utils/city/draw';
import { generateCity } from '../src/app/utils/generate/city';

type Point = [number, number];
const SIZES = ['village', 'town', 'small', 'medium', 'large'] as const;
const note = { guess: false, reason: '' };
const towns: { name: string; plan: CityPlan; city: City }[] = [];
for (const size of SIZES)
  for (const water of ['none', 'river', 'coast'] as const)
    for (let seed = 1; seed <= 12; seed++) {
      const plan = generateCity({ what: 'city', size, water, walls: seed % 2 ? 'yes' : 'no' }, seed);
      towns.push({ name: `${size} ${water} ${seed}`, plan, city: buildCity(plan) });
    }
const ringOf = (c: City): Point[] => [...c.wall!, c.wall![0]];

describe('the look of a town', () => {
  it('builds no house in the water, on a street or under the wall', () => {
    for (const { name, plan, city } of towns)
      for (const h of city.houses) {
        // Only what is near enough to touch it: no house is 60 long
        const at = middle(h.poly);
        expect(Math.max(...h.poly.map(p => dist(p, at))), name).toBeLessThan(60);
        const near = city.streets.filter(s => toLine(at, s) < 70);
        const river = city.river && toLine(at, city.river) < riverWidthFor(plan) / 2 + 70 ? city.river : null;
        for (const p of h.poly) {
          if (river) expect(toLine(p, river), name).toBeGreaterThan(riverWidthFor(plan) / 2);
          if (city.sea) expect(inside(p, city.sea), name).toBe(false);
          for (const s of near) expect(toLine(p, s), name).toBeGreaterThan(STREET - 0.5);
          if (city.wall) expect(toLine(p, ringOf(city)), name).toBeGreaterThan(3);
        }
      }
  }, 30_000);

  it('takes no street through the wall but at a gate', () => {
    for (const { name, city } of towns) {
      if (!city.wall) continue;
      for (const s of city.streets) for (const p of spaced(s, 4)) if (!city.gates.some(g => dist(g.at, p) < 30)) expect(inside(p, city.wall) && toLine(p, ringOf(city)) > 6, `${name} ${p}`).toBe(true);
    }
  });

  it('plants no tree on a street, a road or a bridge', () => {
    for (const { name, city } of towns)
      for (const t of [...city.copses, ...city.trees]) {
        for (const w of [...city.streets, ...city.roads]) expect(toLine(t, w), `${name} ${t}`).toBeGreaterThan(6);
        for (const b of city.bridges) expect(toLine(t, b.way), name).toBeGreaterThan(9);
      }
  });

  it('builds no slivers', () => {
    for (const { name, city } of towns)
      for (const { poly } of city.houses) {
        const around = poly.reduce((n, p, i) => n + dist(p, poly[(i + 1) % poly.length]), 0);
        expect(Math.abs(area(poly)), name).toBeGreaterThan(20);
        // A square is 0.79
        expect((4 * Math.PI * Math.abs(area(poly))) / around ** 2, name).toBeGreaterThan(0.2);
      }
  });

  it('leaves the wall open where the river passes', () => {
    for (const { name, plan, city } of towns) {
      if (!city.wall || !city.river) continue;
      for (const { line, closed } of city.wallRuns)
        for (const p of spaced(closed ? [...line, line[0]] : line, 4)) expect(toLine(p, city.river), name).toBeGreaterThan(riverWidthFor(plan) / 2 - 2);
    }
  });

  it('changes only the houses of its own cell for a new place', () => {
    const { plan, city } = towns.find(t => t.name === 'medium none 1')!;
    const full = buildCity({ ...plan, places: [...plan.places, { page: 'new', x: 55, y: 55, landmark: 'inn', ...note }] });
    const own = full.landmarks.find(l => l.key === 'new')!.cell;
    const others = (c: City) => c.houses.filter(h => h.cell !== own);
    expect(others(full)).toEqual(others(city));
    expect([full.streets, full.roads, full.copses, full.fields]).toEqual([city.streets, city.roads, city.copses, city.fields]);
  });

  it('finds each of many places in one spot a building of its own', () => {
    for (const size of SIZES) {
      const { plan } = towns.find(t => t.name === `${size} none 2`)!;
      const full = buildCity({ ...plan, places: Array.from({ length: 8 }, (_, i) => ({ page: `p${i}`, x: 51, y: 52, landmark: 'house' as const, ...note })) });
      full.landmarks.forEach((a, i) => full.landmarks.slice(i + 1).forEach(b => expect(dist(a.at, b.at), size).toBeGreaterThan(6)));
    }
  });

  it('makes a temple large enough to see', () => {
    for (const { name, city } of towns) for (const l of city.landmarks) if (l.kind === 'temple') expect(l.size, `${name} ${middle(l.poly)}`).toBeGreaterThan(8);
  });

  it('draws the same picture for the same plan, with no text', () => {
    for (const { name, plan } of towns.filter((_, i) => i % 7 === 0)) {
      const svg = drawCity(plan);
      expect(svg, name).toBe(drawCity(plan));
      expect(svg, name).not.toMatch(/<text|NaN|undefined/);
    }
  });
});
