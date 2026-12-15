import { describe, expect, it } from 'vitest';
import { defaultDungeon, seenByPlayers } from '../src/app/utils/dungeon/check';
import { drawDungeon, levelFrames, toPicture } from '../src/app/utils/dungeon/draw';
import { DungeonPlan, DungeonPlay, DungeonRoom, THEMES, Way } from '../src/app/utils/dungeon/plan';

const balanced = (svg: string) => {
  const stack: string[] = [];
  for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name);
    else if (stack.pop() !== name) return false;
  }
  return stack.length === 0;
};
const room = (id: string, x: number, y: number, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x, y, size: 'medium', secret: false, entrance: false, page: null, guess: false, reason: '', ...extra });
const way = (id: string, from: string, to: string, extra: Partial<Way> = {}): Way => ({ id, from, to, kind: 'corridor', secret: false, ...extra });
const play = (extra: Partial<DungeonPlay> = {}): DungeonPlay => ({ version: 1, explored: [], known: [], found: [], ...extra });

function twoLevels(secret = true): DungeonPlan {
  const rooms = [room('r1', 10, 50, { kind: 'entrance', entrance: true, size: 'small' }), room('r2', 40, 50, { kind: 'hall', size: 'large' }), room('r3', 70, 20, { kind: 'storeroom' }), room('r4', 70, 80, { kind: 'shrine', size: 'small' })];
  return {
    version: 1, seed: 11, style: 'built', theme: 'crypt', size: 'medium',
    levels: [
      { id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms: secret ? [...rooms, room('r8', 85, 15, { kind: 'treasury', size: 'small', secret: true })] : rooms }] },
      { id: 'l2', secret: false, sections: [{ id: 's2', name: '', rooms: [room('r6', 30, 50, { kind: 'crypt', size: 'large' })] }] },
    ],
    ways: [way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', { kind: 'door' }), way('w3', 'r2', 'r4'), way('w5', 'r4', 'r6', { kind: 'stairs' }), ...(secret ? [way('w7', 'r3', 'r8', { kind: 'door', secret: true })] : [])],
  };
}

describe('dungeon drawing', () => {
  it('draws every theme as clean SVG without text, the same each time', () => {
    for (const theme of THEMES) {
      const plan = defaultDungeon(theme, 5);
      const svg = drawDungeon(plan);
      expect(balanced(svg)).toBe(true);
      expect(svg).not.toMatch(/<text|NaN|undefined/);
      expect(svg).toContain('width="3000" height="2000"');
      expect(drawDungeon(plan)).toBe(svg);
    }
    const svg = drawDungeon(twoLevels());
    expect(svg).toContain('href="#top-secret-door"');
    expect(svg).toContain('href="#top-stairs"');
  });

  it('draws for players only what they have seen', () => {
    const plan = twoLevels();
    const seen = seenByPlayers(plan, play({ explored: ['r1', 'r2'] }));
    const svg = drawDungeon(plan, { seen });
    expect(balanced(svg)).toBe(true);
    expect(svg).not.toContain('secret-door');
    // two rooms, and the stubs of the ways to the storeroom and the shrine
    expect(svg.match(/class="room"/g)).toHaveLength(2);
    expect(svg.match(/class="stub"/g)).toHaveLength(2);
    expect(drawDungeon(plan, { seen: seenByPlayers(plan, play()) })).not.toMatch(/class="room"/);
  });

  it('leaves no trace of a secret not found', () => {
    const p = play({ explored: ['r1', 'r2', 'r3'] });
    expect(drawDungeon(twoLevels(), { seen: seenByPlayers(twoLevels(), p) })).toBe(drawDungeon(twoLevels(false), { seen: seenByPlayers(twoLevels(false), p) }));
    const found = play({ explored: ['r1', 'r2', 'r3'], found: ['w7'] });
    const svg = drawDungeon(twoLevels(), { seen: seenByPlayers(twoLevels(), found) });
    expect(svg).not.toContain('secret-door');
    expect(svg.match(/class="stub"/g)!.length).toBe(2);
  });

  it('spreads the levels players have reached', () => {
    const plan = twoLevels();
    const all = levelFrames(plan);
    expect(all.map(f => f.id)).toEqual(['l1', 'l2']);
    expect(all[0].x + all[0].w).toBeLessThan(all[1].x);
    const one = levelFrames(plan, ['l2']);
    expect(one.map(f => f.id)).toEqual(['l2']);
    expect(one[0].w).toBeGreaterThan(all[1].w);
    const [x, y] = toPicture(plan, 'l2', [50, 50]);
    expect(x).toBeCloseTo(all[1].x + all[1].w / 2, 5);
    expect(y).toBeCloseTo(all[1].y + all[1].h / 2, 5);
    expect(toPicture(plan, 'l2', [50, 50], ['l2'])[0]).toBeCloseTo(50, 5);
  });
});
