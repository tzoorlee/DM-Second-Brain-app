import { describe, expect, it } from 'vitest';
import { area } from '../src/app/utils/city/geometry';
import { buildInterior, floorOutline, stairsSpot } from '../src/app/utils/interior/build';
import { defaultInterior, interiorForPlayers } from '../src/app/utils/interior/check';
import { BUILDINGS, InteriorPlan, Room } from '../src/app/utils/interior/plan';
import type { BuiltFloor } from '../src/app/utils/interior/build';

const room = (id: string, extra: Partial<Room> = {}): Room => ({ id, kind: 'bedroom', name: '', x: 50, y: 50, size: 'medium', known: false, secret: false, page: null, guess: false, reason: '', ...extra });
const width = (poly: [number, number][]) => {
  const xs = poly.map(p => p[0]);
  const ys = poly.map(p => p[1]);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};
// Rooms reached from a start through doors, secret ones too or not
const reached = (f: BuiltFloor, start: string, secret: boolean) => {
  const seen = new Set([start]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of f.doors) {
      if (d.secret && !secret) continue;
      const [a, b] = d.between;
      if (b === null) continue;
      if (seen.has(a) !== seen.has(b)) {
        seen.add(a);
        seen.add(b);
        grew = true;
      }
    }
  }
  return seen;
};
const inside = (p: [number, number], poly: [number, number][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if (poly[i][1] > p[1] !== poly[j][1] > p[1] && p[0] < ((poly[j][0] - poly[i][0]) * (p[1] - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
  return c;
};
const startOf = (f: BuiltFloor) => f.doors.find(d => d.between[1] === null)?.between[0] ?? f.rooms.find(r => f.stairs.some(s => s.inRoom === r.id))!.id;
const withSecret = (plan: InteriorPlan, id: string): InteriorPlan => ({ ...plan, floors: plan.floors.map(f => ({ ...f, rooms: f.rooms.map(r => (r.id === id ? { ...r, secret: true } : r)) })) });

describe('interior builder', () => {
  it('fills every floor with rooms, reachable through doors', () => {
    for (const kind of BUILDINGS)
      for (const seed of [1, 2, 3]) {
        const plan = defaultInterior(kind, seed);
        const floors = buildInterior(plan);
        expect(floors.map(f => f.id)).toEqual(plan.floors.map(f => f.id));
        for (const f of floors) {
          const sum = f.rooms.reduce((s, r) => s + area(r.poly), 0);
          expect(Math.abs(sum - area(f.outline)) / area(f.outline)).toBeLessThan(0.01);
          for (const r of f.rooms) expect(width(r.poly)).toBeGreaterThanOrEqual(30);
          expect(reached(f, startOf(f), false).size).toBe(f.rooms.length);
          if (f.level === 'cellar') expect(f.windows).toEqual([]);
          else expect(f.windows.length).toBeGreaterThan(0);
          expect(f.things.length).toBeGreaterThan(0);
        }
        if (floors.length > 1) for (const f of floors) expect(f.stairs.find(s => s.kind === 'stairs')!.poly).toEqual(stairsSpot(plan));
        expect(floors[0].outline).toEqual(floorOutline(plan));
        expect(buildInterior(plan)).toEqual(floors);
      }
  });

  it('has an entrance from the street on the ground floor only', () => {
    const floors = buildInterior(defaultInterior('tavern', 4));
    expect(floors.map(f => f.doors.filter(d => d.between[1] === null).length)).toEqual([0, 1, 0]);
  });

  it('reaches a secret room only through a secret door', () => {
    const plan = withSecret(defaultInterior('manor', 5), 'r4');
    const ground = buildInterior(plan).find(f => f.level === 'ground')!;
    const doors = ground.doors.filter(d => d.between.includes('r4'));
    expect(doors.length).toBeGreaterThan(0);
    expect(doors.every(d => d.secret)).toBe(true);
    expect(reached(ground, startOf(ground), false).has('r4')).toBe(false);
    expect(reached(ground, startOf(ground), true).size).toBe(ground.rooms.length);
  });

  it('leaves the other floors as they were when a room moves', () => {
    const plan = defaultInterior('tavern', 6);
    const moved: InteriorPlan = { ...plan, floors: plan.floors.map(f => (f.level === 'upper' ? { ...f, rooms: f.rooms.map((r, i) => (i ? r : { ...r, x: 80, y: 80, kind: 'study' })) } : f)) };
    const [a, b] = [buildInterior(plan), buildInterior(moved)];
    expect(b[0]).toEqual(a[0]);
    expect(b[1]).toEqual(a[1]);
    expect(b[2]).not.toEqual(a[2]);
  });

  it('crams too many rooms without failing', () => {
    const plan = defaultInterior('house', 7);
    const many: InteriorPlan = { ...plan, size: 'small', floors: plan.floors.map(f => (f.level === 'ground' ? { ...f, rooms: Array.from({ length: 16 }, (_, i) => room(`r${i + 10}`, { x: (i % 4) * 25 + 12, y: Math.floor(i / 4) * 25 + 12 })) } : f)) };
    const ground = buildInterior(many).find(f => f.level === 'ground')!;
    expect(ground.rooms).toHaveLength(16);
    expect(ground.cramped.length).toBeGreaterThan(0);
  });

  it('gives players a secret room as part of a neighbour, with no gap', () => {
    const base = defaultInterior('manor', 8);
    const ground = base.floors.find(f => f.level === 'ground')!;
    const cases: InteriorPlan[] = [
      // Every neighbour secret too
      { ...base, floors: base.floors.map(f => (f === ground ? { ...f, rooms: f.rooms.map(r => (r.kind === 'hall' ? r : { ...r, secret: true })) } : f)) },
      // Where the stairs are
      withSecret(base, buildInterior(base).find(f => f.level === 'ground')!.stairs[0].inRoom),
      // Alone on its floor
      { ...base, floors: base.floors.map(f => (f.level === 'upper' ? { ...f, rooms: [room('r30', { secret: true })] } : f)) },
    ];
    for (const plan of cases) {
      const dm = buildInterior(plan);
      const players = buildInterior(interiorForPlayers(plan, () => true));
      players.forEach((f, i) => {
        expect(f.outline).toEqual(dm[i].outline);
        const sum = f.rooms.filter(r => r.merged === null).reduce((s, r) => s + area(r.poly), 0);
        expect(Math.abs(sum - area(f.outline)) / area(f.outline)).toBeLessThan(0.01);
        expect(f.doors.some(d => d.secret)).toBe(false);
        const hidden = f.rooms.filter(r => r.secret);
        for (const h of hidden) if (f.rooms.length > 1) expect(h.merged).not.toBe(null);
      });
    }
  });

  it('opens a secret cellar with a trapdoor that players never see', () => {
    const plan: InteriorPlan = { ...defaultInterior('tavern', 9), floors: defaultInterior('tavern', 9).floors.map(f => (f.level === 'cellar' ? { ...f, secret: true } : f)) };
    const dm = buildInterior(plan);
    const players = buildInterior(interiorForPlayers(plan, () => true));
    const dmGround = dm.find(f => f.level === 'ground')!;
    const plGround = players.find(f => f.level === 'ground')!;
    expect(dmGround.stairs.some(s => s.kind === 'trapdoor')).toBe(true);
    expect(dm.find(f => f.level === 'cellar')!.stairs.some(s => s.kind === 'trapdoor')).toBe(true);
    expect(plGround.stairs.some(s => s.kind === 'trapdoor')).toBe(false);
    expect(plGround.rooms.map(r => r.poly)).toEqual(dmGround.rooms.map(r => r.poly));
    expect(plGround.walls).toEqual(dmGround.walls);
  });

  describe('a secret room leaves no trace for players', () => {
    const inside = (p: [number, number], poly: [number, number][]) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
        if (poly[i][1] > p[1] !== poly[j][1] > p[1] && p[0] < ((poly[j][0] - poly[i][0]) * (p[1] - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
      return c;
    };
    const near = (p: [number, number], [a, b]: [number, number][]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    const key = (w: [number, number][]) => w.map(p => p.map(n => n.toFixed(1)).join(',')).sort().join('|');
    const cases = (['tavern', 'manor', 'temple', 'shop', 'keep'] as const).flatMap(kind =>
      Array.from({ length: 12 }, (_, s) => s + 1).flatMap(seed => {
        const base = defaultInterior(kind, seed);
        const ground = base.floors.find(f => f.level === 'ground')!;
        return ground.rooms.map(secret => ({ ...base, floors: base.floors.map(f => (f === ground ? { ...f, rooms: f.rooms.map(r => (r.id === secret.id ? { ...r, secret: true } : r)) } : f)) }));
      }),
    );

    it('has no door where the secret door was, and one door between two rooms', () => {
      for (const plan of cases) {
        const dm = buildInterior(plan).find(f => f.level === 'ground')!;
        const players = buildInterior(interiorForPlayers(plan, () => true)).find(f => f.level === 'ground')!;
        for (const d of dm.doors.filter(q => q.secret)) expect(players.doors.some(q => Math.hypot(q.at[0] - d.at[0], q.at[1] - d.at[1]) < 5)).toBe(false);
        const pairs = players.doors.map(d => [...d.between].sort().join('|'));
        expect(new Set(pairs).size).toBe(pairs.length);
      }
    });

    it('furnishes the joined room once, and nothing stands on the wall taken away', () => {
      for (const plan of cases) {
        const dm = buildInterior(plan).find(f => f.level === 'ground')!;
        const players = buildInterior(interiorForPlayers(plan, () => true)).find(f => f.level === 'ground')!;
        const kept = new Set(players.walls.map(key));
        const gone = dm.walls.filter(w => !kept.has(key(w)));
        for (const t of players.things) for (const w of gone) expect(near(t.at, w)).toBeGreaterThan(t.size * 0.6);
        for (const r of players.rooms.filter(q => q.merged === null))
          for (const one of ['hearth', 'bar', 'altar', 'counter', 'oven']) expect(players.things.filter(t => t.kind === one && inside(t.at, r.poly)).length).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('keeps and towers', () => {
    it('builds them on every size, with no room too small', () => {
      for (const kind of ['keep', 'tower'] as const)
        for (const size of ['small', 'medium', 'large'] as const)
          for (const seed of [1, 2, 3, 4]) {
            const plan = { ...defaultInterior(kind, seed), size };
            for (const f of buildInterior(plan)) {
              expect(f.cramped).toEqual([]);
              expect(reached(f, startOf(f), false).size).toBe(f.rooms.length);
            }
          }
    });

    it('starts a keep and a tower with the rooms they usually have', () => {
      const rooms = (kind: 'keep' | 'tower') => defaultInterior(kind, 1).floors.map(f => [f.level, f.rooms.map(r => r.kind)]);
      expect(rooms('keep')).toEqual([['cellar', ['cell', 'cell', 'storeroom']], ['ground', ['hall', 'guard-room', 'armoury', 'kitchen']], ['upper', ['bedroom', 'chapel', 'study']]]);
      expect(rooms('tower')).toEqual([['ground', ['guard-room']], ['upper', ['study']], ['attic', ['bedroom']]]);
      const [keep, tower] = [floorOutline(defaultInterior('keep', 1)), floorOutline(defaultInterior('tower', 1))];
      expect(width(tower)).toBeLessThan(width(keep));
    });

    it('furnishes armouries, cells and barracks', () => {
      const plan: InteriorPlan = { ...defaultInterior('keep', 2), floors: [{ id: 'f1', level: 'ground', secret: false, rooms: [room('r1', { kind: 'armoury', x: 25 }), room('r2', { kind: 'cell', x: 50, size: 'small' }), room('r3', { kind: 'barracks', x: 80, size: 'large' })] }] };
      const [f] = buildInterior(plan);
      const kinds = (id: string) => f.things.filter(t => inside(t.at, f.rooms.find(r => r.id === id)!.poly)).map(t => t.kind);
      expect(kinds('r1')).toContain('weapon-rack');
      expect(kinds('r2')).toContain('hay');
      expect(kinds('r3')).toContain('bed');
    });

    it('shows players nothing of a secret cell in the cellar', () => {
      const base = defaultInterior('keep', 5);
      const cell = base.floors[0].rooms[1].id;
      const plan = withSecret(base, cell);
      const dm = buildInterior(plan)[0];
      const players = buildInterior(interiorForPlayers(plan, () => true))[0];
      expect(players.outline).toEqual(dm.outline);
      expect(players.doors.some(d => d.secret)).toBe(false);
      for (const d of dm.doors.filter(q => q.secret)) expect(players.doors.some(q => Math.hypot(q.at[0] - d.at[0], q.at[1] - d.at[1]) < 5)).toBe(false);
      expect(players.rooms.find(r => r.id === cell)?.merged ?? 'merged').not.toBe(null);
    });
  });
});
