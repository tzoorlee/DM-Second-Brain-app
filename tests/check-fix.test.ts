import { describe, expect, it } from 'vitest';
import { addRequest, fixCity, fixDungeon, fixInterior } from '../src/app/components/atlas/check-fix';
import { defaultCity } from '../src/app/utils/city/check';
import { seenByPlayers } from '../src/app/utils/dungeon/check';
import { DungeonPlan, roomsOf } from '../src/app/utils/dungeon/plan';
import { defaultInterior } from '../src/app/utils/interior/check';
import type { Finding } from '../src/app/utils/map-check';

const note = { guess: false, reason: '' };
const f = (kind: Finding['kind'], item: string): Finding => ({ key: 'k', kind, item, name: 'Faro', quote: '- Il **faro** di [[porto|Porto Scuro]].', guess: false, fix: true });
const r = (id: string, secret: boolean, entrance = false) => ({ id, kind: 'chamber' as const, name: id, x: 50, y: 50, size: 'medium' as const, secret, entrance, page: null, ...note });
const DUNGEON: DungeonPlan = {
  version: 1, seed: 1, style: 'built', theme: 'crypt', size: 'small',
  levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms: [r('r1', false, true), r('r2', true), r('r3', true)] }] }],
  ways: [{ id: 'w1', from: 'r1', to: 'r2', kind: 'door', secret: true }, { id: 'w2', from: 'r2', to: 'r3', kind: 'door', secret: true }],
};

describe('fixes of the map check', () => {
  it('shows and hides a room of a building, and removes it', () => {
    const plan = defaultInterior('tavern', 1);
    const { id } = plan.floors.find(x => x.level === 'ground')!.rooms[0];
    const room = (p: typeof plan) => p.floors.flatMap(x => x.rooms).find(x => x.id === id);
    const hidden = fixInterior(plan, f('shown', id), 'align');
    expect(room(hidden)!.secret).toBe(true);
    expect(room(fixInterior(hidden, f('told', id), 'align'))!.secret).toBe(false);
    expect(room(fixInterior(plan, f('absent', id), 'remove'))).toBeUndefined();
    expect(fixInterior(plan, f('absent', id), 'open')).toBe(plan);
  });

  it('opens the way to a dungeon room it shows, and no way to what stays secret', () => {
    const shown = fixDungeon(DUNGEON, f('told', 'r2'), 'align');
    expect(shown.ways.map(w => w.secret)).toEqual([false, true]);
    expect(seenByPlayers(shown, { version: 1, explored: ['r1', 'r2'], known: [], found: [] }).rooms).toEqual(['r1', 'r2']);
    expect(roomsOf(fixDungeon(shown, f('shown', 'r2'), 'align')).find(x => x.id === 'r2')!.secret).toBe(true);
  });

  it('leaves a secret passage secret when the room has an open way', () => {
    const plan = { ...DUNGEON, ways: [...DUNGEON.ways, { id: 'w3', from: 'r1', to: 'r2', kind: 'corridor' as const, secret: false }] };
    expect(fixDungeon(plan, f('told', 'r2'), 'align').ways.map(w => w.secret)).toEqual([true, true, false]);
  });

  it('hides the name of a district, and removes a gate', () => {
    const plan = { ...defaultCity(1), districts: [{ id: 'd1', name: 'Faro', kind: 'poor' as const, x: 40, y: 40, outside: false, known: true, ...note }], gates: [{ id: 'g1', name: 'Porta', x: 50, y: 20, road: null, known: false, ...note }] };
    expect(fixCity(plan, f('shown', 'd1'), 'align').districts[0]).toMatchObject({ name: 'Faro', known: false });
    expect(fixCity(plan, f('absent', 'g1'), 'remove').gates).toEqual([]);
  });

  it('asks the AI for what is missing, in the page’s words', () => {
    expect(addRequest([f('missing', '')])).toContain('Faro. The page says: "Il faro di Porto Scuro."');
  });
});
