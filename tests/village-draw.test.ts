import { describe, expect, it } from 'vitest';
import { buildCity } from '../src/app/utils/city/build';
import { cityForPlayers, defaultCity } from '../src/app/utils/city/check';
import { cityWarnings, drawCity, riverWidthFor } from '../src/app/utils/city/draw';
import { CityPlan, Surrounding, SURROUNDINGS } from '../src/app/utils/city/plan';

const note = { guess: false, reason: 'secret-reason' };
const VILLAGE: CityPlan = {
  ...defaultCity(11),
  size: 'village',
  walls: false,
  districts: [],
  gates: [
    { id: 'g1', name: 'To the tower', x: 50, y: 30, road: null, known: false, ...note },
    { id: 'g2', name: 'To Carda', x: 66, y: 52, road: null, known: false, ...note },
    { id: 'g3', name: 'To the mirrors', x: 50, y: 70, road: null, known: false, ...note },
  ],
};
const village = (change: Partial<CityPlan> = {}): CityPlan => ({ ...VILLAGE, ...change });
const land = (kind: Surrounding['kind'], x = 50, y = 85, page: string | null = null, id = 'l1'): Surrounding => ({ id, kind, x, y, size: 'large', page, ...note });
const centre = [750, 500] as const;
const far = (p: [number, number][]) => {
  const m = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
  return Math.hypot(m[0] - centre[0], m[1] - centre[1]);
};
const time = (p: CityPlan) => {
  const start = performance.now();
  drawCity(p);
  return performance.now() - start;
};

