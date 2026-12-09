import { describe, expect, it } from 'vitest';
import { cleanInteriorPlan, defaultInterior, interiorForPlayers, interiorPicture, InteriorPlanSchema } from '../src/app/utils/interior/check';
import { BUILDINGS, InteriorPlan, Room } from '../src/app/utils/interior/plan';

const room = (id: string, extra: Partial<Room> = {}): Room => ({ id, kind: 'bedroom', name: '', x: 50, y: 50, size: 'medium', known: false, secret: false, page: null, guess: false, reason: '', ...extra });
const tavern = () => defaultInterior('tavern', 7);

describe('interior plan', () => {
  it('has a valid default for every kind, with the usual rooms', () => {
    for (const kind of BUILDINGS) {
      const plan = defaultInterior(kind, 3);
      expect(InteriorPlanSchema.safeParse(plan).success).toBe(true);
      expect(plan.floors.some(f => f.level === 'ground')).toBe(true);
      expect(plan.craft).toBe(kind === 'workshop' ? 'smith' : null);
    }
    const kinds = tavern().floors.flatMap(f => f.rooms.map(r => r.kind));
    for (const k of ['common-room', 'kitchen', 'cellar', 'bedroom'] as const) expect(kinds).toContain(k);
    expect(tavern().floors.map(f => f.level)).toEqual(['cellar', 'ground', 'upper']);
  });

  it('refuses plans that cannot be built', () => {
    const base = tavern();
    const ground = base.floors[1];
    const bad: InteriorPlan[] = [
      { ...base, floors: [...base.floors, { ...ground, id: 'f9' }] },
      { ...base, floors: base.floors.map(f => (f.level === 'ground' ? { ...f, secret: true } : f)) },
      { ...base, floors: base.floors.map(f => (f.level === 'ground' ? { ...f, rooms: Array.from({ length: 17 }, (_, i) => room(`r${i + 20}`)) } : f)) },
      { ...base, floors: base.floors.map(f => (f.level === 'ground' ? { ...f, rooms: [room('r20', { page: 'p' }), room('r21', { page: 'p' })] } : f)) },
      { ...base, floors: [...base.floors].reverse() },
      { ...base, craft: 'smith' },
      { ...base, floors: base.floors.filter(f => f.level !== 'ground') },
    ];
    for (const plan of bad) expect(InteriorPlanSchema.safeParse(plan).success).toBe(false);
  });

  it('keeps what it can of an AI answer', () => {
    const idea = {
      kind: 'tavern',
      size: 'medium',
      floors: [
        { level: 'upper', rooms: [{ kind: 'bedroom', name: 'Room of Piero', x: 30, y: 40, size: 'small', page: 'piero-room' }] },
        { level: 'ground', rooms: [{ kind: 'common-room', name: 'Common room', x: 50, y: 50, size: 'large', page: 'pesce' }, { kind: 'kitchen', name: 'Kitchen', x: 80, y: 30, page: 'pesce' }, { kind: 'dragon-lair', x: 1, y: 1 }] },
        { level: 'cellar', secret: true, rooms: [{ kind: 'cellar', name: 'Cellar', x: 50, y: 50 }] },
        { level: 'attic', rooms: [] },
        { level: 'ground', rooms: [{ kind: 'hall', x: 50, y: 50 }] },
      ],
    };
    const { plan, dropped } = cleanInteriorPlan(idea, new Set(['pesce']));
    expect(InteriorPlanSchema.safeParse(plan).success).toBe(true);
    expect(plan.floors.map(f => f.level)).toEqual(['cellar', 'ground', 'upper']);
    const ground = plan.floors[1];
    expect(ground.rooms.map(r => [r.kind, r.page])).toEqual([['common-room', 'pesce'], ['kitchen', null]]);
    expect(plan.floors[2].rooms[0].page).toBe(null);
    expect(plan.floors[0].secret).toBe(true);
    expect(dropped).toEqual(expect.arrayContaining(['piero-room: not in the wiki', 'pesce: a second time', 'a room that makes no sense', 'a floor with no rooms', 'a second ground floor']));
    expect(new Set(plan.floors.flatMap(f => f.rooms.map(r => r.id))).size).toBe(4);
  });

  it('adds a ground floor with the usual rooms when the AI gives none', () => {
    const { plan } = cleanInteriorPlan({ kind: 'shop', floors: [{ level: 'upper', rooms: [{ kind: 'bedroom', x: 50, y: 50 }] }] }, new Set());
    expect(plan.floors.map(f => f.level)).toEqual(['ground', 'upper']);
    expect(plan.floors[0].rooms.map(r => r.kind)).toContain('shop-floor');
  });

  it('throws when there is no plan in the answer', () => {
    expect(() => cleanInteriorPlan({ nothing: true }, new Set())).toThrow();
  });

  it('shows players what they may see', () => {
    const base = tavern();
    const plan: InteriorPlan = {
      ...base,
      floors: base.floors.map(f =>
        f.level === 'cellar'
          ? { ...f, secret: true }
          : f.level === 'ground'
            ? { ...f, rooms: [room('r20', { kind: 'common-room', name: 'Sala', known: true, page: 'open', guess: true, reason: 'x' }), room('r21', { name: 'Hidden', page: 'shut', x: 20, y: 30, size: 'small' }), room('r22', { secret: true, name: 'Priest hole', x: 80, y: 80 })] }
            : f,
      ),
    };
    const players = interiorForPlayers(plan, p => p === 'open');
    expect(players.floors.map(f => f.level)).toEqual(['ground', 'upper']);
    const [sala, hidden, hole] = players.floors[0].rooms;
    expect([sala.name, sala.page, sala.reason, sala.guess]).toEqual(['Sala', 'open', '', false]);
    expect([hidden.name, hidden.page, hidden.x, hidden.y, hidden.size]).toEqual(['', null, 20, 30, 'small']);
    expect([hole.name, hole.secret, hole.hidden, hole.x, hole.y]).toEqual(['', true, true, 80, 80]);
    expect(plan.floors[1].rooms[2].hidden).toBeUndefined();
  });

  it('draws the picture from nothing that is never drawn', () => {
    const p = interiorPicture({ ...tavern(), floors: tavern().floors.map(f => ({ ...f, rooms: f.rooms.map(r => ({ ...r, name: 'N', known: true, guess: true, reason: 'R' })) })) });
    for (const r of p.floors.flatMap(f => f.rooms)) expect([r.name, r.known, r.guess, r.reason]).toEqual(['', false, false, '']);
  });
});
