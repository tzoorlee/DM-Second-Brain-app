import { Area, freeId, Geography, Line, linePoints, Mark, placeKey, Point } from '../../utils/region/geography';

// The editor's changes to a land. Each gives a new one that can be saved, or the same one
// when the change can't be made.

// Of a land, or of a city's plan
export interface History<T = Geography> {
  past: T[];
  now: T;
  future: T[];
}

export const start = <T,>(now: T): History<T> => ({ past: [], now, future: [] });
export const change = <T,>(h: History<T>, next: T): History<T> => (next === h.now ? h : { past: [...h.past, h.now].slice(-100), now: next, future: [] });
export const undo = <T,>(h: History<T>): History<T> => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h);
export const redo = <T,>(h: History<T>): History<T> => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h);

const round = (n: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
const near = ([x, y]: Point): Point => [round(x, -20, 120), round(y, -20, 120)];
// What the DM decides is no longer a guess
const sure = { guess: false };

// A place goes by its key: its page, or its id when it has none
export const setPlace = (g: Geography, key: string, to: Partial<Geography['places'][number]>): Geography =>
  ({ ...g, places: g.places.map(p => (placeKey(p) === key ? { ...p, ...to, ...sure } : p)) });
export const setArea = (g: Geography, id: string, to: Partial<Area>): Geography => ({ ...g, areas: g.areas.map(a => (a.id === id ? { ...a, ...to, ...sure } : a)) });
export const setLine = (g: Geography, id: string, to: Partial<Line>): Geography => ({ ...g, lines: g.lines.map(l => (l.id === id ? { ...l, ...to, ...sure } : l)) });

export const movePlace = (g: Geography, page: string, x: number, y: number) => setPlace(g, page, { x: round(x, 0, 100), y: round(y, 0, 100) });

// The points the DM can move: an area's outline, or a line's points between its ends
export const pointsOf = (g: Geography, id: string): Point[] => g.areas.find(a => a.id === id)?.points ?? g.lines.find(l => l.id === id)?.via ?? [];

function setPoints(g: Geography, id: string, points: Point[]): Geography {
  if (g.areas.some(a => a.id === id)) return points.length < 3 || points.length > 40 ? g : setArea(g, id, { points });
  const line = g.lines.find(l => l.id === id);
  if (!line || points.length > 30 || points.length + Number(line.from !== null) + Number(line.to !== null) < 2) return g;
  return setLine(g, id, { via: points });
}

export const movePoint = (g: Geography, id: string, i: number, to: Point) => setPoints(g, id, pointsOf(g, id).map((p, k) => (k === i ? near(to) : p)));
// Before the point that is now at `i`
export const insertPoint = (g: Geography, id: string, i: number, at: Point) => setPoints(g, id, pointsOf(g, id).toSpliced(i, 0, near(at)));
export const removePoint = (g: Geography, id: string, i: number) => setPoints(g, id, pointsOf(g, id).toSpliced(i, 1));

export function moveArea(g: Geography, id: string, dx: number, dy: number): Geography {
  const points = pointsOf(g, id);
  const within = (by: number, values: number[]) => Math.min(120 - Math.max(...values), Math.max(-20 - Math.min(...values), by));
  const [mx, my] = [within(dx, points.map(p => p[0])), within(dy, points.map(p => p[1]))];
  return setArea(g, id, { points: points.map(([x, y]) => near([x + mx, y + my])) });
}

// A place goes with its roads: a path left behind would lead players to it
export function remove(g: Geography, key: string): Geography {
  return {
    ...g,
    places: g.places.filter(p => placeKey(p) !== key),
    areas: g.areas.filter(a => a.id !== key),
    lines: g.lines.filter(l => l.id !== key && l.from !== key && l.to !== key),
  };
}

const added = { guess: false, reason: '' };

export function addPlace(g: Geography, page: string, type?: string): Geography {
  if (g.places.length >= 100 || g.places.some(p => p.page === page)) return g;
  const mark = type === 'city' ? 'city' : type === 'dungeon' ? 'cave' : 'none';
  return { ...g, places: [...g.places, { page, x: 50, y: 50, mark, ...added }] };
}

// What the editor calls a place with no page: "Inn (no page)"
export const noPage = (t: (text: string, values?: Record<string, string>) => string, kind: string) => {
  const what = t(kind === 'none' ? 'place' : kind.replace(/-/g, ' '));
  return t('{place} (no page)', { place: what[0].toUpperCase() + what.slice(1) });
};

// A place with no wiki page yet: an inn on the road, a village with no name
export function addAnonymousPlace(g: Geography, mark: Mark): Geography {
  if (g.places.length >= 100) return g;
  return { ...g, places: [...g.places, { page: null, id: freeId('p', g.places), x: 50, y: 50, mark, ...added }] };
}

// The page a place with none now has: its id goes, and its roads end on the page
export function givePage(g: Geography, id: string, page: string): Geography {
  const place = g.places.find(p => p.page === null && p.id === id);
  if (!place || g.places.some(p => placeKey(p) === page)) return g;
  const end = (e: string | null) => (e === id ? page : e);
  return {
    ...g,
    places: g.places.map(p => {
      if (p !== place) return p;
      const named = { ...p, page };
      delete named.id;
      return named;
    }),
    lines: g.lines.map(l => (l.from === id || l.to === id ? { ...l, from: end(l.from), to: end(l.to) } : l)),
  };
}

export function addArea(g: Geography): Geography {
  if (g.areas.length >= 60) return g;
  const points = Array.from({ length: 6 }, (_, i): Point => near([50 + 10 * Math.cos((i * Math.PI) / 3), 50 + 15 * Math.sin((i * Math.PI) / 3)]));
  return { ...g, areas: [...g.areas, { id: freeId('a', g.areas), kind: 'wood', page: null, points, ...added }] };
}

export function addLine(g: Geography, kind: Line['kind']): Geography {
  if (g.lines.length >= 100) return g;
  return { ...g, lines: [...g.lines, { id: freeId('l', g.lines), kind, page: null, from: null, to: null, via: [[40, 50], [50, 46], [60, 50]], ...added }] };
}

// Later areas cover earlier ones
export const toFront = (g: Geography, id: string): Geography => ({ ...g, areas: [...g.areas.filter(a => a.id !== id), ...g.areas.filter(a => a.id === id)] });

// Ties an end of a line to a place, or leaves it free where it is
export function setEnd(g: Geography, id: string, end: 'from' | 'to', page: string | null): Geography {
  const line = g.lines.find(l => l.id === id);
  if (!line || line[end] === page || (page !== null && line[end === 'from' ? 'to' : 'from'] === page)) return g;
  let via = line.via;
  if (page === null) {
    const points = linePoints(g, line);
    via = end === 'from' ? [points[0], ...via] : [...via, points[points.length - 1]];
    if (via.length > 30) return g;
  } else if (line[end] === null) {
    via = end === 'from' ? via.slice(1) : via.slice(0, -1);
  }
  return setLine(g, id, { [end]: page, via });
}
