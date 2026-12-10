import { describe, expect, it } from 'vitest';
import { generateBuilding } from '../src/app/utils/generate/building';
import { generate } from '../src/app/utils/generate/choice';
import { buildInterior } from '../src/app/utils/interior/build';
import { InteriorPlanSchema, roomName } from '../src/app/utils/interior/check';
import { drawInterior } from '../src/app/utils/interior/draw';
import { BUILDING_SIZES, BUILDINGS, Building, BuildingSize, InteriorPlan } from '../src/app/utils/interior/plan';
import { MAX_SEED } from '../src/app/utils/watabou';

const make = (kind: Building, seed: number, size: BuildingSize = 'medium') => generateBuilding({ what: 'building', kind, craft: kind === 'workshop' ? 'smith' : null, size }, seed);
const kinds = (p: InteriorPlan) => JSON.stringify(p.floors.map(f => [f.level, f.rooms.map(r => r.kind).sort()]));
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('generated buildings', () => {
  it('gives the same building for the same choices and seed', () => {
    expect(make('tavern', 42)).toEqual(make('tavern', 42));
    expect(generate({ what: 'building', kind: 'tavern', craft: null, size: 'medium' }, 42)).toEqual({ map: 'building', plan: make('tavern', 42) });
  });

  it('varies with the seed', () => {
    for (const kind of BUILDINGS) expect(new Set(seeds(50).map(s => kinds(make(kind, s)))).size, kind).toBeGreaterThanOrEqual(kind === 'tower' ? 3 : 5);
  });

  it('gives plans the app can save, build and draw, never cramped', () => {
    for (const kind of BUILDINGS)
      for (const size of BUILDING_SIZES)
        for (const seed of [...seeds(20), MAX_SEED]) {
          const plan = make(kind, seed, size);
          expect(InteriorPlanSchema.safeParse(plan).success, `${kind} ${size} ${seed}`).toBe(true);
          expect(buildInterior(plan).flatMap(f => f.cramped), `${kind} ${size} ${seed}`).toEqual([]);
          expect(drawInterior(plan)).not.toMatch(/NaN|undefined|<text/);
        }
  });

  it('follows the rules of each kind', () => {
    for (const seed of seeds(30)) {
      const ground = (p: InteriorPlan) => p.floors.find(f => f.level === 'ground')!.rooms.map(r => r.kind);
      const smithy = generateBuilding({ what: 'building', kind: 'workshop', craft: 'baker', size: 'medium' }, seed);
      expect(smithy.craft).toBe('baker');
      expect(ground(smithy)).toContain('workshop');
      expect(make('tavern', seed).floors.flatMap(f => f.rooms.map(r => r.kind))).toEqual(expect.arrayContaining(['common-room', 'kitchen']));
      expect(make('keep', seed).floors.some(f => f.level === 'cellar')).toBe(true);
      expect(make('tower', seed).floors.every(f => f.rooms.length === 1)).toBe(true);
      expect(make('temple', seed).craft).toBeNull();
      expect(ground(make('temple', seed))).toContain('nave');
      for (const kind of BUILDINGS)
        for (const r of make(kind, seed).floors.flatMap(f => f.rooms)) {
          expect(r).toMatchObject({ known: false, secret: false, guess: false, page: null, reason: '', name: roomName(r.kind) });
          expect(r.kind).not.toBe('stairs');
        }
      expect(make('house', seed).floors.every(f => !f.secret)).toBe(true);
    }
  });
});
