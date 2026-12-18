import { describe, expect, it } from 'vitest';
import { buildDungeon, BuiltLevel } from '../src/app/utils/dungeon/build';
import { inside } from '../src/app/utils/dungeon/cave';
import { defaultDungeon, DungeonPlanSchema, dungeonWarnings } from '../src/app/utils/dungeon/check';
import { DUNGEON_SIZES, DungeonPlan, LEVELS_BY_SIZE, roomsOf, ROOMS_BY_SIZE, THEMES, THEMES_OF, WAY_KINDS, wayName } from '../src/app/utils/dungeon/plan';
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

// Every cave theme and size, and what is left of it without its secrets
const caves = (seeds: number) =>
  THEMES_OF.cave.flatMap(theme => DUNGEON_SIZES.flatMap(size => Array.from({ length: seeds }, (_, i) => generateDungeon({ what: 'dungeon', style: 'cave', theme, size, levels: 'any' }, i + 1))));
const withoutSecrets = (plan: DungeonPlan): DungeonPlan => ({
  ...plan,
  levels: plan.levels.map(l => ({ ...l, sections: l.sections.map(s => ({ ...s, rooms: s.rooms.filter(r => !r.secret) })).filter(s => s.rooms.length) })),
  ways: plan.ways.filter(w => !w.secret),
});

// Built once for every test: half a second a dozen
const BUILT = caves(12).map(plan => ({ plan, levels: buildDungeon(plan) }));
// NaN and infinite numbers become null
const broken = (level: BuiltLevel) => JSON.stringify(level).replaceAll('"water":null', '').includes('null');

describe('building a cave', () => {
  it('keeps chambers apart and tunnels out of them, with everything inside', () => {
    for (const { plan, levels } of BUILT) {
      for (const level of levels) {
        const say = `${plan.theme} ${plan.size} ${plan.seed} ${level.id}`;
        expect(broken(level), say).toBe(false);
        const bad = new Set(level.cramped);
        const lines = level.rooms.map(r => ({ id: r.id, line: r.cave!.line }));
        for (const a of lines) for (const b of lines) if (a !== b && !bad.has(a.id) && !bad.has(b.id)) expect(a.line.some(p => inside(p, b.line)), `${say}: ${a.id} in ${b.id}`).toBe(false);
        for (const w of level.ways) {
          if (!w.tunnel || bad.has(w.id)) continue;
          const joined = w.doors.map(d => d.room);
          for (const { id, line } of lines) if (!joined.includes(id)) expect(w.tunnel.steps.some(s => inside(s.at, line)), `${say}: ${w.id} through ${id}`).toBe(false);
          // The ends are in the chambers, the rest is not
          const [a, b] = joined.map(id => lines.find(l => l.id === id)!.line);
          expect(inside(w.tunnel.steps[0].at, a) && inside(w.tunnel.steps.at(-1)!.at, b), `${say}: ${w.id} ends`).toBe(true);
          expect(w.path.slice(1, -1).some(p => inside(p, a) || inside(p, b)), `${say}: ${w.id} comes back in`).toBe(false);
        }
        for (const r of level.rooms) {
          for (const t of r.things) expect(inside(t.at, r.cave!.line), `${say}: ${t.kind} of ${r.id}`).toBe(true);
          for (const e of level.ways.flatMap(w => w.ends).filter(e => e.room === r.id)) expect(inside(e.at, r.cave!.line)).toBe(true);
          if (r.kind === 'lake') expect(r.cave!.water).not.toBeNull();
        }
      }
    }
  });

  it('gives the same cave each time, and another for another seed', () => {
    const [plan] = caves(1);
    expect(buildDungeon(plan)).toEqual(buildDungeon(plan));
    expect(buildDungeon({ ...plan, seed: 99 })).not.toEqual(buildDungeon(plan));
  });

  it('is shaped by nothing secret', () => {
    let secrets = 0;
    for (const { plan, levels: all } of BUILT) {
      const open = withoutSecrets(plan);
      const hidden = new Set([...roomsOf(plan), ...plan.ways].filter(x => x.secret).map(x => x.id));
      secrets += hidden.size;
      const trimmed = buildDungeon(open);
      expect(all.map(l => ({ rooms: l.rooms.filter(r => !hidden.has(r.id)), ways: l.ways.filter(w => !hidden.has(w.id)) }))).toEqual(trimmed.map(l => ({ rooms: l.rooms, ways: l.ways })));
    }
    expect(secrets).toBeGreaterThan(50);
  }, 20_000);

  it('copes with too many rooms for a level', () => {
    const base = defaultDungeon('natural', 3);
    const rooms = Array.from({ length: 30 }, (_, i) => ({ ...roomsOf(base)[1], id: `r${i + 1}`, x: (i % 6) * 18 + 5, y: Math.floor(i / 6) * 22 + 5, size: 'large' as const, entrance: i === 0 }));
    const [level] = buildDungeon({ ...base, levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms }] }], ways: rooms.slice(1).map((r, i) => ({ id: `w${i + 1}`, from: `r${i + 1}`, to: r.id, kind: 'corridor' as const, secret: false })) });
    expect(level.rooms).toHaveLength(30);
    expect(level.cramped.length).toBeGreaterThan(0);
    expect(broken(level)).toBe(false);
  });
});
