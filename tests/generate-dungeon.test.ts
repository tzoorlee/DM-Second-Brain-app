import { describe, expect, it } from 'vitest';
import { DungeonPlanSchema, dungeonWarnings } from '../src/app/utils/dungeon/check';
import { DUNGEON_SIZES, LEVELS_BY_SIZE, roomsOf, ROOMS_BY_SIZE, THEMES_OF } from '../src/app/utils/dungeon/plan';
import { generateDungeon } from '../src/app/utils/generate/dungeon';

describe('generated dungeons', () => {
  it('builds valid dungeons of every theme and size, every room reached', () => {
    for (const theme of THEMES_OF.built) {
      for (const size of DUNGEON_SIZES) {
        for (const seed of [1, 2, 3, 4, 5]) {
          const plan = generateDungeon({ what: 'dungeon', style: 'built', theme, size, levels: 'any' }, seed);
          const parsed = DungeonPlanSchema.safeParse(plan);
          expect(parsed.success, `${theme} ${size} ${seed}: ${parsed.error?.issues.map(i => i.message).join(', ')}`).toBe(true);
          const n = roomsOf(plan).length;
          expect(n).toBeGreaterThanOrEqual(ROOMS_BY_SIZE[size][0]);
          expect(n).toBeLessThanOrEqual(ROOMS_BY_SIZE[size][1]);
          expect(plan.levels.length).toBeGreaterThanOrEqual(LEVELS_BY_SIZE[size][0]);
          expect(plan.levels.length).toBeLessThanOrEqual(LEVELS_BY_SIZE[size][1]);
          expect(dungeonWarnings(plan)).toEqual([]);
          expect(plan.theme).toBe(theme);
          expect(roomsOf(plan).every(r => r.name === '' && r.page === null && r.guess)).toBe(true);
        }
      }
    }
  });

  it('gives the same choices and seed the same dungeon', () => {
    const c = { what: 'dungeon', style: 'built', theme: 'any', size: 'large', levels: 'any' } as const;
    expect(generateDungeon(c, 42)).toEqual(generateDungeon(c, 42));
    expect(generateDungeon(c, 42)).not.toEqual(generateDungeon(c, 43));
    expect(THEMES_OF.built).toContain(generateDungeon(c, 42).theme);
  });

  it('keeps the levels asked for within the size', () => {
    expect(generateDungeon({ what: 'dungeon', style: 'built', theme: 'ruin', size: 'large', levels: 4 }, 3).levels).toHaveLength(4);
    expect(generateDungeon({ what: 'dungeon', style: 'built', theme: 'ruin', size: 'medium', levels: 2 }, 3).levels).toHaveLength(2);
    expect(generateDungeon({ what: 'dungeon', style: 'built', theme: 'ruin', size: 'small', levels: 3 }, 3).levels).toHaveLength(1);
  });

  it('hides a secret room now and then, behind a secret way', () => {
    const plans = [1, 2, 3, 4, 5, 6].map(seed => generateDungeon({ what: 'dungeon', style: 'built', theme: 'crypt', size: 'large', levels: 'any' }, seed));
    const secret = plans.flatMap(p => roomsOf(p).filter(r => r.secret).map(r => ({ p, r })));
    expect(secret.length).toBeGreaterThan(0);
    for (const { p, r } of secret) expect(p.ways.filter(w => w.from === r.id || w.to === r.id).every(w => w.secret)).toBe(true);
  });
});
