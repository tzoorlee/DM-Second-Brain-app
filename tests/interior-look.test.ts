import { describe, expect, it } from 'vitest';
import { generateBuilding } from '../src/app/utils/generate/building';
import { footprint, partsOf } from '../src/app/utils/interior/arrange';
import { BuiltFloor, buildInterior } from '../src/app/utils/interior/build';
import { interiorForPlayers } from '../src/app/utils/interior/check';
import { BUILDING_SIZES, BUILDINGS, CRAFTS, InteriorPlan } from '../src/app/utils/interior/plan';

type P = [number, number];
type Box = { x0: number; y0: number; x1: number; y1: number };
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const PLANS: InteriorPlan[] = BUILDINGS.flatMap(kind =>
  BUILDING_SIZES.flatMap(size => SEEDS.map((seed, i) => generateBuilding({ what: 'building', kind, size, craft: kind === 'workshop' ? CRAFTS[i % CRAFTS.length] : null }, seed))),
);
const BUILT = PLANS.map(plan => ({ plan, floors: buildInterior(plan), say: `${plan.kind} ${plan.craft ?? ''} ${plan.size} ${plan.seed}` }));
const boxOf = (poly: P[]): Box => ({ x0: Math.min(...poly.map(p => p[0])), y0: Math.min(...poly.map(p => p[1])), x1: Math.max(...poly.map(p => p[0])), y1: Math.max(...poly.map(p => p[1])) });
const hit = (a: Box, b: Box, m = 0) => a.x0 < b.x1 - m && b.x0 < a.x1 - m && a.y0 < b.y1 - m && b.y0 < a.y1 - m;
const inBox = ([x, y]: P, b: Box) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
const roomOf = (f: BuiltFloor, p: P) => f.rooms.find(r => r.merged === null && inBox(p, r.main));

