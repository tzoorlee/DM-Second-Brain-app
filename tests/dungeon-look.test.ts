import { describe, expect, it } from 'vitest';
import { buildDungeon, BuiltRoom, GROW, ROUND } from '../src/app/utils/dungeon/build';
import { inside, toLine } from '../src/app/utils/dungeon/cave';
import { DUNGEON_SIZES, DungeonPlan, DungeonRoom, roomsOf, THEMES_OF, Way } from '../src/app/utils/dungeon/plan';
import { seenByPlayers } from '../src/app/utils/dungeon/check';
import { drawDungeon, levelFrames, roomBoxes } from '../src/app/utils/dungeon/draw';
import { hatching } from '../src/app/utils/dungeon/ink';
import { generateDungeon } from '../src/app/utils/generate/dungeon';

const room = (id: string, x: number, y: number, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x, y, size: 'medium', secret: false, entrance: false, page: null, guess: false, reason: '', ...extra });
const way = (id: string, from: string, to: string, extra: Partial<Way> = {}): Way => ({ id, from, to, kind: 'corridor', secret: false, ...extra });
const oneLevel = (rooms: DungeonRoom[], ways: Way[], extra: Partial<DungeonPlan> = {}): DungeonPlan => ({
  version: 1, seed: 7, style: 'built', theme: 'crypt', size: 'small', levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms }] }], ways, ...extra,
});
const all = (style: 'built' | 'cave') =>
  THEMES_OF[style].flatMap(theme => DUNGEON_SIZES.flatMap(size => Array.from({ length: 8 }, (_, i) => generateDungeon({ what: 'dungeon', style, theme, size, levels: 'any' }, i + 1))));
const BUILT = all('built').map(plan => ({ plan, levels: buildDungeon(plan) }));
const CAVES = all('cave').map(plan => ({ plan, levels: buildDungeon(plan) }));
const sideOf = (r: BuiltRoom) => [r.rect[2][0] - r.rect[0][0], r.rect[2][1] - r.rect[0][1]];
const boxed = ([x, y]: number[], r: BuiltRoom, by: number) => x > r.rect[0][0] - by && x < r.rect[2][0] + by && y > r.rect[0][1] - by && y < r.rect[2][1] + by;

describe('the rooms of a dungeon', () => {
  it('are larger in a smaller dungeon, and never resized by another room', () => {
    expect(GROW).toEqual({ small: 1.45, medium: 1.28, large: 1.1 });
    const [a, b] = [room('r1', 20, 50), room('r2', 60, 50)];
    const wide = DUNGEON_SIZES.map(size => {
      const [w, h] = sideOf(buildDungeon(oneLevel([a, b], [way('w1', 'r1', 'r2')], { size }))[0].rooms[0]);
      return w * h;
    });
    expect(wide[0]).toBeGreaterThan(wide[1]);
    expect(wide[1]).toBeGreaterThan(wide[2]);
    const two = buildDungeon(oneLevel([a, b], []))[0].rooms;
    const three = buildDungeon(oneLevel([a, b, room('r3', 85, 85)], []))[0].rooms;
    expect(three.slice(0, 2).map(r => r.rect)).toEqual(two.map(r => r.rect));
  });

  it('are round when their kind is', () => {
    expect([...ROUND].sort()).toEqual(['cistern', 'entrance', 'shrine', 'tomb']);
    for (const { levels } of BUILT)
      for (const r of levels.flatMap(l => l.rooms)) {
        expect(r.round).toBe(ROUND.includes(r.kind));
        expect(r.line).toHaveLength(r.round ? 48 : 4);
        const [w, h] = sideOf(r);
        if (r.round) expect(w).toBe(h);
      }
    for (const { levels } of CAVES) for (const r of levels.flatMap(l => l.rooms)) expect(r.round).toBe(false);
  });

  it('find a place as often as before', () => {
    // Nothing cramped, as in 0.27.0, over the same 3151 rooms; larger rooms leave secret ones
    // less rock, so a few more stand aside from their point (7 then)
    const count = (what: 'cramped' | 'moved') => [...BUILT, ...CAVES].flatMap(b => b.levels).reduce((n, l) => n + l[what].length, 0);
    expect(count('cramped')).toBe(0);
    expect(count('moved')).toBeLessThanOrEqual(24);
  });
});

