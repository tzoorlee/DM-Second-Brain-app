import { describe, expect, it } from 'vitest';
import type { Point } from '../src/app/utils/region/geography';
import { buildDungeon, BuiltLevel, STUB, stubOf } from '../src/app/utils/dungeon/build';
import { defaultDungeon } from '../src/app/utils/dungeon/check';
import { DungeonPlan, DungeonRoom, THEMES_OF, Way } from '../src/app/utils/dungeon/plan';

const room = (id: string, x: number, y: number, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x, y, size: 'medium', secret: false, entrance: false, page: null, guess: false, reason: '', ...extra });
const way = (id: string, from: string, to: string, extra: Partial<Way> = {}): Way => ({ id, from, to, kind: 'corridor', secret: false, ...extra });

// Two levels, a hall with four rooms around it, a crypt below
function twoLevels(): DungeonPlan {
  return {
    version: 1, seed: 11, style: 'built', theme: 'crypt', size: 'medium',
    levels: [
      { id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms: [room('r1', 10, 50, { kind: 'entrance', entrance: true, size: 'small' }), room('r2', 40, 50, { kind: 'hall', size: 'large' }), room('r3', 70, 20, { kind: 'storeroom' }), room('r4', 70, 80, { kind: 'shrine', size: 'small' }), room('r5', 90, 50, { kind: 'guard-post' })] }] },
      { id: 'l2', secret: false, sections: [{ id: 's2', name: '', rooms: [room('r6', 30, 50, { kind: 'crypt', size: 'large' }), room('r7', 70, 50, { kind: 'tomb' })] }] },
    ],
    ways: [way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', { kind: 'door' }), way('w3', 'r2', 'r4'), way('w4', 'r2', 'r5', { kind: 'door' }), way('w5', 'r4', 'r6', { kind: 'stairs' }), way('w6', 'r6', 'r7')],
  };
}

// The same, with a secret room beside the storeroom, by a secret door, and a secret way down
function withSecrets(): DungeonPlan {
  const p = twoLevels();
  const l1 = p.levels[0];
  return {
    ...p,
    levels: [{ ...l1, sections: [{ ...l1.sections[0], rooms: [...l1.sections[0].rooms, room('r8', 85, 15, { kind: 'treasury', size: 'small', secret: true })] }] }, p.levels[1]],
    ways: [...p.ways, way('w7', 'r3', 'r8', { kind: 'door', secret: true }), way('w8', 'r5', 'r7', { kind: 'ladder', secret: true })],
  };
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (rect: Point[]): Box => ({ x0: Math.min(...rect.map(p => p[0])), y0: Math.min(...rect.map(p => p[1])), x1: Math.max(...rect.map(p => p[0])), y1: Math.max(...rect.map(p => p[1])) });
const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const inBox = ([x, y]: Point, b: Box) => x > b.x0 + 1 && x < b.x1 - 1 && y > b.y0 + 1 && y < b.y1 - 1;
const inCircle = ([x, y]: Point, b: Box) => Math.hypot(x - (b.x0 + b.x1) / 2, y - (b.y0 + b.y1) / 2) < (b.x1 - b.x0) / 2 - 1;

function checkLevel(level: BuiltLevel, plan: DungeonPlan) {
  const boxes = level.rooms.map(r => ({ id: r.id, box: boxOf(r.rect), round: r.round }));
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(overlap(a.box, b.box), `${a.id} over ${b.id}`).toBe(false);
  for (const w of level.ways) {
    const planned = plan.ways.find(p => p.id === w.id)!;
    if (planned.kind === 'door' || planned.kind === 'corridor') {
      expect(w.path.length).toBeGreaterThanOrEqual(2);
      expect(w.doors.map(d => d.room).sort()).toEqual([planned.from, planned.to].sort());
      // No corridor through a room, ends aside
      for (let k = 1; k < w.path.length; k++) {
        const [a, b] = [w.path[k - 1], w.path[k]];
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5);
        for (let s = 0; s <= steps; s++) {
          const p: Point = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps];
          for (const { id, box, round } of boxes) expect(round ? inCircle(p, box) : inBox(p, box), `${w.id} through ${id}`).toBe(false);
        }
      }
    }
  }
}

const nonSecret = (levels: BuiltLevel[], plan: DungeonPlan) => {
  const hidden = new Set([...plan.levels.flatMap(l => l.sections.flatMap(s => s.rooms.filter(r => r.secret).map(r => r.id))), ...plan.ways.filter(w => w.secret).map(w => w.id)]);
  return levels.map(l => ({ rooms: l.rooms.filter(r => !hidden.has(r.id)), ways: l.ways.filter(w => !hidden.has(w.id)) }));
};