describe('furniture', () => {
  it('never overlaps, stands in a wall, on an opening or on the stairs', () => {
    for (const { floors, say } of BUILT)
      for (const f of floors) {
        const things = f.things.filter(t => t.kind !== 'rug').map(t => ({ t, box: footprint(t) }));
        for (const [i, a] of things.entries()) {
          // What is kept behind a bar stands within its corner
          for (const b of things.slice(i + 1)) if (![a.t.kind, b.t.kind].includes('bar')) expect(hit(a.box, b.box, 1), `${say} ${f.id}: ${a.t.kind} over ${b.t.kind}`).toBe(false);
          for (const s of f.stairs) expect(hit(a.box, boxOf(s.poly)), `${say} ${f.id}: ${a.t.kind} on ${s.kind}`).toBe(false);
          for (const d of f.doors) expect(hit(a.box, { x0: d.at[0] - 20, y0: d.at[1] - 20, x1: d.at[0] + 20, y1: d.at[1] + 20 }), `${say} ${f.id}: ${a.t.kind} at a door`).toBe(false);
          const b = boxOf(f.outline);
          expect(a.box.x0 >= b.x0 + 11 && a.box.y0 >= b.y0 + 11 && a.box.x1 <= b.x1 - 11 && a.box.y1 <= b.y1 - 11, `${say} ${f.id}: ${a.t.kind} in the outer wall`).toBe(true);
          for (const w of f.walls) expect(hit(a.box, { x0: Math.min(w[0][0], w[1][0]) - 4, y0: Math.min(w[0][1], w[1][1]) - 4, x1: Math.max(w[0][0], w[1][0]) + 4, y1: Math.max(w[0][1], w[1][1]) + 4 }), `${say} ${f.id}: ${a.t.kind} in a wall`).toBe(false);
        }
      }
  });

  it('leaves out what a very narrow room has no place for', () => {
    for (const seed of SEEDS)
      for (const kind of ['cell', 'privy', 'chapel', 'shop-floor', 'corridor', 'hall', 'common-room'] as const) {
        const base = generateBuilding({ what: 'building', kind: 'house', size: 'small', craft: null }, seed);
        const floors = base.floors.slice(0, 1).map(f => ({ ...f, level: 'ground' as const, rooms: Array.from({ length: 16 }, (_, i) => ({ ...f.rooms[0], id: `r${i + 1}`, kind, x: (i * 37) % 100, y: (i * 61) % 100 })) }));
        for (const t of buildInterior({ ...base, floors }).flatMap(f => f.things)) expect(t.size, `${kind} ${seed}: ${t.kind}`).toBeGreaterThanOrEqual(8);
      }
  });

  it('keeps tall pieces from the windows', () => {
    for (const { floors, say } of BUILT)
      for (const f of floors)
        for (const t of f.things.filter(t => ['wardrobe', 'shelves', 'bookcase', 'hearth', 'oven', 'forge', 'kiln'].includes(t.kind)))
          for (const w of f.windows) expect(hit(footprint(t), { x0: w.at[0] - 18, y0: w.at[1] - 18, x1: w.at[0] + 18, y1: w.at[1] + 18 }), `${say} ${f.id}: ${t.kind}`).toBe(false);
  });

  it('seats people at the tables of common rooms, halls and guard rooms, and faces them', () => {
    let tables = 0;
    for (const { floors, say } of BUILT)
      for (const f of floors) {
        for (const t of f.things.filter(t => t.kind === 'table' && ['common-room', 'hall', 'guard-room'].includes(roomOf(f, t.at)?.kind ?? ''))) {
          tables++;
          const seats = f.things.filter(c => c.kind === 'chair' && Math.hypot(c.at[0] - t.at[0], c.at[1] - t.at[1]) < 60);
          expect(seats.length, `${say} ${f.id}`).toBeGreaterThan(0);
        }
        for (const c of f.things.filter(t => t.kind === 'chair')) {
          // What it faces: a table or a desk just before it
          const ahead: P = [c.at[0] - Math.sin(c.angle) * 30, c.at[1] + Math.cos(c.angle) * 30];
          expect(f.things.some(t => ['table', 'desk'].includes(t.kind) && inBox(ahead, footprint(t))), `${say} ${f.id}: a chair facing nothing`).toBe(true);
        }
      }
    expect(tables).toBeGreaterThan(200);
  });

  it('always gives a tavern its bar, also with a trapdoor in a corner', () => {
    for (const { plan, say } of BUILT.filter(b => b.plan.kind === 'tavern'))
      for (const secret of [false, true]) {
        const floors = plan.floors.map(f => (f.level === 'cellar' ? { ...f, secret } : f));
        const ground = buildInterior({ ...plan, floors }).find(f => f.level === 'ground')!;
        expect(ground.things.filter(t => ['bar', 'counter'].includes(t.kind)), `${say} ${secret}`).toHaveLength(1);
      }
  });

  it('turns every pew to the altar', () => {
    let pews = 0;
    for (const { floors, say } of BUILT)
      for (const f of floors)
        for (const t of f.things.filter(t => t.kind === 'pew')) {
          pews++;
          const room = roomOf(f, t.at)!;
          const altar = f.things.find(a => a.kind === 'altar' && inBox(a.at, room.main))!;
          expect(altar, say).toBeDefined();
          expect(t.angle, say).toBe(altar.angle);
          const toward: P = [Math.sin(t.angle), -Math.cos(t.angle)];
          expect((altar.at[0] - t.at[0]) * toward[0] + (altar.at[1] - t.at[1]) * toward[1], say).toBeGreaterThan(40);
        }
    expect(pews).toBeGreaterThan(150);
  });

  it('gives bedrooms beds with the head at a wall, a few, and leaves no room nearly empty', () => {
    for (const { floors, say } of BUILT)
      for (const f of floors)
        for (const r of f.rooms) {
          const own = f.things.filter(t => inBox(t.at, r.main));
          const metres = ((r.main.x1 - r.main.x0) * (r.main.y1 - r.main.y0)) / 2500;
          if (r.kind === 'bedroom') {
            const beds = own.filter(t => t.kind === 'bed');
            expect(beds.length, `${say} ${r.id}`).toBeGreaterThan(0);
            expect(beds.length, `${say} ${r.id}`).toBeLessThanOrEqual(metres < 40 ? 2 : 5);
            for (const b of beds) {
              const head: P = [b.at[0] + Math.sin(b.angle) * 60, b.at[1] - Math.cos(b.angle) * 60];
              expect(inBox(head, { x0: r.main.x0 + 1, y0: r.main.y0 + 1, x1: r.main.x1 - 1, y1: r.main.y1 - 1 }), `${say} ${r.id}`).toBe(false);
            }
          }
          if (metres > 12) expect(own.filter(t => t.kind !== 'rug').length, `${say} ${r.id} ${r.kind} ${metres.toFixed(0)}`).toBeGreaterThanOrEqual(2);
        }
  });

  it('lays rugs clear of all but tables, desks and their seats', () => {
    for (const { floors, say } of BUILT)
      for (const f of floors)
        for (const rug of f.things.filter(t => t.kind === 'rug'))
          for (const t of f.things.filter(t => !['rug', 'table', 'desk', 'chair'].includes(t.kind))) expect(hit(footprint(rug), footprint(t), 1), `${say} ${f.id}: ${t.kind}`).toBe(false);
  });

  it('never runs a wall through the stairs', () => {
    for (const { floors, say } of BUILT)
      for (const f of floors)
        for (const s of f.stairs.filter(s => s.kind === 'stairs'))
          for (const w of f.walls) expect(hit(boxOf(w as P[]), boxOf(s.poly), 1) || hit({ x0: w[0][0] - 1, y0: w[0][1] - 1, x1: w[1][0] + 1, y1: w[1][1] + 1 }, boxOf(s.poly), 2), `${say} ${f.id}`).toBe(false);
  });
});

