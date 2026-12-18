import type { Thing } from '../city/village';
import type { Point } from '../region/geography';
import { FURNITURE } from '../symbols/furniture';
import type { TopSymbol } from '../symbols/top';
import type { DungeonRoomKind } from './plan';

// Furnishes a built room the way its kind is used: pillars in rows, graves aligned, the altar
// in the middle. From the room's own numbers, clear of its openings.

export interface RoomShape {
  rect: Point[];
  round: boolean;
}

const sizeOf = (id: TopSymbol) => FURNITURE[id as keyof typeof FURNITURE]?.size ?? 16;

export function arrange(kind: DungeonRoomKind, { rect, round }: RoomShape, clear: Point[], r: () => number): { things: Thing[]; water: Point[] | null } {
  const [[x0, y0], , [x1, y1]] = rect;
  const [w, h] = [x1 - x0, y1 - y0];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const wide = w >= h;
  const [long, short] = [Math.max(w, h), Math.min(w, h)];
  // Along the room, then across it, from its middle
  const at = (u: number, v: number): Point => (wide ? [cx + u, cy + v] : [cx + v, cy + u]);
  const turn = wide ? 0 : Math.PI / 2;
  const things: Thing[] = [];
  const placed = clear.map(p => ({ at: p, r: 30 }));

  const fits = (p: Point, size: number) => {
    const edge = size * 0.6 + 3;
    const within = round ? Math.hypot(p[0] - cx, p[1] - cy) < short / 2 - edge : p[0] > x0 + edge && p[0] < x1 - edge && p[1] > y0 + edge && p[1] < y1 - edge;
    return within && placed.every(o => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) > (o.r + size) * 0.75);
  };
  const add = (id: TopSymbol, p: Point, size: number, angle: number) => {
    things.push({ kind: id, at: p, size, angle });
    placed.push({ at: p, r: size });
  };
  const put = (id: TopSymbol, p: Point, angle = 0, size = sizeOf(id)) => {
    if (!fits(p, size)) return false;
    add(id, p, size, angle);
    return true;
  };
  // The first of some spots where it fits, from one of the room's own
  const oneOf = (id: TopSymbol, spots: { p: Point; angle?: number }[], n: number) => {
    const first = Math.floor(r() * spots.length);
    for (let k = 0, left = n; k < spots.length && left > 0; k++) {
      const s = spots[(first + k) % spots.length];
      if (put(id, s.p, s.angle)) left--;
    }
  };
  // Two facing rows, a pair at a time, so that they stay equal
  const rows = (id: TopSymbol, gap: number, inset: number, angle = turn) => {
    const size = sizeOf(id);
    const length = long - 2 * inset;
    const n = Math.max(2, Math.floor(length / gap) + 1);
    const v = short / 2 - inset;
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1) - 0.5) * length;
      const pair = [at(u, -v), at(u, v)];
      if (2 * v > size * 1.6 && pair.every(p => fits(p, size))) pair.forEach(p => add(id, p, size, angle));
    }
  };
  const row = (id: TopSymbol, gap: number, inset: number, angle = turn) => {
    const length = long - 2 * inset;
    const n = Math.max(1, Math.floor(length / gap) + 1);
    for (let i = 0; i < n; i++) put(id, at(n > 1 ? (i / (n - 1) - 0.5) * length : 0, 0), angle);
  };
  const ring = (id: TopSymbol, n: number, f: number) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 2 * Math.PI;
      put(id, [cx + (Math.cos(a) * w * f) / 2, cy + (Math.sin(a) * h * f) / 2]);
    }
  };
  const corners = (id: TopSymbol, n: number) => {
    const inset = sizeOf(id) * 0.6 + 10;
    const d = round ? (short / 2 - inset) * Math.SQRT1_2 : 0;
    oneOf(id, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({ p: round ? [cx + sx * d, cy + sy * d] : [cx + sx * (w / 2 - inset), cy + sy * (h / 2 - inset)] })), n);
  };
  const walls = (id: TopSymbol, n: number) => {
    const inset = sizeOf(id) * 0.6 + 8;
    oneOf(id, [0.5, 0.25, 0.75, 0.37, 0.63].flatMap(t => [
      { p: [x0 + w * t, y0 + inset] as Point, angle: 0 },
      { p: [x1 - inset, y0 + h * t] as Point, angle: Math.PI / 2 },
      { p: [x0 + w * t, y1 - inset] as Point, angle: Math.PI },
      { p: [x0 + inset, y0 + h * t] as Point, angle: -Math.PI / 2 },
    ]), n);
  };
  const middle = (id: TopSymbol, angle = turn, size = sizeOf(id)) => [0, 0.15, -0.15, 0.28, -0.28].some(f => put(id, at(long * f, 0), angle, size));
  // Under everything: it takes no room
  const rug = () => things.unshift({ kind: 'rug', at: [cx, cy], size: Math.min(75, short * 0.3), angle: turn });
  // As many as the room's size asks
  const per = (metres: number, least = 1) => Math.max(least, Math.min(10, Math.floor((w * h) / 2500 / metres)));
  let water: Point[] | null = null;
  const pool = (f: number, wave: number) => {
    const bend = r() * 2 * Math.PI;
    // Off the ways down, which stand near the walls
    const most = clear.reduce((d, p) => Math.min(d, Math.hypot(p[0] - cx, p[1] - cy) - 45), (short / 2) * f);
    const radius = Math.max(24, most);
    water = Array.from({ length: 40 }, (_, k): Point => {
      const a = (k / 40) * 2 * Math.PI;
      const d = radius * (1 - wave + wave * Math.sin(2 * a + bend) * 0.6 + wave * Math.sin(3 * a - bend) * 0.4);
      return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
    });
    placed.push({ at: [cx, cy], r: radius * 1.25 });
  };

  switch (kind) {
    case 'entrance':
      middle('steps', 0);
      ring('brazier', 4, 0.68);
      break;
    case 'hall':
      rug();
      rows('pillar', 95, 44);
      walls('statue', 1);
      break;
    case 'chamber':
      middle('table');
      walls('chest', 1);
      corners('barrel', 2);
      break;
    case 'crypt':
      if (short > 210) rows('sarcophagus', 95, 58);
      else row('sarcophagus', 95, 50);
      if (!things.length) middle('sarcophagus');
      corners('bones', 1);
      break;
    case 'tomb':
      middle('sarcophagus', 0, 38);
      ring('brazier', 4, 0.7);
      break;
    case 'shrine':
      put('altar', [cx, cy], 0);
      ring('pillar', 8, 0.76);
      break;
    case 'guard-post':
      if (middle('table')) {
        const t = things[things.length - 1].at;
        for (const s of [-1, 1]) put('chair', wide ? [t[0], t[1] + s * 42] : [t[0] + s * 42, t[1]], wide ? (s < 0 ? 0 : Math.PI) : s < 0 ? -Math.PI / 2 : Math.PI / 2, 12);
      }
      walls('weapon-rack', 1);
      corners('brazier', 2);
      break;
    case 'barracks':
      rows('bedroll', 62, 36);
      middle('table');
      walls('chest', 1);
      break;
    case 'cell':
      walls('chains', 2);
      corners('hay', 1);
      corners('bones', 1);
      break;
    case 'storeroom':
      rows('crate', 46, 26);
      middle('sack');
      corners('barrel', 2);
      break;
    case 'armoury':
      walls('weapon-rack', per(4, 2));
      corners('chest', 2);
      middle('table');
      break;
    case 'treasury':
      middle('statue');
      rows('chest', 72, 30);
      break;
    case 'throne-room': {
      const end = r() < 0.5 ? -1 : 1;
      rug();
      put('throne', at(end * (long / 2 - 34), 0), wide ? (end < 0 ? -Math.PI / 2 : Math.PI / 2) : end < 0 ? 0 : Math.PI);
      for (const s of [-1, 1]) put('brazier', at(end * (long / 2 - 34), s * 52));
      rows('pillar', 95, 44);
      break;
    }
    case 'cistern':
      pool(0.62, 0);
      ring('pillar', 8, 0.84);
      break;
    case 'lake':
      pool(0.7, 0.16);
      corners('stalagmite', 3);
      break;
    case 'lair':
    case 'camp':
      middle('campfire', 0);
      ring('bedroll', Math.min(6, per(8, 3)), 0.6);
      corners(kind === 'lair' ? 'bones' : 'crate', 2);
      break;
    case 'collapsed': {
      // Fallen from one corner
      const [sx, sy] = [r() < 0.5 ? -1 : 1, r() < 0.5 ? -1 : 1];
      for (let k = 0; k < per(5, 5); k++) {
        const size = 17 + r() * 20;
        const [u, v] = [r() ** 1.6, r() ** 1.6];
        put('rubble', [cx + sx * (w / 2 - size - 6 - u * (w - 2 * size - 12)), cy + sy * (h / 2 - size - 6 - v * (h - 2 * size - 12))], r() * 2 * Math.PI, size);
      }
      if (!things.length) middle('rubble', 0);
      corners('bones', 1);
      break;
    }
    case 'cavern':
      corners('stalagmite', 4);
      walls('stalagmite', per(10));
      break;
    case 'fungus':
      walls('fungus', per(5, 2));
      corners('fungus', 3);
      break;
    case 'nest':
      middle('nest', 0);
      corners('bones', 2);
      break;
    case 'dig':
// The cart stands on its rails
      if (middle('rails')) add('mine-cart', things[things.length - 1].at, sizeOf('mine-cart'), turn);
      walls('crystals', per(10));
      corners('prop', 2);
      break;
  }
  return { things, water };
}
