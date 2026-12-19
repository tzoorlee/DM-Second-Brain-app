// The plan of a city map: the few points the AI proposes and the DM moves. The app builds
// the city around them (build.ts). Used by the server and the browser; checks in check.ts.

// A castle is drawn as a city is: its wall, gates and courtyard, with its buildings
export const SIZES = ['village', 'town', 'small', 'medium', 'large', 'castle'] as const;
export const DISTRICT_KINDS = ['market', 'rich', 'crafts', 'warehouses', 'homes', 'poor', 'harbour', 'temple', 'castle', 'park'] as const;
export const LANDMARKS = ['palace', 'temple', 'inn', 'tower', 'wizard-tower', 'keep', 'warehouse', 'house', 'stable', 'barracks', 'chapel', 'hall', 'none'] as const;
// The land around a village or a city, where the wiki says what it is
export const SURROUNDINGS = ['salt-pans', 'fields', 'pasture', 'wood', 'vineyard', 'orchard', 'marsh', 'docks', 'mill', 'quarry', 'graveyard'] as const;
export const WATER = ['none', 'river', 'coast'] as const;

export type Size = (typeof SIZES)[number];
export type DistrictKind = (typeof DISTRICT_KINDS)[number];
export type Landmark = (typeof LANDMARKS)[number];
export type SurroundingKind = (typeof SURROUNDINGS)[number];

export interface Note {
  // The wiki doesn't say it
  guess: boolean;
  reason: string;
}

// Districts and gates are not wiki pages: players see their name only once the DM says
// they know it
interface Named extends Note {
  id: string;
  name: string;
  known: boolean;
}

// Points in percent of the map
export interface Square extends Note {
  id: string;
  x: number;
  y: number;
}

export interface District extends Named {
  kind: DistrictKind;
  x: number;
  y: number;
  // A borough outside the walls
  outside: boolean;
}

export interface Gate extends Named {
  x: number;
  y: number;
  // The wiki page of the road it opens on
  road: string | null;
}

// A place with no page (one drawn by the generator, say) has an id instead; players always
// see it
export interface CityPlace extends Note {
  page: string | null;
  id?: string;
  x: number;
  y: number;
  landmark: Landmark;
}

// Its pin, when it has a page, stands on it
export interface Surrounding extends Note {
  id: string;
  kind: SurroundingKind;
  x: number;
  y: number;
  size: 'small' | 'large';
  page: string | null;
}

export interface CityPlan {
  version: 1;
  seed: number;
  size: Size;
  walls: boolean;
  // angle, in degrees from the east, counterclockwise: where the river comes from, or
  // where the sea is. river: on the coast, one that flows into the sea from the other side;
  // only when there is one, like the moat below.
  water: { kind: (typeof WATER)[number]; angle: number; harbour: boolean; river?: true };
  squares: Square[];
  districts: District[];
  gates: Gate[];
  places: CityPlace[];
  surroundings: Surrounding[];
  // A ring of water outside a castle's wall. Only when there is one: plans saved before have
  // none, and their pictures' keys stay the same.
  moat?: true;
}

export const MAX_CITY = { squares: 4, districts: 40, gates: 8, places: 100, surroundings: 30, name: 60, reason: 300 };

export function freeCityId(prefix: 's' | 'd' | 'g' | 'l' | 'a', taken: { id?: string }[]): string {
  let n = 1;
  while (taken.some(t => t.id === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
