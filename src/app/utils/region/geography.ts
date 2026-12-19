// The land of a region map: the only source of its pictures. Used by the server and by the
// browser; the checks are in check.ts.

// In percent of the map. Areas and lines may run past its edges, from -20 to 120.
export type Point = [number, number];

export const GROUNDS = ['temperate', 'dry', 'cold'] as const;
export const AREA_KINDS = ['sea', 'lake', 'mountains', 'hills', 'wood', 'marsh', 'desert', 'salt', 'pans', 'ruined-pans', 'snow'] as const;
export const MARKS = ['city', 'town', 'village', 'inn', 'tower', 'castle', 'ruin', 'temple', 'cave', 'camp', 'wreck', 'none'] as const;
export const LINE_KINDS = ['road', 'path', 'river'] as const;

export type AreaKind = (typeof AREA_KINDS)[number];
export type Mark = (typeof MARKS)[number];

interface Note {
  // The wiki doesn't say it
  guess: boolean;
  reason: string;
}

// Pages are named by their file name, as in the atlas. A place with no page (one drawn by
// the generator, say) has an id instead, which lines name it by; players always see it.
export interface Place extends Note {
  page: string | null;
  id?: string;
  x: number;
  y: number;
  mark: Mark;
}

export interface Area extends Note {
  id: string;
  kind: AreaKind;
  // The page it belongs to: players don't get the area while that page is hidden
  page: string | null;
  points: Point[];
}

export interface Line extends Note {
  id: string;
  kind: (typeof LINE_KINDS)[number];
  page: string | null;
  // Places at its ends (a page, or the id of a place with none), which it follows when they move
  from: string | null;
  to: string | null;
  via: Point[];
}

// Later areas cover earlier ones
export interface Geography {
  version: 1;
  seed: number;
  // Width of the map
  km: number;
  ground: (typeof GROUNDS)[number];
  places: Place[];
  areas: Area[];
  lines: Line[];
}

// What lines and the editor name a place by
export const placeKey = (p: { page: string | null; id?: string }): string => p.page ?? p.id ?? '';

export function linePoints(g: Geography, line: Line): Point[] {
  const at = (end: string | null): Point[] => (end === null ? [] : g.places.filter(p => placeKey(p) === end).map(p => [p.x, p.y]));
  return [...at(line.from), ...line.via, ...at(line.to)];
}

export function freeId(prefix: 'a' | 'l' | 'p', taken: { id?: string }[]): string {
  let n = 1;
  while (taken.some(t => t.id === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