describe('corridors', () => {
  it('run straight between two rooms that face each other', () => {
    for (const kind of ['chamber', 'shrine', 'tomb'] as const) {
      const [level] = buildDungeon(oneLevel([room('r1', 20, 50, { kind }), room('r2', 70, 53)], [way('w1', 'r1', 'r2')]));
      expect(level.ways[0].path, kind).toHaveLength(2);
    }
  });

  it('take no one-cell step, and keep off rooms they do not serve', () => {
    let [steps, near, ways] = [0, 0, 0];
    for (const { levels } of BUILT)
      for (const l of levels)
        for (const w of l.ways.filter(w => w.path.length)) {
          ways++;
          const inner = w.path.slice(2, -1).map((p, i) => Math.hypot(p[0] - w.path[i + 1][0], p[1] - w.path[i + 1][1]));
          if (inner.some(d => d < 50)) steps++;
          const others = l.rooms.filter(r => !r.secret && !w.doors.some(d => d.room === r.id));
          if (w.path.some(p => others.some(r => boxed(p, r, 45)))) near++;
        }
    expect(ways).toBeGreaterThan(1500);
    // 437 and more before
    expect(steps).toBeLessThanOrEqual(ways * 0.01);
    expect(near).toBeLessThanOrEqual(ways * 0.02);
  });

  it('give a way of another kind a door of its own', () => {
    const [level] = buildDungeon(oneLevel([room('r1', 15, 50), room('r2', 45, 50), room('r3', 80, 50)], [way('w1', 'r1', 'r2'), way('w2', 'r1', 'r3', { kind: 'door', secret: true })]));
    const doors = level.ways.map(w => w.doors.find(d => d.room === 'r1')!.at);
    expect(Math.hypot(doors[0][0] - doors[1][0], doors[0][1] - doors[1][1])).toBeGreaterThanOrEqual(100);
  });

  it('open near chambers of a cave into each other', () => {
    const plain = CAVES.flatMap(b => b.levels).flatMap(l => l.ways).filter(w => w.tunnel && w.kind === 'corridor');
    const mouths = plain.filter(w => w.tunnel!.steps.some(s => s.left + s.right > 70));
    expect(mouths.length).toBeGreaterThan(plain.length / 3);
    const narrows = CAVES.flatMap(b => b.levels).flatMap(l => l.ways).filter(w => w.tunnel && w.kind === 'door');
    for (const w of narrows) expect(Math.max(...w.tunnel!.steps.map(s => s.left + s.right))).toBeLessThanOrEqual(70);
  });
});

