import type { Note } from '../city/plan';
import type { RoomSize } from '../interior/plan';

// The plan of a dungeon: what the AI proposes and the DM edits, saved as
// output/maps/<map id>-dungeon.json. The app lays out rooms and corridors and draws them.
// What the party found is apart, in <map id>-play.json: it changes at the table and is never
// part of the drawing.

export const THEMES = ['crypt', 'ruin', 'temple', 'lair', 'sewer', 'natural', 'mine', 'settled'] as const;
// The whole map's: walls laid by masons, or rock dug by water and picks
export const DUNGEON_STYLES = ['built', 'cave'] as const;
export const DUNGEON_SIZES = ['small', 'medium', 'large'] as const;
// door and corridor on one level; stairs, shaft and ladder between neighbouring levels
export const WAY_KINDS = ['door', 'corridor', 'stairs', 'shaft', 'ladder'] as const;
export const DUNGEON_ROOMS = [
  'entrance', 'hall', 'chamber', 'crypt', 'tomb', 'shrine', 'guard-post', 'barracks', 'cell', 'storeroom',
  'armoury', 'treasury', 'throne-room', 'cistern', 'lair', 'collapsed',
  'cavern', 'lake', 'fungus', 'nest', 'dig', 'camp',
] as const;

export type Theme = (typeof THEMES)[number];
export type DungeonStyle = (typeof DUNGEON_STYLES)[number];
export type DungeonSize = (typeof DUNGEON_SIZES)[number];
export type WayKind = (typeof WAY_KINDS)[number];
export type DungeonRoomKind = (typeof DUNGEON_ROOMS)[number];

// Rooms are not wiki pages, unless one has its own: the dungeon's page says what is in them,
// by their names. Points in percent of the level.
export interface DungeonRoom extends Note {
  id: string;
  kind: DungeonRoomKind;
  name: string;
  x: number;
  y: number;
  size: RoomSize;
  // Reached only through secret ways; players see nothing of it until it is found
  secret: boolean;
  entrance: boolean;
  page: string | null;
}

// The DM's way of reading the dungeon: never drawn, never seen by players
export interface Section {
  id: string;
  name: string;
  rooms: DungeonRoom[];
}

// From the entrance down
export interface DungeonLevel {
  id: string;
  // Reached only by secret ways
  secret: boolean;
  sections: Section[];
}

export interface Way {
  id: string;
  from: string;
  to: string;
  kind: WayKind;
  secret: boolean;
}

export interface DungeonPlan {
  version: 1;
  seed: number;
  style: DungeonStyle;
  theme: Theme;
  size: DungeonSize;
  levels: DungeonLevel[];
  ways: Way[];
}

// What the party found: room ids explored and known by name, secret rooms and ways found
export interface DungeonPlay {
  version: 1;
  explored: string[];
  known: string[];
  found: string[];
}

export const THEMES_OF: Record<DungeonStyle, readonly Theme[]> = {
  built: ['crypt', 'ruin', 'temple', 'lair', 'sewer'],
  cave: ['natural', 'mine', 'lair', 'settled'],
};
// What the DM reads: a cave has the same ways, with other names
const WAY_NAMES: Record<DungeonStyle, Record<WayKind, string>> = {
  built: { door: 'Door', corridor: 'Corridor', stairs: 'Stairs', shaft: 'Shaft', ladder: 'Ladder' },
  cave: { door: 'Narrows', corridor: 'Tunnel', stairs: 'Slope', shaft: 'Shaft', ladder: 'Ladder' },
};
export const wayName = (style: DungeonStyle, kind: WayKind) => WAY_NAMES[style][kind];

export const MAX_DUNGEON = { levels: 4, sections: 8, rooms: 30, ways: 60, name: 60, reason: 300 };
export const ROOMS_BY_SIZE: Record<DungeonSize, [number, number]> = { small: [6, 9], medium: [10, 16], large: [17, 30] };
export const LEVELS_BY_SIZE: Record<DungeonSize, [number, number]> = { small: [1, 1], medium: [1, 2], large: [2, 4] };
// Between two levels
export const DOWN_WAYS: readonly WayKind[] = ['stairs', 'shaft', 'ladder'];

export function freeDungeonId(prefix: 'l' | 's' | 'r' | 'w', taken: { id: string }[]): string {
  let n = 1;
  while (taken.some(t => t.id === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

// Every room, with the level and section it is in, in the plan's order
export const roomsOf = (plan: Pick<DungeonPlan, 'levels'>): (DungeonRoom & { level: string; section: string })[] =>
  plan.levels.flatMap(l => l.sections.flatMap(s => s.rooms.map(r => ({ ...r, level: l.id, section: s.id }))));

export const emptyPlay = (): DungeonPlay => ({ version: 1, explored: [], known: [], found: [] });

// The names players read over the picture
export const levelName = (index: number) => `Level ${index + 1}`;