describe('what players can tell', () => {
  it('sees a joined room as one shape, however it was cut', () => {
    const whole = [{ x0: 0, y0: 0, x1: 300, y1: 200 }];
    expect(partsOf([{ x0: 0, y0: 0, x1: 120, y1: 200 }, { x0: 120, y0: 0, x1: 300, y1: 80 }, { x0: 120, y0: 80, x1: 300, y1: 200 }])).toEqual(whole);
    const l = partsOf([{ x0: 0, y0: 0, x1: 100, y1: 100 }, { x0: 0, y0: 100, x1: 100, y1: 200 }, { x0: 100, y0: 100, x1: 400, y1: 200 }]);
    expect(l).toEqual([{ x0: 0, y0: 100, x1: 400, y1: 200 }, { x0: 0, y0: 0, x1: 100, y1: 100 }]);
  });

  it('has the same windows on both pictures, all on the outer wall, spaced whatever is secret', () => {
    for (const { plan } of BUILT.filter(b => b.plan.seed <= 4))
      for (const floor of plan.floors.filter(f => f.level !== 'cellar' && f.rooms.length > 1))
        for (const own of floor.rooms) {
          const secret: InteriorPlan = { ...plan, floors: plan.floors.map(f => (f === floor ? { ...f, rooms: f.rooms.map(r => (r === own ? { ...r, secret: true } : r)) } : f)) };
          const dm = buildInterior(secret).find(f => f.id === floor.id)!;
          const players = buildInterior(interiorForPlayers(secret, () => true)).find(f => f.id === floor.id)!;
          expect(players.windows).toEqual(dm.windows);
          for (const w of players.windows) {
            const on = players.outline.some((a, i) => {
              const b = players.outline[(i + 1) % players.outline.length];
              return a[0] === b[0] ? w.at[0] === a[0] && w.at[1] > Math.min(a[1], b[1]) && w.at[1] < Math.max(a[1], b[1]) : w.at[1] === a[1] && w.at[0] > Math.min(a[0], b[0]) && w.at[0] < Math.max(a[0], b[0]);
            });
            expect(on).toBe(true);
            // Never where a wall players see meets the outer one
            for (const q of players.walls) for (const end of q) expect(Math.hypot(end[0] - w.at[0], end[1] - w.at[1])).toBeGreaterThan(20);
          }
        }
  });
});