describe('furniture', () => {
  it('is laid out by the room’s kind', () => {
    const one = (kind: DungeonRoom['kind'], size: DungeonRoom['size'] = 'large') => buildDungeon(oneLevel([room('r1', 50, 50, { kind, size })], []))[0].rooms[0];
    const hall = one('hall');
    const pillars = hall.things.filter(t => t.kind === 'pillar');
    const [w, h] = sideOf(hall);
    const across = new Map<number, number>();
    for (const p of pillars) across.set(Math.round(w >= h ? p.at[1] : p.at[0]), (across.get(Math.round(w >= h ? p.at[1] : p.at[0])) ?? 0) + 1);
    expect([...across.values()]).toHaveLength(2);
    expect(new Set(across.values()).size).toBe(1);
    expect(pillars.length).toBeGreaterThanOrEqual(6);
    const graves = one('crypt').things.filter(t => t.kind === 'sarcophagus');
    expect(graves.length).toBeGreaterThanOrEqual(6);
    expect(new Set(graves.map(t => t.angle)).size).toBe(1);
    const shrine = one('shrine');
    const altar = shrine.things.find(t => t.kind === 'altar')!;
    expect(Math.hypot(altar.at[0] - (shrine.rect[0][0] + shrine.rect[2][0]) / 2, altar.at[1] - (shrine.rect[0][1] + shrine.rect[2][1]) / 2)).toBeLessThan(1);
    expect(one('cistern').water).not.toBeNull();
  });

  it('stays inside, off the openings, and loose stones off it', () => {
    for (const { plan, levels } of [...BUILT, ...CAVES])
      for (const l of levels)
        for (const r of l.rooms) {
          const say = `${plan.theme} ${plan.size} ${plan.seed} ${r.id} ${r.kind}`;
          for (const t of r.things) {
            expect(inside(t.at, r.line), `${say}: ${t.kind}`).toBe(true);
            if (plan.style === 'built' && t.kind !== 'rug') expect(toLine(t.at, r.line), `${say}: ${t.kind}`).toBeGreaterThan(t.size * 0.4);
            const openings = l.ways.filter(w => r.secret || !plan.ways.find(p => p.id === w.id)!.secret).flatMap(w => [...w.doors.filter(d => d.room === r.id), ...w.ends.filter(e => e.room === r.id)]);
            if (t.kind !== 'rug') for (const o of openings) expect(Math.hypot(o.at[0] - t.at[0], o.at[1] - t.at[1]), `${say}: ${t.kind} on an opening`).toBeGreaterThan(24);
          }
          for (const p of r.pebbles) {
            expect(inside(p.at, r.line), `${say}: stone`).toBe(true);
            if (r.water) expect(inside(p.at, r.water), `${say}: stone in water`).toBe(false);
            for (const t of r.things) expect(Math.hypot(p.at[0] - t.at[0], p.at[1] - t.at[1]), `${say}: stone on ${t.kind}`).toBeGreaterThan(t.size * 0.8);
          }
        }
  });

  it('has kinds for every room', () => {
    const kinds = new Set(BUILT.flatMap(b => roomsOf(b.plan)).map(r => r.kind));
    for (const { levels } of BUILT) for (const r of levels.flatMap(l => l.rooms)) if (kinds.has(r.kind)) expect(r.things.length + (r.water ? 1 : 0), r.kind).toBeGreaterThan(0);
  });
});

describe('where rooms and doors go', () => {
  it('opens round rooms only where the corridor reaches their wall', () => {
    for (const { plan, levels } of BUILT) for (const l of levels) for (const r of l.rooms.filter(q => q.round)) {
      const [cx, cy] = [(r.rect[0][0] + r.rect[2][0]) / 2, (r.rect[0][1] + r.rect[2][1]) / 2];
      const radius = (r.rect[2][0] - r.rect[0][0]) / 2;
      for (const w of l.ways) for (const d of w.doors.filter(q => q.room === r.id)) {
        const name = `${plan.theme} ${plan.size} ${plan.seed} ${r.id} ${w.id}`;
        // The door stands on the curve, and the farther edge of a floor 50 wide, which goes 24
        // into the room, is past it
        expect(Math.abs(Math.hypot(d.at[0] - cx, d.at[1] - cy) - radius), name).toBeLessThan(1);
        const off = Math.min(Math.abs(d.at[0] - cx), Math.abs(d.at[1] - cy));
        expect(Math.sqrt(radius ** 2 - off ** 2) - Math.sqrt(radius ** 2 - (off + 25) ** 2), name).toBeLessThanOrEqual(24);
      }
    }
  });

  it('makes a secret room smaller rather than send it far away', () => {
    const plan = generateDungeon({ what: 'dungeon', style: 'built', theme: 'crypt', size: 'medium', levels: 1 }, 4);
    const r = roomsOf(plan).find(q => q.id === 'r2')!;
    const built = buildDungeon(plan)[0].rooms.find(q => q.id === 'r2')!;
    const [x, y] = [(built.rect[0][0] + built.rect[2][0]) / 2, (built.rect[0][1] + built.rect[2][1]) / 2];
    expect(Math.hypot(x - r.x * 30, y - r.y * 20)).toBeLessThan(700);
  });
});

