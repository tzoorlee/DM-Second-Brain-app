import type { Thing } from '../city/village';
import type { Point } from '../region/geography';
import { FURNITURE } from '../symbols/furniture';
import type { TopSymbol } from '../symbols/top';
import type { Craft, RoomKind } from './plan';

// Furnishes a room of a building the way it is used: seats at the tables, pews to the altar,
// beds with the head at a wall. From the room's own numbers and shape alone, so that a room
// joined with a secret one tells players nothing.

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

type Side = 'n' | 'e' | 's' | 'w';
const SIDES: Side[] = ['n', 'e', 's', 'w'];
const ANGLE: Record<Side, number> = { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 };

// Half the width and depth of each piece, as a share of its size
const EXTENT: Partial<Record<TopSymbol, [number, number]>> = {
  table: [0.94, 0.54], chair: [0.64, 0.94], bench: [0.99, 0.29], bed: [0.64, 0.99], chest: [0.94, 0.64], wardrobe: [0.99, 0.54],
  barrel: [0.97, 0.97], crate: [0.94, 0.94], sack: [0.9, 0.94], shelves: [0.99, 0.34], hearth: [0.99, 0.64], oven: [0.94, 0.99],
  counter: [0.99, 0.29], bar: [0.99, 0.99], anvil: [0.94, 0.34], forge: [0.99, 0.74], workbench: [0.99, 0.44], 'potters-wheel': [0.97, 0.97],
  kiln: [0.97, 1], loom: [0.99, 0.64], altar: [0.99, 0.49], pew: [0.99, 0.38], statue: [0.84, 0.84], pillar: [0.94, 0.94], rug: [0.99, 0.64],
  desk: [0.99, 0.54], bookcase: [0.99, 0.34], 'weapon-rack': [0.99, 1], stall: [1, 1], hay: [1, 0.94], cart: [1, 0.98],
};
// Not before a window
const TALL: readonly TopSymbol[] = ['wardrobe', 'shelves', 'bookcase', 'hearth', 'oven', 'forge', 'kiln'];

const sizeOf = (id: TopSymbol) => FURNITURE[id as keyof typeof FURNITURE]?.size ?? 26;
const half = ({ kind, size, angle }: Pick<Thing, 'kind' | 'size' | 'angle'>): [number, number] => {
  const [a, b] = EXTENT[kind as TopSymbol] ?? [1, 1];
  return Math.abs(Math.sin(angle)) > 0.5 ? [b * size, a * size] : [a * size, b * size];
};

// The floor a piece covers
export function footprint(t: Pick<Thing, 'kind' | 'at' | 'size' | 'angle'>): Rect {
  const [hx, hy] = half(t);
  return { x0: t.at[0] - hx, y0: t.at[1] - hy, x1: t.at[0] + hx, y1: t.at[1] + hy };
}

const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);
const hit = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

// The floor some rectangles cover, as the largest rectangle in it, then the largest in the
// rest: the same however it was cut
export function partsOf(rects: Rect[]): Rect[] {
  const marks = (of: (r: Rect) => number[]) => {
    const all = rects.flatMap(of).sort((a, b) => a - b);
    return all.filter((n, i) => i === 0 || n - all[i - 1] > 0.5);
  };
  const [xs, ys] = [marks(r => [r.x0, r.x1]), marks(r => [r.y0, r.y1])];
  const open = xs.slice(1).map((x, i) => ys.slice(1).map((y, j) => {
    const [cx, cy] = [(x + xs[i]) / 2, (y + ys[j]) / 2];
    return rects.some(r => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
  }));
  const out: Rect[] = [];
  for (;;) {
    let best: { i0: number; i1: number; j0: number; j1: number; area: number } | null = null;
    for (let i0 = 0; i0 < open.length; i0++)
      for (let j0 = 0; j0 < ys.length - 1; j0++)
        for (let i1 = i0, most = ys.length - 1; i1 < open.length; i1++) {
          let j = j0;
          while (j < most && open[i1][j]) j++;
          most = j;
          if (j === j0) break;
          const size = (xs[i1 + 1] - xs[i0]) * (ys[j] - ys[j0]);
          if (!best || size > best.area + 1) best = { i0, i1, j0, j1: j, area: size };
        }
    if (!best) return out;
    for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j < best.j1; j++) open[i][j] = false;
    out.push({ x0: xs[best.i0], y0: ys[best.j0], x1: xs[best.i1 + 1], y1: ys[best.j1] });
  }
}

