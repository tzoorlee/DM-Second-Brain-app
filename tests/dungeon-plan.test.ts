import { describe, expect, it } from 'vitest';
import { cleanDungeonPlan, cleanPlay, defaultDungeon, DungeonPlanSchema, dungeonPicture, dungeonWarnings, seenByPlayers } from '../src/app/utils/dungeon/check';
import { DungeonPlan, DungeonPlay, DungeonRoom, roomsOf, THEMES, Way } from '../src/app/utils/dungeon/plan';
import { setPlay } from '../src/app/utils/dungeon/play';

const room = (id: string, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x: 50, y: 50, size: 'medium', secret: false, entrance: false, page: null, guess: false, reason: '', ...extra });
const way = (id: string, from: string, to: string, extra: Partial<Way> = {}): Way => ({ id, from, to, kind: 'corridor', secret: false, ...extra });
const play = (extra: Partial<DungeonPlay> = {}): DungeonPlay => ({ version: 1, explored: [], known: [], found: [], ...extra });

// Level 1: entrance r1 — r2 — r3 (secret, by a secret door from r2); stairs r2 → r4 on level 2
function sample(): DungeonPlan {
  return {
    version: 1, seed: 7, style: 'built', theme: 'crypt', size: 'medium',
    levels: [
      { id: 'l1', secret: false, sections: [{ id: 's1', name: 'Ingresso', rooms: [room('r1', { kind: 'entrance', entrance: true, name: 'Atrio' }), room('r2', { x: 70, name: 'Sala' }), room('r3', { x: 90, secret: true, name: 'Tomba del priore' })] }] },
      { id: 'l2', secret: false, sections: [{ id: 's2', name: 'Cripte', rooms: [room('r4', { name: 'Cripta' })] }] },
    ],
    ways: [way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', { kind: 'door', secret: true }), way('w3', 'r2', 'r4', { kind: 'stairs' })],
  };
}

describe('dungeon plan', () => {
  it('has a valid default for every theme, joined from its entrance', () => {
    for (const theme of THEMES) {
      const plan = defaultDungeon(theme, 3);
      expect(DungeonPlanSchema.safeParse(plan).success).toBe(true);
      expect(plan.levels).toHaveLength(1);
      expect(roomsOf(plan).some(r => r.entrance)).toBe(true);
      expect(roomsOf(plan).every(r => r.guess)).toBe(true);
      expect(dungeonWarnings(plan)).toEqual([]);
    }
    expect(roomsOf(defaultDungeon('crypt', 1)).map(r => r.kind)).toContain('tomb');
    expect(roomsOf(defaultDungeon('lair', 1)).map(r => r.kind)).toContain('lair');
    // Saved with the map, in the campaign's language
    expect(roomsOf(defaultDungeon('natural', 1, 'cave', 'it')).map(r => r.name)).toEqual(['Ingresso', 'Grotta', 'Lago', 'Grotta dei funghi', 'Grotta in fondo']);
  });

  it('accepts the sample', () => {
    expect(DungeonPlanSchema.safeParse(sample()).success).toBe(true);
    expect(roomsOf(sample()).map(r => [r.id, r.level, r.section])).toEqual([['r1', 'l1', 's1'], ['r2', 'l1', 's1'], ['r3', 'l1', 's1'], ['r4', 'l2', 's2']]);
  });

  it('refuses plans that cannot be built', () => {
    const base = sample();
    const l1 = base.levels[0];
    const l2 = base.levels[1];
    const sec = l1.sections[0];
    const bad: DungeonPlan[] = [
      // level 1 secret
      { ...base, levels: [{ ...l1, secret: true }, l2] },
      // no entrance
      { ...base, levels: [{ ...l1, sections: [{ ...sec, rooms: sec.rooms.map(r => ({ ...r, entrance: false })) }] }, l2] },
      // a secret entrance only
      { ...base, levels: [{ ...l1, sections: [{ ...sec, rooms: sec.rooms.map(r => (r.id === 'r1' ? { ...r, secret: true } : r)) }] }, l2], ways: base.ways.map(w => ({ ...w, secret: true })) },
      // a section with no room
      { ...base, levels: [l1, { ...l2, sections: [...l2.sections, { id: 's9', name: '', rooms: [] }] }] },
      // a level with no section
      { ...base, levels: [l1, { ...l2, sections: [] }] },
      // duplicate ids
      { ...base, levels: [l1, { ...l2, sections: [{ ...l2.sections[0], rooms: [room('r1')] }] }] },
      { ...base, ways: [...base.ways, way('w1', 'r1', 'r2')] },
      // duplicate pages
      { ...base, levels: [{ ...l1, sections: [{ ...sec, rooms: sec.rooms.map(r => (r.id === 'r1' || r.id === 'r2' ? { ...r, page: 'p' } : r)) }] }, l2] },
      // unknown room, a way to itself
      { ...base, ways: [...base.ways, way('w9', 'r1', 'r99')] },
      { ...base, ways: [...base.ways, way('w9', 'r1', 'r1')] },
      // a corridor across levels, stairs on one level
      { ...base, ways: [...base.ways, way('w9', 'r1', 'r4')] },
      { ...base, ways: [...base.ways, way('w9', 'r1', 'r2', { kind: 'stairs' })] },
      // a non-secret way into a secret room
      { ...base, ways: base.ways.map(w => (w.id === 'w2' ? { ...w, secret: false } : w)) },
      // a non-secret way into a secret level
      { ...base, levels: [l1, { ...l2, secret: true }] },
      // over the limits
      { ...base, levels: [l1, l2, { ...l2, id: 'l3', sections: [{ id: 's3', name: '', rooms: [room('r5')] }] }, { ...l2, id: 'l4', sections: [{ id: 's4', name: '', rooms: [room('r6')] }] }, { ...l2, id: 'l5', sections: [{ id: 's5', name: '', rooms: [room('r7')] }] }] },
      { ...base, levels: [l1, { ...l2, sections: [{ ...l2.sections[0], rooms: Array.from({ length: 28 }, (_, i) => room(`r${i + 10}`)) }] }] },
      { ...base, levels: [l1, { ...l2, sections: [{ ...l2.sections[0], rooms: [{ ...room('r4'), name: 'x'.repeat(61) }] }] }] },
    ];
    for (const [i, plan] of bad.entries()) expect(DungeonPlanSchema.safeParse(plan).success, `case ${i}`).toBe(false);
  });

  it('keeps what it can of an AI answer', () => {
    const idea = {
      theme: 'crypt',
      size: 'medium',
      levels: [
        {
          secret: false,
          sections: [
            {
              name: 'Ingresso',
              rooms: [
                { ref: 'a', kind: 'hall', name: 'Atrio', x: 20, y: 50, size: 'medium', secret: false, entrance: false, page: 'nowhere', guess: false, reason: '' },
                { ref: 'b', kind: 'tomb', name: 'Tomba', x: 60, y: 50, size: 'small', secret: true, entrance: false, page: 'tomba', guess: false, reason: '' },
                { ref: 'c', kind: 'crypt', name: 'Cripta', x: 80, y: 50, size: 'small', secret: false, entrance: false, page: 'tomba', guess: false, reason: '' },
              ],
            },
          ],
        },
        { secret: false, sections: [{ name: '', rooms: [{ ref: 'd', kind: 'cistern', name: 'Cisterna', x: 50, y: 50, size: 'large' }] }] },
      ],
      ways: [
        { from: 'a', to: 'b', kind: 'door', secret: false },
        { from: 'a', to: 'c', kind: 'corridor', secret: false },
        { from: 'a', to: 'd', kind: 'corridor', secret: false },
        { from: 'c', to: 'zz', kind: 'corridor', secret: false },
        { from: 'c', to: 'd', kind: 'stairs', secret: false },
      ],
    };
    const { plan, dropped } = cleanDungeonPlan(idea, new Set(['tomba']));
    expect(DungeonPlanSchema.safeParse(plan).success).toBe(true);
    const rooms = roomsOf(plan);
    expect(rooms.map(r => r.name)).toEqual(['Atrio', 'Tomba', 'Cripta', 'Cisterna']);
    expect(rooms.map(r => r.id)).toEqual(['r1', 'r2', 'r3', 'r4']);
    // unknown page, repeated page
    expect(rooms[0].page).toBeNull();
    expect(rooms[1].page).toBe('tomba');
    expect(rooms[2].page).toBeNull();
    // the first room of level 1 became the entrance
    expect(rooms[0].entrance).toBe(true);
    // a way to an unknown ref and a corridor across levels dropped; the door to a secret room made secret
    expect(plan.ways.map(w => [w.from, w.to, w.kind, w.secret])).toEqual([['r1', 'r2', 'door', true], ['r1', 'r3', 'corridor', false], ['r3', 'r4', 'stairs', false]]);
    expect(dropped.length).toBeGreaterThanOrEqual(4);
  });

  it('keeps at most 30 rooms of an AI answer', () => {
    const rooms = Array.from({ length: 35 }, (_, i) => ({ ref: `x${i}`, kind: 'chamber', name: '', x: 50, y: 50, size: 'small' }));
    const { plan, dropped } = cleanDungeonPlan({ theme: 'ruin', size: 'large', levels: [{ sections: [{ name: '', rooms }] }], ways: [] }, new Set());
    expect(roomsOf(plan)).toHaveLength(30);
    expect(dropped.some(d => /too many/.test(d))).toBe(true);
    expect(DungeonPlanSchema.safeParse(plan).success).toBe(true);
  });

  it('blanks names and notes for the picture', () => {
    const pic = dungeonPicture(sample());
    expect(roomsOf(pic).every(r => r.name === '' && r.page === null && r.reason === '' && !r.guess)).toBe(true);
    expect(pic.levels.flatMap(l => l.sections).every(s => s.name === '')).toBe(true);
    expect(pic.ways).toEqual(sample().ways);
  });

  it('warns of an unreached room and of two rooms with one name', () => {
    const base = sample();
    expect(dungeonWarnings(base)).toEqual([]);
    const lone = { ...base, ways: base.ways.filter(w => w.id !== 'w3') };
    expect(dungeonWarnings(lone)).toEqual([{ id: 'r4', problem: 'unreached' }]);
    const twin = { ...base, levels: [base.levels[0], { ...base.levels[1], sections: [{ ...base.levels[1].sections[0], rooms: [room('r4', { name: 'atrio' })] }] }] };
    expect(dungeonWarnings(twin)).toEqual([{ id: 'r4', problem: 'same-name' }]);
  });
});

describe('what players have seen', () => {
  it('sees nothing before anything is explored', () => {
    expect(seenByPlayers(sample(), play())).toEqual({ levels: [], rooms: [], ways: [], stubs: [] });
  });

  it('sees explored rooms, the ways between them, and the start of the others', () => {
    const seen = seenByPlayers(sample(), play({ explored: ['r1', 'r2'] }));
    expect(seen.rooms).toEqual(['r1', 'r2']);
    expect(seen.levels).toEqual(['l1']);
    expect(seen.ways).toEqual(['w1']);
    // the stairs down, not the secret door
    expect(seen.stubs).toEqual([{ way: 'w3', from: 'r2' }]);
    // one explored room with an unexplored neighbour
    expect(seenByPlayers(sample(), play({ explored: ['r1'] })).stubs).toEqual([{ way: 'w1', from: 'r1' }]);
  });

  it('sees a secret way once found', () => {
    const seen = seenByPlayers(sample(), play({ explored: ['r1', 'r2'], found: ['w2'] }));
    expect(seen.stubs).toEqual([{ way: 'w2', from: 'r2' }, { way: 'w3', from: 'r2' }]);
  });

  it('never sees a secret room explored but not found', () => {
    const seen = seenByPlayers(sample(), play({ explored: ['r1', 'r2', 'r3'], found: ['w2'] }));
    expect(seen.rooms).toEqual(['r1', 'r2']);
    expect(seenByPlayers(sample(), play({ explored: ['r1', 'r2', 'r3'], found: ['w2', 'r3'] })).ways).toEqual(['w1', 'w2']);
  });

  it('sees a lower level once a room of it is explored', () => {
    const seen = seenByPlayers(sample(), play({ explored: ['r2', 'r4'] }));
    expect(seen.levels).toEqual(['l1', 'l2']);
    expect(seen.ways).toEqual(['w3']);
    expect(seen.stubs).toEqual([{ way: 'w1', from: 'r2' }]);
  });
});

describe('the play', () => {
  it('forgets rooms that are no longer in the plan', () => {
    expect(cleanPlay(play({ explored: ['r1', 'r77'], known: ['r99'], found: ['w2', 'w88'] }), sample())).toEqual(play({ explored: ['r1'], found: ['w2'] }));
  });

  it('marks a secret room found when explored, and unexplored when lost', () => {
    let p = setPlay(play(), sample(), { what: 'explored', id: 'r3', on: true });
    expect(p.explored).toEqual(['r3']);
    expect(p.found).toEqual(['r3']);
    p = setPlay(p, sample(), { what: 'found', id: 'r3', on: false });
    expect(p.found).toEqual([]);
    expect(p.explored).toEqual([]);
    p = setPlay(p, sample(), { what: 'known', id: 'r1', on: true });
    expect(p.known).toEqual(['r1']);
    p = setPlay(p, sample(), { what: 'known', id: 'r1', on: true });
    expect(p.known).toEqual(['r1']);
  });

  it('refuses an id that is not in the plan', () => {
    expect(() => setPlay(play(), sample(), { what: 'explored', id: 'r99', on: true })).toThrow();
    expect(() => setPlay(play(), sample(), { what: 'explored', id: 'w1', on: true })).toThrow();
    expect(() => setPlay(play(), sample(), { what: 'found', id: 'r1', on: true })).toThrow();
  });
});
