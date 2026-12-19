import { hash, random } from '../city/geometry';
import { stairsInPassage } from '../interior/build';
import type { CampaignLanguage } from '../campaign-language';
import { roomName } from '../interior/check';
import { Building, Floor, freeInteriorId, InteriorPlan, Level, LEVELS, Room, RoomKind, RoomSize } from '../interior/plan';
import type { Choice } from './choice';

// A building's rooms from its kind, size and seed: the rooms it always has, those it often
// has, and the floors it may have. The app builds walls, doors and furniture from them.

type Often = [RoomKind, number, RoomSize?];
interface LevelRule {
  // Of having this floor at all; the ground floor is always there
  chance: number;
  // One of these, the main room of the floor, at the street side
  main: RoomKind[];
  always?: RoomKind[];
  often?: Often[];
}

const RULES: Record<Building, Partial<Record<Level, LevelRule>>> = {
  tavern: {
    cellar: { chance: 0.6, main: ['cellar'], often: [['storeroom', 0.4, 'small']] },
    ground: { chance: 1, main: ['common-room'], always: ['kitchen'], often: [['storeroom', 0.6, 'small'], ['privy', 0.3, 'small'], ['stable', 0.25]] },
    upper: { chance: 0.85, main: ['corridor', 'bedroom'], always: ['bedroom'], often: [['bedroom', 0.7], ['bedroom', 0.4], ['privy', 0.2, 'small']] },
    attic: { chance: 0.3, main: ['storeroom', 'bedroom'], often: [['bedroom', 0.4, 'small']] },
  },
  workshop: {
    cellar: { chance: 0.25, main: ['storeroom'] },
    ground: { chance: 1, main: ['workshop'], often: [['storeroom', 0.7, 'small'], ['shop-floor', 0.4], ['yard', 0.25], ['kitchen', 0.2, 'small']] },
    upper: { chance: 0.7, main: ['bedroom'], often: [['bedroom', 0.4], ['storeroom', 0.3, 'small']] },
  },
  house: {
    cellar: { chance: 0.3, main: ['cellar'] },
    ground: { chance: 1, main: ['hall'], always: ['kitchen'], often: [['storeroom', 0.4, 'small'], ['privy', 0.3, 'small'], ['bedroom', 0.3]] },
    upper: { chance: 0.7, main: ['bedroom'], often: [['bedroom', 0.5], ['study', 0.2, 'small']] },
    attic: { chance: 0.3, main: ['storeroom'] },
  },
  temple: {
    cellar: { chance: 0.3, main: ['cellar', 'storeroom'] },
    ground: { chance: 1, main: ['nave'], often: [['chapel', 0.6, 'small'], ['storeroom', 0.5, 'small'], ['study', 0.3, 'small'], ['library', 0.2]] },
    upper: { chance: 0.2, main: ['bedroom', 'library'], often: [['study', 0.5, 'small']] },
  },
  shop: {
    cellar: { chance: 0.3, main: ['storeroom'] },
    ground: { chance: 1, main: ['shop-floor'], often: [['storeroom', 0.7, 'small'], ['workshop', 0.3, 'small'], ['kitchen', 0.3, 'small']] },
    upper: { chance: 0.75, main: ['bedroom'], often: [['bedroom', 0.4], ['study', 0.2, 'small']] },
  },
  manor: {
    cellar: { chance: 0.5, main: ['cellar'], often: [['storeroom', 0.5, 'small']] },
    ground: { chance: 1, main: ['hall'], always: ['kitchen'], often: [['study', 0.5, 'small'], ['library', 0.5], ['chapel', 0.3, 'small'], ['storeroom', 0.5, 'small'], ['guard-room', 0.2, 'small']] },
    upper: { chance: 1, main: ['corridor'], always: ['bedroom', 'bedroom'], often: [['bedroom', 0.6], ['bedroom', 0.4], ['study', 0.3, 'small']] },
    attic: { chance: 0.3, main: ['storeroom'], often: [['bedroom', 0.4, 'small']] },
  },
  keep: {
    cellar: { chance: 1, main: ['storeroom'], often: [['cell', 0.7, 'small'], ['cell', 0.5, 'small'], ['cellar', 0.3]] },
    ground: { chance: 1, main: ['hall'], often: [['guard-room', 0.8, 'small'], ['armoury', 0.6, 'small'], ['kitchen', 0.6, 'small'], ['barracks', 0.3], ['storeroom', 0.3, 'small']] },
    upper: { chance: 0.9, main: ['bedroom'], often: [['chapel', 0.5, 'small'], ['study', 0.5, 'small'], ['library', 0.2]] },
    attic: { chance: 0.3, main: ['barracks', 'storeroom'] },
  },
  // One room a floor
  tower: {
    cellar: { chance: 0.3, main: ['cellar', 'cell', 'storeroom'] },
    ground: { chance: 1, main: ['guard-room', 'storeroom', 'hall'] },
    upper: { chance: 0.9, main: ['study', 'bedroom', 'library'] },
    attic: { chance: 0.5, main: ['bedroom', 'storeroom', 'armoury'] },
  },
};

// Rooms a floor, by the building's size: more would be cramped
const MOST = { small: 3, medium: 4, large: 6 };
// Where the other rooms stand, in percent of the floor; the street is to the south
const SPOTS: [number, number][] = [[80, 28], [20, 28], [50, 22], [85, 72], [15, 72], [85, 48], [15, 48]];

export function generateBuilding(choice: Extract<Choice, { what: 'building' }>, seed: number, language: CampaignLanguage = 'en'): InteriorPlan {
  const { kind, size } = choice;
  const next = random(seed, 'building', kind, size);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const taken: Room[] = [];
  const room = (k: RoomKind, x: number, y: number, roomSize: RoomSize): Room => {
    const r: Room = { id: freeInteriorId('r', taken), kind: k, name: roomName(k, language), x, y, size: roomSize, known: false, secret: false, page: null, guess: false, reason: '' };
    taken.push(r);
    return r;
  };
  const jitter = (n: number) => Math.round((n + (next() - 0.5) * 8) * 10) / 10;
  const mirror = hash(seed, 'mirror', kind) < 0.5;
  const floors: Floor[] = [];
  for (const level of LEVELS) {
    const rule = RULES[kind][level];
    if (!rule || (level !== 'ground' && next() >= rule.chance)) continue;
    const main = pick(rule.main);
    const others: [RoomKind, RoomSize][] = (rule.always ?? []).map(k => [k, 'medium']);
    for (const [k, chance, s] of rule.often ?? []) if (next() < chance) others.push([k, s ?? 'medium']);
    const kept = kind === 'tower' ? [] : others.slice(0, MOST[size] - 1);
    // The spots, in an order of the seed's
    const spots = SPOTS.slice(0, Math.max(kept.length, 3))
      .map(s => [s, next()] as const)
      .sort((a, b) => a[1] - b[1])
      .map(([s]) => s);
    const flip = (x: number) => (mirror ? 100 - x : x);
    const rooms = [
      room(main, jitter(flip(kept.length ? 45 : 50)), jitter(kept.length ? 62 : 50), kept.length && size !== 'small' ? 'large' : 'medium'),
      // A small room of a building that isn't large would be a cupboard
      ...kept.map(([k, s], i) => room(k, jitter(flip(spots[i][0])), jitter(spots[i][1]), size === 'large' ? s : 'medium')),
    ];
    floors.push({ id: `f${floors.length + 1}`, level, secret: false, rooms });
  }
  return stairsInPassage({ version: 1, seed, kind, craft: kind === 'workshop' ? (choice.craft ?? 'smith') : null, size, floors });
}