export interface Around {
  doors: { at: Point; angle: number; street: boolean }[];
  stairs: Rect[];
  windows: { at: Point; angle: number }[];
  // A point is in the building
  building: (p: Point) => boolean;
}

// `parts`: the room's floor, from partsOf
export function arrange(kind: RoomKind, craft: Craft | null, parts: Rect[], around: Around, r: () => number): Thing[] {
  const things: Thing[] = [];
  const taken: Rect[] = [
    ...around.stairs.map(s => ({ x0: s.x0 - 10, y0: s.y0 - 10, x1: s.x1 + 10, y1: s.y1 + 10 })),
    ...around.doors.map(({ at: [x, y], angle }) => (Math.abs(Math.sin(angle)) > 0.5 ? { x0: x - 46, y0: y - 27, x1: x + 46, y1: y + 27 } : { x0: x - 27, y0: y - 46, x1: x + 27, y1: y + 46 })),
  ];
  const light = around.windows.map(({ at: [x, y] }) => ({ x0: x - 22, y0: y - 22, x1: x + 22, y1: y + 22 }));
  const own = ([x, y]: Point) => parts.some(q => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1);

  // One rectangle of the room, in from its walls
  const inPart = (part: Rect) => {
    // Samples just past each side: a room, the street, or more of this room
    const past = (s: Side, t: number): Point => {
      const [x, y] = [part.x0 + (part.x1 - part.x0) * t, part.y0 + (part.y1 - part.y0) * t];
      return s === 'n' ? [x, part.y0 - 2] : s === 's' ? [x, part.y1 + 2] : s === 'w' ? [part.x0 - 2, y] : [part.x1 + 2, y];
    };
    const inset = (s: Side) => (Array.from({ length: 24 }, (_, i) => (i + 0.5) / 24).some(t => !around.building(past(s, t))) ? 14 : 8);
    const q: Rect = { x0: part.x0 + inset('w'), y0: part.y0 + inset('n'), x1: part.x1 - inset('e'), y1: part.y1 - inset('s') };
    const [w, h] = [q.x1 - q.x0, q.y1 - q.y0];
    const wide = w >= h;
    const [long, short] = wide ? [w, h] : [h, w];
    const length = (s: Side) => (s === 'n' || s === 's' ? w : h);
    // `t` along a wall, `d` away from it
    const from = (s: Side, t: number, d: number): Point => (s === 'n' ? [q.x0 + t, q.y0 + d] : s === 's' ? [q.x1 - t, q.y1 - d] : s === 'e' ? [q.x1 - d, q.y0 + t] : [q.x0 + d, q.y1 - t]);
    const walled = (s: Side, t: number) => {
      const p = from(s, t, 0);
      return !own(s === 'n' ? [p[0], part.y0 - 2] : s === 's' ? [p[0], part.y1 + 2] : s === 'w' ? [part.x0 - 2, p[1]] : [part.x1 + 2, p[1]]);
    };
    const some = [...SIDES.slice(Math.floor(r() * 4)), ...SIDES].filter((s, i, all) => all.indexOf(s) === i);
    const doors = around.doors.filter(d => d.at[0] >= part.x0 - 2 && d.at[0] <= part.x1 + 2 && d.at[1] >= part.y0 - 2 && d.at[1] <= part.y1 + 2);

    const thing = (id: TopSymbol, at: Point, angle: number, size = sizeOf(id)): Thing => ({ kind: id, at, size, angle });
    const fits = (t: Thing, gap = 4) => {
      // Scaled down to nothing by a very narrow room
      if (t.size < 8) return false;
      const b = footprint(t);
      if (b.x0 < q.x0 - 0.5 || b.y0 < q.y0 - 0.5 || b.x1 > q.x1 + 0.5 || b.y1 > q.y1 + 0.5) return false;
      const wider = { x0: b.x0 - gap, y0: b.y0 - gap, x1: b.x1 + gap, y1: b.y1 + gap };
      return !taken.some(o => hit(wider, o)) && !(TALL.includes(t.kind as TopSymbol) && light.some(o => hit(b, o)));
    };
    // All of them or none: they belong together
    const put = (...set: Thing[]) => {
      if (!set.every(t => fits(t))) return false;
      things.push(...set);
      taken.push(...set.map(footprint));
      return true;
    };
    // Against a wall, `d` off it
    const against = (id: TopSymbol, s: Side, t: number, size = sizeOf(id), d = 0): Thing => thing(id, from(s, t, d + (EXTENT[id]?.[1] ?? 1) * size), ANGLE[s], size);
    const PLACES = [0.5, 0.3, 0.7, 0.18, 0.82, 0.4, 0.6, 0.08, 0.92];
    // The first free place on the walls, middle first, with what goes with it
    const onWall = (id: TopSymbol, { sides = some, size = sizeOf(id), places = PLACES, with: more = () => [] as Thing[] }: { sides?: Side[]; size?: number; places?: number[]; with?: (s: Side, t: number) => Thing[] } = {}): Side | null => {
      const e = (EXTENT[id]?.[0] ?? 1) * size;
      for (const f of places)
        for (const s of sides) {
          const t = e + f * (length(s) - 2 * e);
          if (length(s) < 2 * e || !walled(s, t - e + 1) || !walled(s, t) || !walled(s, t + e - 1)) continue;
          if (put(against(id, s, t, size), ...more(s, t))) return s;
        }
      return null;
    };
    const several = (id: TopSymbol, n: number, o: Parameters<typeof onWall>[1] = {}) => {
      let k = 0;
      while (k < n && onWall(id, o)) k++;
      return k;
    };
    // Side by side along a wall, evenly, as many as there is place for
    const row = (id: TopSymbol, s: Side, pitch: number, most: number, size = sizeOf(id), more: (t: number) => Thing[] = () => []) => {
      const e = (EXTENT[id]?.[0] ?? 1) * size;
      const n = Math.min(most, Math.floor((length(s) - 2 * e) / pitch) + 1);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const t = length(s) / 2 + (i - (n - 1) / 2) * pitch;
        if (walled(s, t) && (put(against(id, s, t, size), ...more(t)) || put(against(id, s, t, size)))) k++;
      }
      return k;
    };
    const corners = (id: TopSymbol, n: number, size = sizeOf(id)) => {
      const first = Math.floor(r() * 4);
      let left = n;
      for (let k = 0; k < 4 && left > 0; k++) {
        const s = SIDES[(first + k) % 4];
        const e = (EXTENT[id]?.[0] ?? 1) * size;
        if (walled(s, 2) && put(against(id, s, e, size))) left--;
      }
    };
    // A table with its seats, the long way along the room or not
    const seated = (at: Point, along: boolean, size = sizeOf('table'), seats = 2): Thing[] => {
      const a = along ? 0 : Math.PI / 2;
      const local = (x: number, y: number): Point => (along ? [at[0] + x, at[1] + y] : [at[0] - y, at[1] + x]);
      const off = 0.54 * size + 12;
      const chairs = Array.from({ length: seats }, (_, i) => ((i + 0.5) / seats - 0.5) * 1.7 * size).flatMap(x => [thing('chair', local(x, -off), a), thing('chair', local(x, off), a + Math.PI)]);
      return [thing('table', at, a, size), ...chairs];
    };
    const centre: Point = [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2];
    const spots = (): Point[] => [[0.5, 0.5], [0.35, 0.5], [0.65, 0.5], [0.5, 0.35], [0.5, 0.65], [0.3, 0.35], [0.7, 0.65], [0.7, 0.35], [0.3, 0.65], [0.2, 0.5], [0.8, 0.5]].map(([x, y]) => [q.x0 + w * x, q.y0 + h * y]);
    const middle = (make: (at: Point, along: boolean) => Thing[]) => [wide, !wide].some(along => spots().some(at => put(...make(at, along))));
    // Over the floor, in rows
    const grid = (pitch: [number, number], margin: number, most: number, make: (at: Point) => Thing[]) => {
      const [pl, ps] = pitch;
      const [nl, ns] = [Math.floor((long - 2 * margin) / pl), Math.floor((short - 2 * margin) / ps)];
      let k = 0;
      for (let j = 0; j < ns; j++)
        for (let i = 0; i < nl && k < most; i++) {
          const [u, v] = [(i - (nl - 1) / 2) * ((long - 2 * margin) / nl), (j - (ns - 1) / 2) * ((short - 2 * margin) / ns)];
          if (put(...make(wide ? [centre[0] + u, centre[1] + v] : [centre[0] + v, centre[1] + u]))) k++;
        }
      return k;
    };
    // Under a table or a desk and its seats, and nothing else: laid last, it takes no room
    const rug = (at: Point = centre, size = Math.min(55, short * 0.28), along = wide) => {
      if (size < 8) return;
      const t = thing('rug', at, along ? 0 : Math.PI / 2, size);
      const b = footprint(t);
      if (b.x0 >= q.x0 && b.x1 <= q.x1 && b.y0 >= q.y0 && b.y1 <= q.y1 && !around.stairs.some(s => hit(b, s)) && !things.some(o => !['table', 'desk', 'chair'].includes(o.kind) && hit(b, footprint(o)))) things.unshift(t);
    };
    const longSides: Side[] = wide ? ['n', 's'] : ['w', 'e'];
    const shortSides: Side[] = wide ? ['w', 'e'] : ['n', 's'];
    const metres = area(part) / 2500;
    return { q, w, h, wide, long, short, length, from, some, doors, thing, fits, put, against, onWall, several, row, corners, seated, centre, middle, grid, rug, longSides, shortSides, metres };
  };

  const main = inPart(parts[0]);
  const { long, short, length, from, some, doors, thing, put, against, onWall, several, row, corners, seated, middle, grid, rug, longSides, shortSides, metres, wide } = main;

  // A worship room: the altar at the end away from the door, pews in rows before it
  const worship = () => {
    const far = (s: Side) => {
      const p = from(s, length(s) / 2, 0);
      return doors.reduce((d, o) => Math.min(d, Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) + (o.street ? 0 : 60)), 1e6);
    };
    const size = Math.min(sizeOf('altar'), short * 0.2);
    for (const s of [...shortSides, ...longSides].sort((a, b) => Number(longSides.includes(a)) - Number(longSides.includes(b)) || far(b) - far(a))) {
      const t = length(s) / 2;
      if (!put(against('altar', s, t, size, 14))) continue;
      for (const k of [-1, 1]) put(against('statue', s, t + k * (size + 34), Math.min(20, size * 0.7)));
      const deep = length(s === 'n' || s === 's' ? 'e' : 'n');
      const across = length(s);
      const pillars = across > 420;
      const room = across - (pillars ? 130 : 24);
      const aisle = 56;
      const two = room > 2 * 60 + aisle;
      const pew = Math.min(sizeOf('pew') * 1.3, two ? (room - aisle) / 4 : room / 2 - 2);
      const start = 14 + size + 62;
      const n = Math.min(10, Math.floor((deep - start - 44) / 46) + 1);
      for (let i = 0; i < n; i++) {
        const d = start + i * 46;
        for (const k of two ? [-1, 1] : [0]) put(thing('pew', from(s, t + k * (aisle / 2 + pew), d), ANGLE[s], pew));
      }
      if (pillars) {
        const m = Math.max(2, Math.floor((deep - 120) / 130) + 1);
        for (let i = 0; i < m; i++) {
          const pair = [34, across - 34].map(u => thing('pillar', from(s, u, 60 + (i / (m - 1)) * (deep - 120)), 0));
          put(...pair);
        }
      }
      return;
    }
  };
  const beds = (n: number, sides: Side[]) => {
    let left = n;
    for (const s of sides) {
      if (left <= 0) break;
      const chest = (t: number) => [thing('chest', from(s, t, 2 * 0.99 * sizeOf('bed') + 14), ANGLE[s] + Math.PI, 14)];
      left -= row('bed', s, 84, left, sizeOf('bed'), chest);
    }
    while (left > 0 && onWall('bed')) left--;
    return n - left;
  };
  const deskWithChair = (at: Point, along: boolean) => [thing('desk', at, along ? Math.PI : -Math.PI / 2), along ? thing('chair', [at[0], at[1] - 30], 0) : thing('chair', [at[0] + 30, at[1]], Math.PI / 2)];
  const tableAt = (at: Point, along: boolean) => seated(at, along);
  const goods = (pieces: TopSymbol[]) => {
    const wallsFirst = [...longSides, ...shortSides];
    pieces.forEach((id, i) => row(id, wallsFirst[(i + Math.floor(r() * 2)) % 4], 2 * sizeOf(id) + 5, Math.max(2, Math.min(7, Math.floor(metres / 6)))));
    // A large store is not left empty in the middle
    if (metres > 34) grid([190, 170], 80, 6, ([x, y]) => [[-17, -17], [17, -17], [-17, 17]].map(([a, b]) => thing(pieces[0], [x + a, y + b], 0)));
  };

  switch (kind) {
    case 'common-room': {
      const usual = Math.max(40, Math.min(65, short * 0.22));
      // The bar closes a corner, barrels behind it: a smaller one where the usual doesn't fit
      const at: [Side, number][] = [['w', 0], ['n', Math.PI / 2], ['e', Math.PI], ['s', -Math.PI / 2]];
      const first = Math.floor(r() * 4);
      const bar = (size: number) =>
        [0, 1, 2, 3].some(k => {
          const [s, angle] = at[(first + k) % 4];
          if (!put(thing('bar', from(s, size, size), angle, size))) return false;
          const barrel = Math.min(16, size * 0.27);
          things.push(thing('barrel', from(s, barrel + 2, barrel + 2), 0, barrel), thing('barrel', from(s, 3 * barrel + 6, barrel + 2), 0, barrel));
          return true;
        });
      if (![usual, 50, 40].some(size => size <= usual && bar(size))) onWall('counter');
      onWall('hearth', { sides: [...shortSides, ...longSides] });
      if (!grid([122, 116], 22, 14, p => seated(p, wide))) middle(tableAt);
      corners('barrel', 1);
      several('bench', metres > 60 ? 2 : 1);
      break;
    }
    case 'hall': {
      onWall('hearth', { sides: longSides });
      const size = sizeOf('table');
      const most = Math.max(1, Math.min(4, Math.floor((long - 220) / (1.88 * size))));
      const tables = (n: number) => (at: Point, along: boolean) =>
        Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 1.88 * size).flatMap(d => seated(along ? [at[0] + d, at[1]] : [at[0], at[1] + d], along));
      let n = most;
      while (n > 0 && !middle(tables(n))) n--;
      if (metres > 70 && short > 420) {
        const m = Math.max(2, Math.floor((long - 160) / 160) + 1);
        for (let i = 0; i < m; i++) put(...[70, short - 70].map(v => thing('pillar', from(longSides[0], 80 + (i / (m - 1)) * (long - 160), v), 0)));
      }
      several('bench', metres > 40 ? 3 : 1);
      corners('statue', metres > 30 ? 2 : 1);
      onWall('chest');
      // A long table would hide it
      if (n < 2) rug(main.centre, Math.min(80, short * 0.3));
      break;
    }
    case 'kitchen': {
      // The oven by the hearth
      const beside = (s: Side, t: number) => [against('oven', s, t + 2 * 38 + 4)];
      if (!onWall('hearth', { with: beside }) && onWall('hearth')) onWall('oven');
      middle((p, along) => [thing('table', p, along ? 0 : Math.PI / 2)]);
      onWall('shelves');
      corners('barrel', 2);
      corners('sack', 1);
      break;
    }
    case 'bedroom': {
      const many = metres < 14 ? 1 : metres < 40 ? 2 : Math.min(5, Math.floor(metres / 13));
      if (many < 3) {
        const chest = (s: Side, t: number) => [thing('chest', from(s, t, 2 * 0.99 * sizeOf('bed') + 14), ANGLE[s] + Math.PI, 14)];
        for (let k = 0; k < many; k++) if (!onWall('bed', { places: many === 1 ? [0.5, 0.2, 0.8, 0.05, 0.95] : [0.25, 0.75, 0.05, 0.95, 0.5], with: chest })) onWall('bed', { places: [0.5, 0.2, 0.8, 0, 1, 0.35, 0.65] });
      } else beds(many, longSides);
      onWall('wardrobe');
      if (metres > 18) middle(deskWithChair);
      if (metres > 24) onWall('bookcase');
      if (metres > 32) several('bench', 2);
      if (many > 2) onWall('wardrobe');
      if (metres > 9) rug();
      break;
    }
    case 'barracks':
      beds(Math.min(12, Math.max(2, Math.floor(metres / 6))), longSides);
      onWall('weapon-rack', { sides: [...shortSides, ...longSides] });
      middle(tableAt);
      break;
    case 'nave':
    case 'chapel':
      worship();
      break;
    case 'library':
      for (const s of some) row('bookcase', s, 82, 8);
      if (!grid([190, 150], 60, 4, p => deskWithChair(p, wide))) middle(deskWithChair);
      break;
    case 'study':
      middle(deskWithChair);
      several('bookcase', metres > 12 ? 3 : 1);
      onWall('chest');
      if (metres > 25) onWall('wardrobe');
      rug();
      break;
    case 'cellar':
      goods(['barrel', 'crate']);
      onWall('shelves');
      corners('sack', 1);
      break;
    case 'storeroom':
      goods(['crate', 'sack']);
      onWall('shelves');
      corners('barrel', 1);
      break;
    case 'shop-floor': {
      // The keeper between the counter and the shelves
      const away = [...some].sort((a, b) => Number(doors.some(d => d.street && Math.hypot(...(from(a, length(a) / 2, 0).map((n, i) => n - d.at[i]) as [number, number])) < 200)) - Number(doors.some(d => d.street && Math.hypot(...(from(b, length(b) / 2, 0).map((n, i) => n - d.at[i]) as [number, number])) < 200)));
      const size = Math.min(sizeOf('counter'), short * 0.3);
      const done = away.some(s => [0.5, 0.35, 0.65].some(f => put(against('counter', s, length(s) * f, size, 78)) && (onWall('shelves', { sides: [s] }), true)));
      if (!done) middle((p, along) => [thing('counter', p, along ? 0 : Math.PI / 2, size)]);
      several('shelves', metres > 25 ? 3 : 2);
      corners('crate', 2);
      corners('barrel', 1);
      break;
    }
    case 'workshop': {
      // What is used with the fire, before it
      const before = (id: TopSymbol, d: number) => (s: Side, t: number) => [thing(id, from(s, t, d), ANGLE[s])];
      switch (craft ?? 'other') {
        case 'smith':
        case 'farrier':
          if (!onWall('forge', { with: before('anvil', 104) }) && onWall('forge')) middle(p => [thing('anvil', p, 0)]);
          onWall('workbench');
          if (craft === 'smith') onWall('weapon-rack');
          else onWall('stall');
          corners(craft === 'smith' ? 'barrel' : 'hay', 2);
          break;
        case 'carpenter':
          middle((p, along) => [thing('workbench', p, along ? 0 : Math.PI / 2)]);
          onWall('workbench');
          onWall('shelves');
          corners('crate', 3);
          break;
        case 'potter':
          corners('kiln', 1);
          if (!grid([110, 110], 70, 3, p => [thing('potters-wheel', p, 0)])) middle(p => [thing('potters-wheel', p, 0)]);
          several('shelves', 2);
          break;
        case 'weaver':
          if (!grid([130, 110], 50, 4, p => [thing('loom', p, wide ? 0 : Math.PI / 2)])) middle((p, along) => [thing('loom', p, along ? 0 : Math.PI / 2)]);
          onWall('shelves');
          corners('sack', 3);
          break;
        case 'baker':
          if (!onWall('oven', { with: (s, t) => [against('oven', s, t + 68)] })) onWall('oven');
          middle((p, along) => [thing('table', p, along ? 0 : Math.PI / 2)]);
          onWall('shelves');
          corners('sack', 3);
          break;
        case 'tanner':
          row('barrel', longSides[0], 40, 5);
          middle((p, along) => [thing('table', p, along ? 0 : Math.PI / 2)]);
          onWall('workbench');
          break;
        default:
          onWall('workbench');
          middle((p, along) => [thing('table', p, along ? 0 : Math.PI / 2)]);
          onWall('shelves');
          corners('crate', 2);
      }
      break;
    }
    case 'stable':
      row('stall', longSides[0], 112, Math.max(1, Math.floor(metres / 8)));
      if (short > 330) row('stall', longSides[1], 112, 4);
      corners('hay', 2);
      if (metres > 25) middle((p, along) => [thing('cart', p, along ? 0 : Math.PI / 2)]);
      break;
    case 'yard':
      middle(p => [thing('well', p, 0)]);
      onWall('cart');
      corners('hay', 1);
      corners('barrel', 1);
      break;
    case 'guard-room':
      onWall('weapon-rack');
      middle(tableAt);
      if (metres > 14) several('bed', metres > 30 ? 3 : 1);
      onWall('chest');
      break;
    case 'armoury':
      for (const s of longSides) row('weapon-rack', s, 78, 5);
      corners('chest', 2);
      corners('crate', 1);
      break;
    case 'cell':
      corners('hay', 1);
      onWall('bench', { size: Math.min(35, short * 0.4) });
      if (metres > 12) corners('sack', 1);
      break;
    case 'privy':
      several('bench', metres > 12 ? 3 : 1, { size: Math.min(35, short * 0.45) });
      if (metres > 12) corners('barrel', 1);
      break;
    case 'corridor': {
      several('bench', metres > 25 ? 3 : 1);
      onWall('chest');
      if (metres > 25) corners('statue', 2);
      const n = Math.max(1, Math.min(4, Math.floor(long / 260)));
      const size = Math.min(55, short * 0.3);
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * long;
        rug(wide ? [main.centre[0] + u, main.centre[1]] : [main.centre[0], main.centre[1] + u], size);
      }
      break;
    }
    case 'stairs':
      onWall('chest');
      corners('barrel', 1);
      break;
  }

  // Doors and windows may leave little wall: whatever fits, rather than a bare room
  const spare: TopSymbol = kind === 'stable' ? 'hay' : ['cellar', 'storeroom', 'kitchen', 'workshop', 'shop-floor', 'yard', 'cell'].includes(kind) ? 'crate' : 'chest';
  for (let n = things.filter(t => t.kind !== 'rug').length; n < 3 && metres > 10; n++) if (!onWall(spare)) corners(spare, 1);

  // The rest of a room that isn't a plain rectangle
  for (const part of parts.slice(1)) {
    if (area(part) < 3 * 2500) continue;
    const rest = inPart(part);
    const [wall, corner]: [TopSymbol, TopSymbol] = ['kitchen', 'cellar', 'storeroom', 'workshop', 'shop-floor', 'stable', 'yard'].includes(kind) ? ['crate', 'barrel'] : ['nave', 'chapel'].includes(kind) ? ['bench', 'statue'] : ['bench', 'chest'];
    rest.several(wall, rest.metres > 10 ? 2 : 1);
    rest.corners(corner, 1);
  }
  return things;
}
