import { describe, expect, it } from 'vitest';
import { buildCity, dist, inside, riverWidthFor } from '../src/app/utils/city/build';
import { CityPlanSchema, cleanCityPlan } from '../src/app/utils/city/check';
import { drawCity } from '../src/app/utils/city/draw';
import { area, spaced, toLine } from '../src/app/utils/city/geometry';
import type { CityPlan } from '../src/app/utils/city/plan';
import { generateBuilding } from '../src/app/utils/generate/building';
import { generateCity } from '../src/app/utils/generate/city';
import { buildInterior, stairsInPassage } from '../src/app/utils/interior/build';
import { interiorForPlayers } from '../src/app/utils/interior/check';
import { floorFrames, roomBoxes, toPicture } from '../src/app/utils/interior/draw';
import { BUILDINGS, InteriorPlan, Room } from '../src/app/utils/interior/plan';

// What a trial campaign found drawn wrong

describe('a mill', () => {
  const mill = (x: number, y: number) => [{ id: 'l1', kind: 'mill' as const, x, y, size: 'large' as const, page: null, guess: false, reason: '' }];

  it('stands on the bank by a river, with its wheel in the water', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const base = generateCity({ what: 'city', size: 'village', water: 'river', walls: 'no' }, seed);
      const river = buildCity(base).river!;
      const p = river.filter(q => q[0] > 200 && q[1] > 150 && q[0] < 1300 && q[1] < 850)[0];
      const plan: CityPlan = { ...base, surroundings: mill(p[0] / 15, p[1] / 10) };
      const [t] = buildCity(plan).lands[0].things;
      expect(t.kind).toBe('water-mill');
      const width = riverWidthFor(plan);
      const wheel: [number, number] = [t.at[0] + Math.cos(t.angle) * t.size * 0.7, t.at[1] + Math.sin(t.angle) * t.size * 0.7];
      expect(toLine(t.at, river)).toBeGreaterThan(width / 2);
      expect(toLine(wheel, river)).toBeLessThan(width / 2);
      // Over the river, not under it
      const svg = drawCity(plan);
      expect(svg.indexOf('href="#top-water-mill"')).toBeGreaterThan(svg.indexOf('stroke-dasharray="26 18 8 22"'));
    }
  });

  it('is a windmill with no river near', () => {
    const base = generateCity({ what: 'city', size: 'village', water: 'none', walls: 'no' }, 3);
    expect(buildCity({ ...base, surroundings: mill(20, 20) }).lands[0].things[0].kind).toBe('mill');
  });
});

describe('a river into the sea', () => {
  const towns = (['village', 'town', 'small', 'medium', 'large'] as const).flatMap(size =>
    Array.from({ length: 16 }, (_, i) => {
      const base = generateCity({ what: 'city', size, water: 'coast', walls: i % 2 ? 'yes' : 'no' }, i + 1);
      const plan: CityPlan = { ...base, water: { ...base.water, river: true } };
      return { name: `${size} ${i + 1}`, base, plan, city: buildCity(plan), width: riverWidthFor(plan) };
    }),
  );

  it('ends at the shore, and changes no other coast', () => {
    for (const { name, base, city } of towns) {
      expect(buildCity(base).river, name).toBeNull();
      const wet = city.river!.filter(p => inside(p, city.sea!));
      expect(wet.length, name).toBeGreaterThan(0);
      expect(wet.length, name).toBeLessThan(4);
      expect(inside(city.river!.at(-1)!, city.sea!), name).toBe(true);
    }
  });

  it('has no house or pier in it, no way but over a bridge, and no bridge in the sea', () => {
    for (const { name, city, width } of towns) {
      for (const h of city.houses) for (const p of h.poly) expect(toLine(p, city.river!) > width / 2 && !inside(p, city.sea!), name).toBe(true);
      for (const pier of city.piers) for (const p of spaced(pier, 6)) expect(toLine(p, city.river!), name).toBeGreaterThan(width / 2);
      for (const b of city.bridges) for (const p of b.way) expect(inside(p, city.sea!), name).toBe(false);
      for (const way of [...city.streets, ...city.roads])
        for (const p of spaced(way, 4)) {
          if (p[0] < 0 || p[1] < 0 || p[0] > 1500 || p[1] > 1000 || toLine(p, city.river!) >= width / 2 + 5) continue;
          expect(city.bridges.some(b => toLine(p, b.way) < 1), `${name} ${p}`).toBe(true);
        }
    }
  });

  it('leaves no road cut off from the houses, with no wall', () => {
    for (const water of ['none', 'river', 'coast'] as const)
      for (const size of ['town', 'small', 'medium', 'large'] as const)
        for (let seed = 1; seed <= 14; seed++) {
          const base = generateCity({ what: 'city', size, water, walls: 'no' }, seed);
          for (const plan of water === 'coast' ? [base, { ...base, water: { ...base.water, river: true as const } }] : [base]) {
            const city = buildCity(plan);
            // One put in the river starts from the bank
            for (const g of city.gates) expect(city.streets.some(s => toLine(g.at, s) < (city.river && toLine(g.at, city.river) < 35 ? 50 : 14)), `${water} ${size} ${seed} ${g.id}`).toBe(true);
          }
        }
  }, 60_000);

  it('is kept only on a coast, and plans without one stay as they were', () => {
    const { plan, base } = towns[0];
    expect(CityPlanSchema.parse(plan).water.river).toBe(true);
    expect('river' in CityPlanSchema.parse(base).water).toBe(false);
    const clean = (water: object) => cleanCityPlan({ ...base, water }, new Set()).plan.water;
    expect(clean({ kind: 'coast', angle: 270, harbour: true, river: true })).toEqual({ kind: 'coast', angle: 270, harbour: true, river: true });
    expect(clean({ kind: 'coast', angle: 270, harbour: true, river: false })).toEqual({ kind: 'coast', angle: 270, harbour: true });
    expect(clean({ kind: 'river', angle: 270, harbour: false, river: true })).toEqual({ kind: 'river', angle: 270, harbour: false });
  });
});

