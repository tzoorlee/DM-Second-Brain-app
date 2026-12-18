import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { defaultDungeon, seenByPlayers } from '../src/app/utils/dungeon/check';
import { drawDungeon } from '../src/app/utils/dungeon/draw';
import { DungeonPlan, roomsOf } from '../src/app/utils/dungeon/plan';
import { generateDungeon } from '../src/app/utils/generate/dungeon';

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const both = (plan: DungeonPlan) => {
  const rooms = roomsOf(plan).map(r => r.id);
  const seen = seenByPlayers(plan, { version: 1, explored: rooms.slice(0, Math.ceil(rooms.length / 2)), known: [], found: [] });
  return [hash(drawDungeon(plan)), hash(drawDungeon(plan, { seen }))];
};

// A change here changes every saved dungeon the next time it is drawn: then raise LOOK, so that
// the DM is asked first
describe('dungeons and caves', () => {
  it('draw as in 0.28.0', () => {
    expect((['crypt', 'ruin', 'temple', 'lair', 'sewer'] as const).map(theme => both(defaultDungeon(theme, 5)))).toMatchInlineSnapshot(`
      [
        [
          "6501036c263eb791",
          "ae6ce0f2284088ba",
        ],
        [
          "f7e44ba6f98a3160",
          "2fa76b62412864c2",
        ],
        [
          "24e51e30a71c0f53",
          "9878b19d802ff50e",
        ],
        [
          "450b4020a05bdb1d",
          "b699d94f40d0cae0",
        ],
        [
          "7f071a59b9354a7d",
          "f58d9b836634723d",
        ],
      ]
    `);
  });
  it('are generated as in 0.28.0', () => {
    expect(both(generateDungeon({ what: 'dungeon', style: 'built', theme: 'any', size: 'medium', levels: 'any' }, 42))).toMatchInlineSnapshot(`
      [
        "6a5f55171303046a",
        "5859c15d5e92a204",
      ]
    `);
    expect(both(generateDungeon({ what: 'dungeon', style: 'cave', theme: 'mine', size: 'medium', levels: 2 }, 7))).toMatchInlineSnapshot(`
      [
        "a3a2d2f8e0925abc",
        "8befd9f861b24690",
      ]
    `);
    expect(both(generateDungeon({ what: 'dungeon', style: 'built', theme: 'ruin', size: 'large', levels: 3 }, 7))).toMatchInlineSnapshot(`
      [
        "ffe07a98580c7218",
        "493cde25633153ad",
      ]
    `);
  });
});
