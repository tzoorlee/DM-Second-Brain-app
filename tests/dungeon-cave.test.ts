import { describe, expect, it } from 'vitest';
import { buildDungeon, BuiltLevel, STUB, stubSteps } from '../src/app/utils/dungeon/build';
import { inside, toLine } from '../src/app/utils/dungeon/cave';
import { defaultDungeon, DungeonPlanSchema, dungeonWarnings, seenByPlayers } from '../src/app/utils/dungeon/check';
import { drawDungeon } from '../src/app/utils/dungeon/draw';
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

  it('keeps the ways down out of the water', () => {
    for (const size of ['small', 'medium', 'large'] as const)
      for (let seed = 1; seed <= 60; seed++) {
        const start = defaultDungeon('natural', seed);
        const [first] = start.levels;
        const lake = { ...roomsOf(start)[2], size };
        const below = { ...roomsOf(start)[1], id: 'r9', name: 'Below' };
        const plan: DungeonPlan = {
          ...start,
          levels: [{ ...first, sections: [{ ...first.sections[0], rooms: first.sections[0].rooms.map(r => (r.id === lake.id ? lake : r)) }] }, { id: 'l2', secret: false, sections: [{ id: 's9', name: '', rooms: [below] }] }],
          ways: [...start.ways, { id: 'w9', from: lake.id, to: 'r9', kind: 'stairs', secret: false }],
        };
        const [level] = buildDungeon(plan);
        const { water, line } = level.rooms.find(r => r.id === lake.id)!.cave!;
        const [end] = level.ways.find(w => w.id === 'w9')!.ends;
        expect(water).not.toBeNull();
        expect(inside(end.at, water!), `${size} ${seed}`).toBe(false);
        expect(toLine(end.at, water!), `${size} ${seed}`).toBeGreaterThan(24);
        expect(water!.every(p => inside(p, line)), `${size} ${seed}`).toBe(true);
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

const balanced = (svg: string) => {
  const stack: string[] = [];
  for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name);
    else if (stack.pop() !== name) return false;
  }
  return stack.length === 0;
};
// What players saw after walking into the first half of the rooms they may reach
const halfway = (plan: DungeonPlan, found: string[] = []) => {
  const open = roomsOf(plan).filter(r => !r.secret).map(r => r.id);
  return seenByPlayers(plan, { version: 1, explored: open.slice(0, Math.ceil(open.length / 2)), known: [], found });
};

describe('drawing a cave', () => {
  it('is clean SVG without text or doors, the same each time', () => {
    for (const { plan } of BUILT.filter(b => b.plan.seed <= 3)) {
      const svg = drawDungeon(plan);
      expect(balanced(svg)).toBe(true);
      expect(svg).not.toMatch(/<text|NaN|undefined|top-door"|top-stairs"|class="room"[^>]*dg-flags/);
      expect(svg.match(/class="room"/g)).toHaveLength(roomsOf(plan).length);
      expect(svg.includes('href="#top-slope"')).toBe(plan.ways.some(w => w.kind === 'stairs'));
      expect(svg.includes('href="#top-secret-door"')).toBe(plan.ways.some(w => w.secret));
      expect(drawDungeon(plan)).toBe(svg);
    }
  });

  it('shows players the rooms seen and the start of the ways out', () => {
    for (const { plan } of BUILT.filter(b => b.plan.seed <= 3)) {
      const seen = halfway(plan);
      const svg = drawDungeon(plan, { seen });
      const drawnHere = new Set(plan.ways.filter(w => w.kind === 'door' || w.kind === 'corridor').map(w => w.id));
      expect(balanced(svg)).toBe(true);
      expect(svg).not.toContain('secret-door');
      expect(svg.match(/class="room"/g) ?? []).toHaveLength(seen.rooms.length);
      expect(svg.match(/class="stub"/g) ?? []).toHaveLength(seen.stubs.filter(s => drawnHere.has(s.way)).length);
    }
  });

  it('cuts a stub where players stop seeing it', () => {
    let stubs = 0;
    for (const { plan, levels } of BUILT) {
      for (const { way, from } of halfway(plan).stubs) {
        const w = levels.flatMap(l => l.ways).find(q => q.id === way && q.tunnel);
        if (!w) continue;
        stubs++;
        const mouth = w.doors.find(d => d.room === from)!.at;
        for (const s of stubSteps(w, from)) expect(Math.hypot(s.at[0] - mouth[0], s.at[1] - mouth[1])).toBeLessThanOrEqual(STUB + 1);
      }
      const svg = drawDungeon(plan, { seen: halfway(plan) });
      for (const [group] of svg.matchAll(/<g class="stub".*?<\/g>/g)) {
        const n = [...group.matchAll(/d="([^"]+)"/g)][0][1].match(/-?[\d.]+/g)!.map(Number);
        const [xs, ys] = [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2)];
        expect(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeLessThan(2 * STUB + 80);
      }
    }
    expect(stubs).toBeGreaterThan(100);
  }, 20_000);

  it('leaves players no trace of a secret not found', () => {
    for (const { plan } of BUILT) {
      const open = withoutSecrets(plan);
      const half = halfway(plan).rooms;
      const play = { version: 1 as const, explored: half, known: [], found: [] };
      expect(drawDungeon(plan, { seen: seenByPlayers(plan, play) }), `${plan.theme} ${plan.size} ${plan.seed}`).toBe(drawDungeon(open, { seen: seenByPlayers(open, play) }));
    }
  }, 30_000);
});