describe('village drawing', () => {
  it('gathers houses around the open space, with no wall', () => {
    const city = buildCity(village());
    expect(city.wall).toBeNull();
    expect(city.houses.length).toBeGreaterThan(25);
    const near = city.houses.filter(h => far(h.poly) < 250);
    expect(near.length / city.houses.length).toBeGreaterThan(0.6);
    expect(city.houses.every(h => far(h.poly) < 420)).toBe(true);
    // Along the roads, not in blocks
    const toRoad = (h: [number, number][]) => {
      const m = h.reduce((s, q) => [s[0] + q[0] / h.length, s[1] + q[1] / h.length], [0, 0]);
      const seg = (a: number[], b: number[]) => {
        const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
        const t = l ? Math.max(0, Math.min(1, ((m[0] - a[0]) * (b[0] - a[0]) + (m[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
        return Math.hypot(a[0] + (b[0] - a[0]) * t - m[0], a[1] + (b[1] - a[1]) * t - m[1]);
      };
      return Math.min(...city.roads.flatMap(r => r.slice(1).map((q, i) => seg(r[i], q))));
    };
    expect(city.houses.filter(h => toRoad(h.poly) < 45).length / city.houses.length).toBeGreaterThan(0.7);
    expect(drawCity(village())).not.toMatch(/<text|NaN|undefined|secret-reason/);
  });

  it('draws roads in a village with no gates', () => {
    expect(buildCity(village({ gates: [] })).roads.length).toBeGreaterThanOrEqual(3);
  });

  it('draws each kind of surrounding, each differently', () => {
    const svgs = new Set(SURROUNDINGS.map(kind => drawCity(village({ surroundings: [land(kind)] }))));
    svgs.add(drawCity(village()));
    expect(svgs.size).toBe(SURROUNDINGS.length + 1);
    for (const svg of svgs) expect(svg).not.toMatch(/NaN|undefined/);
  });

  it('never moves a house for a surrounding on the village', () => {
    const plain = buildCity(village());
    const covered = buildCity(village({ surroundings: [land('salt-pans', 50, 50), land('wood', 55, 45, null, 'l2')] }));
    expect(covered.houses).toEqual(plain.houses);
    expect(covered.roads).toEqual(plain.roads);
  });

  it('leaves no trace of a hidden surrounding for players', () => {
    const hidden = village({ surroundings: [land('graveyard', 30, 30, 'secret'), land('fields', 70, 80, null, 'l2')] });
    const players = cityForPlayers(hidden, page => page !== 'secret');
    expect(drawCity(players)).toBe(drawCity(village({ surroundings: [land('fields', 70, 80, null, 'l2')] })));
  });

  it('puts a whole bridge across the river, once at each crossing', () => {
    for (const p of [village({ water: { kind: 'river', angle: 90, harbour: false } }), { ...defaultCity(3), water: { kind: 'river' as const, angle: 20, harbour: false } }]) {
      const { bridges } = buildCity(p);
      const w = riverWidthFor(p);
      expect(bridges.length).toBeGreaterThan(0);
      for (const b of bridges) expect(Math.hypot(b.deck[0][0] - b.deck[1][0], b.deck[0][1] - b.deck[1][1])).toBeGreaterThan(w + 10);
      bridges.forEach((a, i) => bridges.slice(i + 1).forEach(b => expect(Math.hypot(a.deck[0][0] - b.deck[0][0], a.deck[0][1] - b.deck[0][1])).toBeGreaterThan(w)));
    }
  });

  it('keeps odd villages quick and whole', () => {
    const all = SURROUNDINGS.flatMap((kind, i) => [land(kind, (i * 9) % 100, (i * 37) % 100, null, `l${i + 1}`)]);
    const odd = [
      village({ surroundings: all }),
      village({ water: { kind: 'coast', angle: 270, harbour: true }, surroundings: [land('docks', 50, 90)] }),
      village({ water: { kind: 'river', angle: 0, harbour: false }, walls: true }),
      village({ gates: [], squares: [{ id: 's1', x: 0, y: 100, ...note }], surroundings: [land('marsh', 0, 0)] }),
      { ...defaultCity(4), surroundings: [land('salt-pans', 80, 80), land('fields', 20, 20, null, 'l2')] },
    ];
    for (const p of odd) {
      expect(time(p)).toBeLessThan(1000);
      expect(drawCity(p)).not.toMatch(/NaN|undefined/);
    }
  });

  it('puts docks on the water by their pin, or warns', () => {
    const seg = (m: number[], a: number[], b: number[]) => {
      const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      const t = l ? Math.max(0, Math.min(1, ((m[0] - a[0]) * (b[0] - a[0]) + (m[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
      return Math.hypot(a[0] + (b[0] - a[0]) * t - m[0], a[1] + (b[1] - a[1]) * t - m[1]);
    };
    for (const angle of [0, 90, 200]) {
      // By the river, a little way off its bank
      const water = { kind: 'river' as const, angle, harbour: false };
      const flow = buildCity(village({ water })).river!;
      const q = flow.reduce((m, v) => (Math.hypot(v[0] - 750, v[1] - 500) < Math.hypot(m[0] - 750, m[1] - 500) ? v : m));
      const [px, py] = [q[0] + (angle === 0 ? 0 : 60), q[1] + (angle === 0 ? 60 : 0)];
      const p = village({ water, surroundings: [land('docks', px / 15, py / 10)] });
      const city = buildCity(p);
      const docks = city.lands[0];
      expect(docks.parts.length).toBeGreaterThan(0);
      const toRiver = (q: number[]) => Math.min(...city.river!.slice(1).map((b, i) => seg(q, city.river![i], b)));
      // Each pier reaches into the river
      for (const pier of docks.parts) expect(Math.min(...pier.poly.map(toRiver))).toBeLessThan(riverWidthFor(p) / 2);
      // Never far from its pin
      const mid = docks.poly.reduce((s, q) => [s[0] + q[0] / docks.poly.length, s[1] + q[1] / docks.poly.length], [0, 0]);
      expect(Math.hypot(mid[0] - px, mid[1] - py)).toBeLessThan(140);
    }
    const dry = village({ surroundings: [land('docks', 60, 60)] });
    expect(buildCity(dry).lands[0].parts).toEqual([]);
    expect(cityWarnings(dry)).toEqual([{ id: 'l1', problem: 'dry' }]);
  });

  it('keeps a walled village inside its wall, no house under it', () => {
    for (const seed of [1, 2, 3]) {
      const city = buildCity(village({ seed, walls: true }));
      const wall = city.wall!;
      const ring = [...wall, wall[0]];
      const mids = city.houses.map(h => h.poly.reduce((s, q) => [s[0] + q[0] / 4, s[1] + q[1] / 4], [0, 0]));
      const seg = (m: number[], a: number[], b: number[]) => {
        const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
        const t = l ? Math.max(0, Math.min(1, ((m[0] - a[0]) * (b[0] - a[0]) + (m[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
        return Math.hypot(a[0] + (b[0] - a[0]) * t - m[0], a[1] + (b[1] - a[1]) * t - m[1]);
      };
      expect(mids.every(m => Math.min(...ring.slice(1).map((b, i) => seg(m, ring[i], b))) > 12)).toBe(true);
      const inWall = mids.filter(m => { let yes = false; for (let i = 0, j = wall.length - 1; i < wall.length; j = i++) { const [a, b] = [wall[i], wall[j]]; if (a[1] > m[1] !== b[1] > m[1] && m[0] < ((b[0] - a[0]) * (m[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes; } return yes; });
      expect(inWall.length / mids.length).toBeGreaterThan(0.6);
    }
  });

  it('changes only the houses next to a new place', () => {
    const before = buildCity(village()).houses.map(h => JSON.stringify(h.poly));
    for (const [x, y] of [[51.5, 40], [48.5, 45], [56, 52], [50, 62]]) {
      const after = buildCity(village({ places: [{ page: 'inn', x, y, landmark: 'inn', ...note }] })).houses;
      const changed = after.filter(h => !before.includes(JSON.stringify(h.poly)));
      for (const h of changed) expect(Math.hypot(h.poly[0][0] - x * 15, h.poly[0][1] - y * 10)).toBeLessThan(90);
    }
  });

  it('joins roads at their crossings: every edge under every road', () => {
    for (const p of [village(), defaultCity(7)]) {
      const svg = drawCity(p);
      const edges = [...svg.matchAll(/stroke="#9b8a69" stroke-width="14.6"/g)].map(m => m.index!);
      const roads = [...svg.matchAll(/stroke="#f0e5c8" stroke-width="12"/g)].map(m => m.index!);
      expect(edges.length).toBeGreaterThan(1);
      expect(Math.max(...edges)).toBeLessThan(Math.min(...roads));
    }
  });
});