describe('the ink', () => {
  const box = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const SIZE: [number, number] = [3000, 2000];
  const spots = (strokes: string) => [...strokes.matchAll(/M(-?\d+) (-?\d+)l(-?\d+) (-?\d+)/g)].map(m => [+m[1] + +m[3] / 2, +m[2] + +m[4] / 2] as [number, number]);

  it('follows the walls it is told of, and nothing else', () => {
    const room = box(600, 600, 400, 300);
    const { strokes } = hatching([room], 3, 'l1', SIZE);
    const at = spots(strokes);
    expect(at.length).toBeGreaterThan(200);
    for (const p of at) expect(toLine(p, room)).toBeLessThan(75);
    expect(hatching([room], 3, 'l1', SIZE).strokes).toBe(strokes);
    expect(hatching([], 3, 'l1', SIZE)).toEqual({ strokes: '', dots: '' });
  });

  it('never moves when another room is drawn', () => {
    const [a, b] = [box(600, 600, 400, 300), box(1080, 650, 300, 300)];
    const before = hatching([a], 3, 'l1', SIZE).strokes.match(/M[^M]+/g)!;
    const after = new Set(hatching([a, b], 3, 'l1', SIZE).strokes.match(/M[^M]+/g)!);
    const gone = before.filter(s => !after.has(s));
    // Only what the new floor covers
    for (const s of gone) expect(inside(spots(s)[0], box(1060, 630, 340, 340))).toBe(true);
    expect(after.size).toBeGreaterThan(before.length);
  });

  it('is left out while a room is dragged, and the levels are built once', () => {
    const plan = generateDungeon({ what: 'dungeon', style: 'built', theme: 'crypt', size: 'medium', levels: 1 }, 4);
    const [full, quick] = [drawDungeon(plan), drawDungeon(plan, { paper: false })];
    expect(full.length).toBeGreaterThan(quick.length * 2);
    expect(full).not.toMatch(/dg-rock|dg-flags/);
    expect(quick).not.toMatch(/dg-paper|stroke-width="2\.6" stroke-linecap/);
    expect(drawDungeon(plan, { levels: buildDungeon(plan) })).toBe(full);
  });

  it('gives players nothing of a secret, in either style', () => {
    for (const { plan } of [...BUILT, ...CAVES].filter(b => b.plan.seed <= 4)) {
      const open: DungeonPlan = { ...plan, levels: plan.levels.map(l => ({ ...l, sections: l.sections.map(s => ({ ...s, rooms: s.rooms.filter(r => !r.secret) })).filter(s => s.rooms.length) })), ways: plan.ways.filter(w => !w.secret) };
      const ids = roomsOf(open).map(r => r.id);
      for (const explored of [ids, ids.slice(0, Math.ceil(ids.length / 2))]) {
        const play = { version: 1 as const, explored, known: [], found: [] };
        const svg = drawDungeon(plan, { seen: seenByPlayers(plan, play) });
        expect(svg === drawDungeon(open, { seen: seenByPlayers(open, play) }), `${plan.style} ${plan.theme} ${plan.size} ${plan.seed}`).toBe(true);
        expect(svg).not.toMatch(/secret-door|NaN|undefined|<text/);
      }
    }
  }, 30_000);
});

describe('the sheet', () => {
  it('puts three or four levels on two rows, larger than in one', () => {
    const plan = generateDungeon({ what: 'dungeon', style: 'built', theme: 'ruin', size: 'large', levels: 4 }, 3);
    const four = levelFrames(plan);
    expect(new Set(four.map(f => f.y)).size).toBe(2);
    expect(four[0].w).toBeGreaterThan(40);
    const three = levelFrames(plan, plan.levels.slice(0, 3).map(l => l.id));
    expect(three[2].x + three[2].w / 2).toBeCloseTo(50, 5);
    const two = levelFrames(plan, plan.levels.slice(0, 2).map(l => l.id));
    expect(two[0].y).toBe(two[1].y);
    for (const f of [...four, ...three, ...two]) {
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x + f.w).toBeLessThanOrEqual(100);
      expect(f.y).toBeGreaterThan(3);
      expect(f.y + f.h).toBeLessThanOrEqual(100);
    }
  });

  it('says where each room stands in the picture', () => {
    const plan = generateDungeon({ what: 'dungeon', style: 'cave', theme: 'natural', size: 'medium', levels: 2 }, 5);
    const [frames, boxes] = [levelFrames(plan), roomBoxes(plan)];
    expect(boxes.size).toBe(roomsOf(plan).length);
    for (const r of roomsOf(plan)) {
      const [f, b] = [frames.find(f => f.id === r.level)!, boxes.get(r.id)!];
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(f.x - 1);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(f.x + f.w + 1);
      expect(b.y - b.h / 2).toBeGreaterThanOrEqual(f.y - 1);
      expect(b.y + b.h / 2).toBeLessThanOrEqual(f.y + f.h + 1);
    }
  });
});
