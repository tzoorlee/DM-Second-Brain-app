import type { Note } from '../city/plan';

// The plan of a building's interior: what the AI proposes and the DM edits, saved as
// output/maps/<map id>-interior.json. The app builds walls, doors, stairs and furniture.

export const BUILDINGS = ['tavern', 'workshop', 'house', 'temple', 'shop', 'manor', 'keep', 'tower'] as const;
export const CRAFTS = ['smith', 'farrier', 'carpenter', 'potter', 'weaver', 'baker', 'tanner', 'other'] as const;
// From the lowest
export const LEVELS = ['cellar', 'ground', 'upper', 'attic'] as const;
export const BUILDING_SIZES = ['small', 'medium', 'large'] as const;
export const ROOM_SIZES = ['small', 'medium', 'large'] as const;
export const ROOM_KINDS = [
  'common-room', 'kitchen', 'bedroom', 'cellar', 'storeroom', 'workshop', 'shop-floor', 'hall', 'study',
  'library', 'chapel', 'nave', 'stable', 'privy', 'corridor', 'stairs', 'yard', 'guard-room',
  'armoury', 'cell', 'barracks',
] as const;

export type Building = (typeof BUILDINGS)[number];
export type Craft = (typeof CRAFTS)[number];
export type Level = (typeof LEVELS)[number];
export type BuildingSize = (typeof BUILDING_SIZES)[number];
export type RoomSize = (typeof ROOM_SIZES)[number];
export type RoomKind = (typeof ROOM_KINDS)[number];

// Rooms are not wiki pages, unless a place inside has its own: players see a room's name
// only once the DM says they know it. Points in percent of the floor.
export interface Room extends Note {
  id: string;
  kind: RoomKind;
  name: string;
  x: number;
  y: number;
  size: RoomSize;
  known: boolean;
  // Reached only through a secret door; players don't see it
  secret: boolean;
  page: string | null;
  // Only in the players' plan: a secret room, whose space goes to a neighbour
  hidden?: true;
}

export interface Floor {
  id: string;
  level: Level;
  // A hidden cellar, reached by a trapdoor; never the ground floor
  secret: boolean;
  rooms: Room[];
}

export interface InteriorPlan {
  version: 1;
  seed: number;
  kind: Building;
  // Only for a workshop
  craft: Craft | null;
  size: BuildingSize;
  floors: Floor[];
}

export const MAX_INTERIOR = { floors: 4, rooms: 16, name: 60, reason: 300 };

export function freeInteriorId(prefix: 'f' | 'r', taken: { id: string }[]): string {
  let n = 1;
  while (taken.some(t => t.id === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

// The names players read over the picture
export const LEVEL_NAMES: Record<Level, string> = { cellar: 'Cellar', ground: 'Ground floor', upper: 'Upper floor', attic: 'Attic' };
