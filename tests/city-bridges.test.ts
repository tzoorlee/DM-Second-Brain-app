import { describe, expect, it } from 'vitest';
import { buildCity, City, dist, inside, middle, riverWidthFor } from '../src/app/utils/city/build';
import { spaced, toLine } from '../src/app/utils/city/geometry';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import { sideOf } from '../src/app/utils/city/ways';
import { generateCity } from '../src/app/utils/generate/city';
import { generateCastle } from '../src/app/utils/generate/castle';

type Point = [number, number];
const SIZES = ['village', 'town', 'small', 'medium', 'large'] as const;
const towns: { name: string; plan: CityPlan; city: City; width: number }[] = [];
for (const size of SIZES)
  for (let seed = 1; seed <= 40; seed++) {
    const plan = generateCity({ what: 'city', size, water: 'river', walls: seed % 2 ? 'yes' : 'no' }, seed);
    towns.push({ name: `${size} ${seed}`, plan, city: buildCity(plan), width: riverWidthFor(plan) });
  }
const ways = (c: City) => [...c.streets, ...c.roads];
const mid = (b: City['bridges'][number]) => middle(b.deck);
const seen = ([x, y]: Point) => x > 0 && y > 0 && x < 1500 && y < 1000;
const turn = (a: Point, b: Point, c: Point) => {
  const d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
};

describe('bridges of a river town', () => {
  it('cross at a right angle, from bank to bank', () => {
    for (const { name, city, width } of towns)
      for (const { way: [a, e1, e2, z] } of city.bridges) {
        for (const p of [a, e1, e2, z]) expect(toLine(p, city.river!), name).toBeGreaterThan(width / 2 + 4);
        expect(sideOf(e1, city.river!), name).not.toBe(sideOf(e2, city.river!));
        const c = middle([e1, e2]);
        const k = city.river!.reduce((m, p, i) => (dist(p, c) < dist(city.river![m], c) ? i : m), 0);
        const [p, q] = [city.river![Math.max(0, k - 1)], city.river![k + 1]];
        const cos = ((q[0] - p[0]) * (e2[0] - e1[0]) + (q[1] - p[1]) * (e2[1] - e1[1])) / (dist(p, q) * dist(e1, e2));
        expect(Math.abs(cos), name).toBeLessThan(0.2);
      }
  });

  it('take every way over the water, straight, and no way is in it elsewhere', () => {
    for (const { name, city, width } of towns) {
      for (const way of ways(city))
        for (const p of spaced(way, 4)) {
          if (!seen(p) || toLine(p, city.river!) >= width / 2 + 5) continue;
          expect(city.bridges.some(b => toLine(p, b.way) < 1), `${name} ${p}`).toBe(true);
        }
      // Each bridge is on a way
      for (const b of city.bridges) expect(ways(city).some(w => toLine(mid(b), w) < 1), name).toBe(true);
    }
  });

  it('are entered with no elbow', () => {
    for (const { name, city } of towns)
      for (const way of ways(city))
        way.slice(2).forEach((c, i) => {
          if (dist(way[i], way[i + 1]) < 0.5 || dist(way[i + 1], c) < 0.5) return;
          if (city.bridges.some(b => toLine(way[i + 1], b.way) < 40)) expect(turn(way[i], way[i + 1], c), `${name} ${way[i + 1]}`).toBeLessThan(0.75);
        });
  });

  it('are never close together', () => {
    for (const { name, city } of towns) city.bridges.forEach((a, i) => city.bridges.slice(i + 1).forEach(b => expect(dist(mid(a), mid(b)), name).toBeGreaterThan(120)));
  });

  it('have nothing standing on them or at their feet', () => {
    for (const { name, city } of towns)
      for (const { way } of city.bridges) {
        for (const h of city.houses) for (const p of h.poly) expect(toLine(p, way), name).toBeGreaterThan(7);
        for (const y of city.yards) for (const p of y) expect(toLine(p, way), name).toBeGreaterThan(7);
        for (const t of [...city.trees, ...city.copses]) expect(toLine(t, way), name).toBeGreaterThan(7);
        for (const l of city.landmarks) expect(toLine(l.at, way), name).toBeGreaterThan(l.size * 0.6 + 6);
        for (const f of city.fountains) expect(toLine(f, way), name).toBeGreaterThan(12);
      }
  });

  it('are clear of the gates and the wall', () => {
    for (const { name, city, width } of towns) {
      if (!city.wall) continue;
      for (const g of city.gates) expect(toLine(g.at, city.river!), name).toBeGreaterThan(width / 2 + 25);
      for (const { way } of city.bridges) for (const p of spaced(way, 8)) expect(toLine(p, [...city.wall, city.wall[0]]), name).toBeGreaterThan(15);
    }
  });

  it('are the same for players when a place by one is hidden', () => {
    const plan: CityPlan = { ...defaultCity(3), water: { kind: 'river', angle: 20, harbour: false } };
    const plain = buildCity(plan);
    for (const b of plain.bridges) {
      const [x, y] = mid(b);
      const full = buildCity({ ...plan, places: [{ page: 'lair', x: x / 15, y: y / 10, landmark: 'temple', guess: false, reason: '' }] });
      expect(full.bridges).toEqual(plain.bridges);
      expect(full.streets).toEqual(plain.streets);
      expect(full.copses).toEqual(plain.copses);
    }
  });

  it('lead out of a castle in line with its gatehouse and its road', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const city = buildCity(generateCastle({ what: 'castle', moat: 'yes' }, seed));
      city.castle!.gatehouses.forEach((g, i) => {
        const out: Point = [Math.cos(g.angle), Math.sin(g.angle)];
        const ring = city.castle!.wall;
        const k = ring.findIndex((a, j) => toLine(g.at, [a, ring[(j + 1) % ring.length]]) < 1);
        const [a, b] = [ring[k], ring[(k + 1) % ring.length]];
        expect(Math.abs((out[0] * (b[0] - a[0]) + out[1] * (b[1] - a[1])) / dist(a, b)), `${seed}`).toBeLessThan(0.01);
        for (const p of spaced(city.roads[i], 5)) if (dist(p, g.at) < 80) expect(toLine(p, [g.at, [g.at[0] + out[0] * 100, g.at[1] + out[1] * 100]]), `${seed}`).toBeLessThan(2);
        expect(inside(mid(city.bridges[i]), ring)).toBe(false);
      });
    }
  });
});