describe('dungeon builder', () => {
  it('lays out every default without overlaps, corridors around rooms', () => {
    for (const theme of THEMES_OF.built) {
      for (const seed of [1, 2, 3]) {
        const plan = defaultDungeon(theme, seed);
        const levels = buildDungeon(plan);
        expect(levels).toHaveLength(1);
        expect(levels[0].rooms).toHaveLength(plan.levels[0].sections[0].rooms.length);
        checkLevel(levels[0], plan);
        expect(levels[0].cramped).toEqual([]);
      }
    }
  });

  it('lays out two levels with stairs between them', () => {
    const plan = withSecrets();
    const levels = buildDungeon(plan);
    expect(levels.map(l => l.id)).toEqual(['l1', 'l2']);
    for (const l of levels) checkLevel(l, plan);
    const stairs = levels.flatMap(l => l.ways).filter(w => w.id === 'w5');
    expect(stairs.flatMap(w => w.ends.map(e => e.room)).sort()).toEqual(['r4', 'r6']);
    expect(levels[0].rooms.find(r => r.id === 'r8')!.secret).toBe(true);
    const door = levels[0].ways.find(w => w.id === 'w7')!.doors;
    expect(door.every(d => d.secret)).toBe(true);
    expect(levels[0].sections.map(s => s.id)).toEqual(['s1']);
  });

  it('gives the same plan the same dungeon', () => {
    expect(buildDungeon(withSecrets())).toEqual(buildDungeon(withSecrets()));
    const other = buildDungeon({ ...withSecrets(), seed: 12 });
    expect(other).not.toEqual(buildDungeon(withSecrets()));
  });

  it('leaves the other levels as they were when a room moves', () => {
    const plan = twoLevels();
    const moved = { ...plan, levels: [plan.levels[0], { ...plan.levels[1], sections: [{ ...plan.levels[1].sections[0], rooms: plan.levels[1].sections[0].rooms.map(r => (r.id === 'r7' ? { ...r, x: 80, y: 30 } : r)) }] }] };
    expect(buildDungeon(moved)[0]).toEqual(buildDungeon(plan)[0]);
    expect(buildDungeon(moved)[1]).not.toEqual(buildDungeon(plan)[1]);
  });

  it('moves nothing for a secret room or way, added or removed', () => {
    expect(nonSecret(buildDungeon(withSecrets()), withSecrets())).toEqual(nonSecret(buildDungeon(twoLevels()), twoLevels()));
    const noLadder = { ...withSecrets(), ways: withSecrets().ways.filter(w => w.id !== 'w8') };
    expect(nonSecret(buildDungeon(noLadder), noLadder)).toEqual(nonSecret(buildDungeon(twoLevels()), twoLevels()));
  });

  it('puts a secret room aside when its point is inside another room', () => {
    const p = withSecrets();
    const l1 = p.levels[0];
    const plan = { ...p, levels: [{ ...l1, sections: [{ ...l1.sections[0], rooms: l1.sections[0].rooms.map(r => (r.id === 'r8' ? { ...r, x: 40, y: 50 } : r)) }] }, p.levels[1]] };
    const [level] = buildDungeon(plan);
    expect(level.moved).toEqual(['r8']);
    checkLevel(level, plan);
  });

  it('copes with too many rooms for a level', () => {
    const rooms = Array.from({ length: 30 }, (_, i) => room(`r${i + 1}`, (i % 6) * 18 + 5, Math.floor(i / 6) * 22 + 5, { size: 'large', entrance: i === 0 }));
    const plan: DungeonPlan = { version: 1, seed: 3, style: 'built', theme: 'ruin', size: 'large', levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms }] }], ways: rooms.slice(1).map((r, i) => way(`w${i + 1}`, `r${i + 1}`, r.id)) };
    const [level] = buildDungeon(plan);
    expect(level.rooms).toHaveLength(30);
    expect(level.cramped.length).toBeGreaterThan(0);
  });

  it('furnishes rooms by their kind, inside them', () => {
    const [level] = buildDungeon(twoLevels());
    const hall = level.rooms.find(r => r.id === 'r2')!;
    expect(hall.things.length).toBeGreaterThan(0);
    for (const r of level.rooms) for (const t of r.things) expect(inBox(t.at, boxOf(r.rect))).toBe(true);
    const shrine = level.rooms.find(r => r.id === 'r4')!;
    expect(shrine.things.map(t => t.kind)).toContain('altar');
  });

  it('cuts a stub of the same length from either end', () => {
    const [level] = buildDungeon(twoLevels());
    const w = level.ways.find(w => w.id === 'w3')!;
    for (const from of ['r2', 'r4']) {
      const stub = stubOf(w, from);
      const length = stub.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - stub[i][0], p[1] - stub[i][1]), 0);
      expect(length).toBeCloseTo(STUB, 0);
      const door = w.doors.find(d => d.room === from)!.at;
      expect(Math.hypot(stub[0][0] - door[0], stub[0][1] - door[1])).toBeLessThan(1);
    }
    expect(stubOf(level.ways.find(w => w.id === 'w5')!, 'r4')).toEqual([]);
  });
});
