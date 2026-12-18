import { describe, expect, it } from 'vitest';
import { defaultDungeon, DungeonPlanSchema, dungeonWarnings } from '../src/app/utils/dungeon/check';
import { DUNGEON_SIZES, LEVELS_BY_SIZE, roomsOf, ROOMS_BY_SIZE, THEMES, THEMES_OF, WAY_KINDS, wayName } from '../src/app/utils/dungeon/plan';
import { generateDungeon } from '../src/app/utils/generate/dungeon';

describe('the plan of a cave', () => {
  it('has themes of its own', () => {
    expect(THEMES_OF.built).toEqual(['crypt', 'ruin', 'temple', 'lair', 'sewer']);
    expect(THEMES_OF.cave).toEqual(['natural', 'mine', 'lair', 'settled']);
    expect(new Set(THEMES).size).toBe(THEMES.length);
    expect(THEMES).toHaveLength(8);
    const plan = defaultDungeon('natural', 1);
    expect(plan.style).toBe('cave');
    expect(defaultDungeon('lair', 1).style).toBe('built');
    expect(defaultDungeon('lair', 1, 'cave').style).toBe('cave');
    expect(DungeonPlanSchema.safeParse({ ...plan, style: 'built' }).success).toBe(false);
    expect(DungeonPlanSchema.safeParse({ ...plan, theme: 'crypt' }).success).toBe(false);
    expect(DungeonPlanSchema.safeParse({ ...plan, theme: 'lair' }).success).toBe(true);
  });

  it('calls the ways by its own names', () => {
    expect(WAY_KINDS.map(k => wayName('cave', k))).toEqual(['Narrows', 'Tunnel', 'Slope', 'Shaft', 'Ladder']);
    expect(WAY_KINDS.map(k => wayName('built', k))).toEqual(['Door', 'Corridor', 'Stairs', 'Shaft', 'Ladder']);
  });

  it('starts by hand or is generated valid, every room reached', () => {
    const kinds = new Set<string>();
    for (const theme of THEMES_OF.cave) {
      const start = defaultDungeon(theme, 3, 'cave');
      expect(DungeonPlanSchema.safeParse(start).success, theme).toBe(true);
      expect(dungeonWarnings(start)).toEqual([]);
      for (const size of DUNGEON_SIZES)
        for (const seed of [1, 2, 3, 4, 5]) {
          const plan = generateDungeon({ what: 'dungeon', style: 'cave', theme, size, levels: 'any' }, seed);
          expect(DungeonPlanSchema.safeParse(plan).error?.issues, `${theme} ${size} ${seed}`).toBeUndefined();
          expect(plan).toMatchObject({ style: 'cave', theme });
          expect(dungeonWarnings(plan)).toEqual([]);
          const n = roomsOf(plan).length;
          expect(n).toBeGreaterThanOrEqual(ROOMS_BY_SIZE[size][0]);
          expect(n).toBeLessThanOrEqual(ROOMS_BY_SIZE[size][1]);
          expect(plan.levels.length).toBeLessThanOrEqual(LEVELS_BY_SIZE[size][1]);
          for (const r of roomsOf(plan)) kinds.add(r.kind);
        }
    }
    for (const kind of ['cavern', 'lake', 'fungus', 'nest', 'dig', 'camp']) expect(kinds).toContain(kind);
    expect(THEMES_OF.cave).toContain(generateDungeon({ what: 'dungeon', style: 'cave', theme: 'any', size: 'small', levels: 'any' }, 9).theme);
  });
});
