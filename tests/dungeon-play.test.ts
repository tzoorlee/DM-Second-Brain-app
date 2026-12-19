import { describe, expect, it } from 'vitest';
import { seenByPlayers } from '../src/app/utils/dungeon/check';
import { DungeonPlan, DungeonPlay, DungeonRoom, emptyPlay, Way } from '../src/app/utils/dungeon/plan';
import { isApart, setPlay } from '../src/app/utils/dungeon/play';

const room = (id: string, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x: 50, y: 50, size: 'medium', secret: false, entrance: id === 'r1', page: null, guess: false, reason: '', ...extra });
const way = (id: string, from: string, to: string, secret = false): Way => ({ id, from, to, kind: 'corridor', secret });
const plan = (ways: Way[]): DungeonPlan => ({
  version: 1, seed: 1, style: 'cave', theme: 'natural', size: 'small', ways,
  levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms: [room('r1'), room('r2'), room('r3', { secret: true })] }] }],
});
const explore = (p: DungeonPlan, ...ids: string[]) => ids.reduce<DungeonPlay>((play, id) => setPlay(play, p, { what: 'explored', id, on: true }), emptyPlay());

describe('a secret room explored', () => {
  it('finds the only way the party can have come by', () => {
    const p = plan([way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', true)]);
    const play = explore(p, 'r1', 'r2', 'r3');
    expect(play.found).toEqual(['r3', 'w2']);
    expect(seenByPlayers(p, play).ways).toEqual(['w1', 'w2']);
    expect(isApart(play, p, 'r3')).toBe(false);
  });

  it('does not choose between two ways: the DM is told', () => {
    const p = plan([way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', true), way('w3', 'r1', 'r3', true)]);
    const play = explore(p, 'r1', 'r2', 'r3');
    expect(play.found).toEqual(['r3']);
    expect(isApart(play, p, 'r3')).toBe(true);
    expect(isApart(setPlay(play, p, { what: 'found', id: 'w3', on: true }), p, 'r3')).toBe(false);
  });

  it('never gives away a secret way beside an open one', () => {
    const p = plan([way('w1', 'r1', 'r2', true), way('w2', 'r1', 'r2')]);
    expect(explore(p, 'r1', 'r2').found).toEqual([]);
  });

  it('gives no way when the party explored nothing next to it', () => {
    const p = plan([way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', true)]);
    const play = explore(p, 'r1', 'r3');
    expect(play.found).toEqual(['r3']);
    expect(isApart(play, p, 'r3')).toBe(false);
  });
});