const room = (id: string, kind: Room['kind'], x: number, y: number, size: Room['size'], extra: Partial<Room> = {}): Room => ({ id, kind, name: id, x, y, size, known: true, secret: false, page: null, guess: false, reason: '', ...extra });

describe('stairs', () => {
  it('come up into the corridor, not a bedroom', () => {
    // The Gallo Cieco's rooms upstairs
    const plan: InteriorPlan = {
      version: 1, seed: 963731608, kind: 'tavern', craft: null, size: 'medium',
      floors: [
        { id: 'f1', level: 'ground', secret: false, rooms: [room('r1', 'common-room', 45, 65, 'large'), room('r2', 'kitchen', 30, 20, 'medium')] },
        { id: 'f2', level: 'upper', secret: false, rooms: [room('r3', 'corridor', 50, 50, 'small'), room('r4', 'bedroom', 20, 25, 'medium'), room('r5', 'bedroom', 75, 25, 'medium'), room('r6', 'bedroom', 50, 80, 'medium')] },
      ],
    };
    expect(buildInterior(plan)[1].stairs[0].inRoom).toBe('r4');
    const next = stairsInPassage(plan);
    expect(buildInterior(next)[1].stairs[0].inRoom).toBe('r3');
    expect(next.floors[0]).toEqual(plan.floors[0]);
    expect(next.floors[1].rooms.map(r => r.id)).toEqual(['r3', 'r4', 'r5', 'r6']);
  });

  it('seldom come up into a bedroom of a generated building with a corridor', () => {
    let [bad, all] = [0, 0];
    for (const kind of BUILDINGS)
      for (const size of ['small', 'medium', 'large'] as const)
        for (let seed = 1; seed <= 40; seed++) {
          const plan = generateBuilding({ what: 'building', kind, size } as Parameters<typeof generateBuilding>[0], seed);
          buildInterior(plan).forEach((f, i) => {
            const stairs = f.stairs.find(s => s.kind === 'stairs');
            if (!stairs || !plan.floors[i].rooms.some(r => r.kind === 'corridor')) return;
            all++;
            if (plan.floors[i].rooms.find(r => r.id === stairs.inRoom)!.kind === 'bedroom') bad++;
          });
        }
    expect(all).toBeGreaterThan(50);
    expect(bad / all).toBeLessThan(0.1);
  });
});

describe('a bell tower', () => {
  const temple = (size: InteriorPlan['size'], upper: Room[]): InteriorPlan => ({
    version: 1, seed: 942803058, kind: 'temple', craft: null, size,
    floors: [
      { id: 'f1', level: 'ground', secret: false, rooms: [room('r1', 'nave', 50, 60, 'large'), room('r2', 'storeroom', 82, 20, 'small')] },
      { id: 'f2', level: 'upper', secret: false, rooms: upper },
    ],
  });

  it('is much smaller than the temple, over its stairs, with its label and pin inside', () => {
    for (const size of ['small', 'medium', 'large'] as const)
      for (let seed = 1; seed <= 12; seed++) {
        const plan = { ...temple(size, [room('r3', 'stairs', 15, 85, 'small')]), seed };
        const [ground, upper] = buildInterior(plan);
        expect(area(upper.outline)).toBeLessThan(area(ground.outline) / 4);
        expect(upper.stairs[0].poly).toEqual(ground.stairs[0].poly);
        for (const [x, y] of upper.stairs[0].poly) {
          const xs = upper.outline.map(p => p[0]);
          const ys = upper.outline.map(p => p[1]);
          expect(x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys)).toBe(true);
        }
        const frame = floorFrames(plan)[1];
        const box = roomBoxes(plan).get('r3')!;
        expect(dist([box.x, box.y], [frame.x + frame.w / 2, frame.y + frame.h / 2])).toBeLessThan(0.1);
        const [x, y] = toPicture(plan, 'f2', [15, 85]);
        expect(x > frame.x && x < frame.x + frame.w && y > frame.y && y < frame.y + frame.h).toBe(true);
        // An older picture has it as large as the temple
        expect(floorFrames(plan, 2)[1].w).toBeCloseTo(floorFrames(plan, 2)[0].w);
      }
  });

  it('is only one small room: others have the whole floor, and a secret one changes nothing', () => {
    const full = area(buildInterior(temple('medium', [room('r3', 'library', 50, 50, 'medium')]))[1].outline);
    expect(full).toBe(area(buildInterior(temple('medium', [room('r3', 'library', 50, 50, 'medium')]))[0].outline));
    const secret = temple('medium', [room('r3', 'stairs', 50, 50, 'small'), room('r4', 'storeroom', 80, 80, 'small', { secret: true })]);
    const players = interiorForPlayers(secret, () => true);
    expect(buildInterior(secret)[1].outline).toEqual(buildInterior(players)[1].outline);
    expect(area(buildInterior(players)[1].outline)).toBeLessThan(full / 4);
  });
});
