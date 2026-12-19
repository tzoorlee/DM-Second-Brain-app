import type { Point } from '../region/geography';
import type { TopSymbol } from '../symbols/top';
import { clip, curve, dist, inside, lerp, random } from './geometry';
import type { Surrounding, SurroundingKind } from './plan';
import type { Thing } from './village';

// The land around a village or a city: a shape around the point the DM placed, and what
// stands in it. Never moved: where it would cover a house, a street or a road, its marks
// are not drawn, and houses and roads are drawn over it.

export interface Land {
  id: string;
  kind: SurroundingKind;
  poly: Point[];
  parts: { poly: Point[]; tone: number }[];
  marks: { at: Point; size: number; angle: number; tone: number }[];
  things: Thing[];
  // Docks with no water near their point
  dry: boolean;
  // The way its furrows run
  way: Point;
}

export interface LandContext {
  at: (x: number, y: number) => Point;
  // Something of the town stands there
  busy: (p: Point, margin: number) => boolean;
  wet: (p: Point) => boolean;
  // The nearest shore: where it is, the way to the water, how far a pier may go out
  shore: (p: Point) => { at: Point; dir: Point; reach: number } | null;
  // The same on the river alone
  stream: (p: Point) => { at: Point; dir: Point; reach: number } | null;
  seed: number;
}

// How far from the river a mill still is a water mill
const MILL_REACH = 200;
export const LAND_RADIUS = { small: 60, large: 130 };

function blob(c: Point, R: number, turn: number, r: () => number): Point[] {
  return Array.from({ length: 14 }, (_, k): Point => {
    const a = (k / 14) * Math.PI * 2;
    const rr = R * (0.85 + r() * 0.15);
    const [x, y] = [Math.cos(a) * rr * 1.2, Math.sin(a) * rr * 0.85];
    return [c[0] + x * Math.cos(turn) - y * Math.sin(turn), c[1] + x * Math.sin(turn) + y * Math.cos(turn)];
  });
}

// Points on a grid turned by `turn`, inside the shape
function grid(poly: Point[], c: Point, R: number, step: [number, number], turn: number, r: () => number, jitter = 0): Point[] {
  const out: Point[] = [];
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (let u = -R * 1.3; u <= R * 1.3; u += step[0]) {
    for (let v = -R * 1.3; v <= R * 1.3; v += step[1]) {
      const [du, dv] = [u + (r() - 0.5) * jitter, v + (r() - 0.5) * jitter];
      const p: Point = [c[0] + du * cos - dv * sin, c[1] + du * sin + dv * cos];
      if (inside(p, poly)) out.push(p);
    }
  }
  return out;
}

export function buildLand(surroundings: Surrounding[], ctx: LandContext): Land[] {
  return surroundings.map(s => {
    const r = random(ctx.seed, 'land', s.id, s.kind);
    let c = ctx.at(s.x, s.y);
    const R = LAND_RADIUS[s.size];
    const turn = r() * Math.PI;
    const poly = blob(c, R, turn, r);
    const land: Land = { id: s.id, kind: s.kind, poly, parts: [], marks: [], things: [], dry: false, way: [Math.cos(turn), Math.sin(turn)] };
    const mark = (points: Point[], size: number, margin: number, onWater = false) => {
      for (const p of points) if (!ctx.busy(p, margin) && (onWater || !ctx.wet(p))) land.marks.push({ at: p, size, angle: turn, tone: r() });
    };
    switch (s.kind) {
      case 'salt-pans':
        mark(grid(poly, c, R, [21, 21], turn, r), 8.5, 10);
        break;
      case 'fields': {
        const n: Point = [Math.cos(turn + Math.PI / 2), Math.sin(turn + Math.PI / 2)];
        const at = n[0] * c[0] + n[1] * c[1];
        for (let k = -R * 1.3; k < R * 1.3; k += 26) {
          const strip = clip(clip(poly, n, at + k + 26), [-n[0], -n[1]], -(at + k));
          if (strip.length > 2) land.parts.push({ poly: strip, tone: r() });
        }
        break;
      }
      case 'pasture':
        mark(grid(poly, c, R, [40, 40], turn, r, 30), 2.4, 4);
        break;
      case 'wood':
        mark(grid(poly, c, R, [15, 15], turn, r, 8), 17, 10);
        break;
      case 'vineyard':
        mark(grid(poly, c, R, [7, 13], turn, r), 2.2, 4);
        break;
      case 'orchard':
        mark(grid(poly, c, R, [20, 20], turn, r, 3), 6, 7);
        break;
      case 'marsh':
        for (let k = 0; k < 3; k++) {
          const p: Point = [c[0] + (r() - 0.5) * R, c[1] + (r() - 0.5) * R * 0.7];
          land.parts.push({ poly: blob(p, R * 0.18, r() * Math.PI, r), tone: r() });
        }
        mark(grid(poly, c, R, [15, 15], turn, r, 10), 4, 5);
        break;
      case 'docks': {
        // On the nearest shore, if it is near: like a gate on the wall
        const shore = ctx.shore(c);
        if (!shore || dist(shore.at, c) > R) {
          land.poly = [];
          land.dry = true;
          break;
        }
        const t = shore.dir;
        const across: Point = [-t[1], t[0]];
        c = shore.at;
        const quay = R * 0.7;
        land.poly = [
          [c[0] - across[0] * quay - t[0] * 9, c[1] - across[1] * quay - t[1] * 9],
          [c[0] + across[0] * quay - t[0] * 9, c[1] + across[1] * quay - t[1] * 9],
          [c[0] + across[0] * quay + t[0] * 9, c[1] + across[1] * quay + t[1] * 9],
          [c[0] - across[0] * quay + t[0] * 9, c[1] - across[1] * quay + t[1] * 9],
        ];
        for (let k = -1; k <= 1; k++) {
          const base: Point = [c[0] + across[0] * k * quay * 0.6, c[1] + across[1] * k * quay * 0.6];
          const len = Math.min(45 + r() * 35, shore.reach);
          const end: Point = [base[0] + t[0] * len, base[1] + t[1] * len];
          land.parts.push({ poly: [[base[0] - across[0] * 5, base[1] - across[1] * 5], [base[0] + across[0] * 5, base[1] + across[1] * 5], [end[0] + across[0] * 5, end[1] + across[1] * 5], [end[0] - across[0] * 5, end[1] - across[1] * 5]], tone: r() });
          if (k < 1) land.things.push({ kind: 'boat', at: [base[0] + t[0] * len * 0.6 + across[0] * quay * 0.3, base[1] + t[1] * len * 0.6 + across[1] * quay * 0.3], size: Math.min(14, shore.reach * 0.4), angle: Math.atan2(t[1], t[0]) });
        }
        break;
      }
      case 'mill': {
        const size = R * 0.3;
        // By a river it is a water mill, its wheel in the stream: on the nearest bank free of
        // houses and ways. Elsewhere, a windmill
        const near = ctx.stream(c);
        if (near && dist(near.at, c) < MILL_REACH) {
          const spots = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map(k => {
            const q = ctx.stream([near.at[0] - near.dir[1] * k * R * 0.2, near.at[1] + near.dir[0] * k * R * 0.2])!;
            return { angle: Math.atan2(q.dir[1], q.dir[0]), at: [q.at[0] - q.dir[0] * size * 0.45, q.at[1] - q.dir[1] * size * 0.45] as Point };
          });
          const spot = spots.find(q => !ctx.busy(q.at, size * 0.7)) ?? spots[0];
          land.poly = blob(spot.at, R * 0.45, turn, r);
          land.things.push({ kind: 'water-mill', at: spot.at, size, angle: spot.angle });
          break;
        }
        land.poly = blob(c, R * 0.45, turn, r);
        land.things.push({ kind: 'mill', at: c, size, angle: 0 });
        break;
      }
      case 'quarry':
      case 'graveyard': {
        const size: Record<string, number> = { quarry: R * 0.42, graveyard: R * 0.42 };
        land.poly = s.kind === 'graveyard' ? [] : blob(c, R * 0.55, turn, r);
        land.things.push({ kind: s.kind as TopSymbol, at: c, size: size[s.kind], angle: turn });
        if (s.kind === 'graveyard') mark([[c[0] + R * 0.45, c[1] - R * 0.2], [c[0] - R * 0.4, c[1] + R * 0.25]], 14, 10);
        break;
      }
    }
    return land;
  });
}

// Drawn under the town: houses and roads stand over it
const FILL: Record<SurroundingKind, string> = {
  'salt-pans': '#cfc7a6', fields: '#cfd8a8', pasture: '#b9cc8c', wood: '#a9bd7e', vineyard: '#c6cf94', orchard: '#b9cb8b',
  marsh: '#adc298', docks: '#a98a63', mill: '#bccd8f', quarry: '#cfc5b0', graveyard: '#bccb95',
};
const FIELDS = ['#d9d09a', '#c3cd8e', '#e0cf92', '#b5c583', '#cdbf86'];
const FURROW = '#93935c';
const BASINS = ['#eef2ef', '#dfe8ea', '#e8e4d8'];
export const TREES: TopSymbol[] = ['tree', 'tree-2', 'tree-3'];

const path = (points: Point[]) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + 'Z';
const turned = ([x, y]: Point, s: number, a: number): Point[] =>
  [[-s, -s], [s, -s], [s, s], [-s, s]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]);

// Strips of farmland, each with its furrows along it: `way` is the direction they run
export function drawStrips(strips: { poly: Point[]; tone: number; way: Point }[]): string {
  const by = FIELDS.map(() => '');
  let [rows, dashes] = ['', ''];
  for (const { poly, tone, way } of strips) {
    if (poly.length < 3) continue;
    by[Math.floor(tone * FIELDS.length)] += path(poly);
    const n: Point = [-way[1], way[0]];
    const v = poly.map(p => p[0] * n[0] + p[1] * n[1]);
    const [lo, hi] = [Math.min(...v), Math.max(...v)];
    for (let y = lo + 4; y < hi - 2; y += 4.4) {
      // Where the furrow meets the strip's edges
      const on: number[] = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        const [da, db] = [v[i] - y, v[(i + 1) % poly.length] - y];
        if (da < 0 === db < 0) return;
        const p = lerp(a, b, da / (da - db));
        on.push(p[0] * way[0] + p[1] * way[1]);
      });
      if (on.length < 2) continue;
      const [from, to] = [Math.min(...on) + 1.5, Math.max(...on) - 1.5];
      if (to - from < 3) continue;
      const d = `M${(way[0] * from + n[0] * y).toFixed(1)} ${(way[1] * from + n[1] * y).toFixed(1)}L${(way[0] * to + n[0] * y).toFixed(1)} ${(way[1] * to + n[1] * y).toFixed(1)}`;
      if ((tone * 37) % 1 < 0.3) dashes += d;
      else rows += d;
    }
  }
  return (
    by.map((d, i) => (d ? `<path d="${d}" fill="${FIELDS[i]}" stroke="${FURROW}" stroke-width=".9" stroke-linejoin="round"/>` : '')).join('') +
    (rows ? `<path d="${rows}" fill="none" stroke="${FURROW}" stroke-width=".7" opacity=".55"/>` : '') +
    (dashes ? `<path d="${dashes}" fill="none" stroke="${FURROW}" stroke-width=".9" stroke-dasharray="4 3" opacity=".6"/>` : '')
  );
}

export function drawLand(l: Land, ink: string, place: (t: Thing) => string): string {
  const out: string[] = [];
  if (l.poly.length > 2 && l.kind !== 'fields') {
    const edge = l.kind === 'pasture' ? `stroke="#8d7f66" stroke-width="1.4" stroke-dasharray="6 3"` : l.kind === 'docks' ? `stroke="${ink}" stroke-width="1.4"` : `stroke="${FURROW}" stroke-width=".8"`;
    out.push(`<path d="${path(l.kind === 'docks' ? l.poly : curve(l.poly, 4, true))}" fill="${FILL[l.kind]}" ${edge}/>`);
  }
  if (l.kind === 'fields') out.push(drawStrips(l.parts.map(p => ({ ...p, way: l.way }))));
  else
    for (const part of l.parts)
      out.push(l.kind === 'marsh' ? `<path d="${path(curve(part.poly, 3, true))}" fill="#8db3c4" stroke="#4f7a8e" stroke-width=".9"/>` : `<path d="${path(part.poly)}" fill="#a98a63" stroke="${ink}" stroke-width="1.3"/>`);
  for (const m of l.marks) {
    const [x, y] = m.at.map(v => v.toFixed(1));
    switch (l.kind) {
      case 'salt-pans':
        out.push(`<path d="${path(turned(m.at, m.size, m.angle))}" fill="${BASINS[Math.floor(m.tone * BASINS.length)]}" stroke="#8aa3ae" stroke-width=".9"/>`);
        break;
      case 'pasture':
        out.push(`<ellipse cx="${x}" cy="${y}" rx="3.1" ry="2.1" fill="#f6f1e2" stroke="${ink}" stroke-width=".7"/>`);
        break;
      case 'wood':
      case 'graveyard':
      case 'orchard':
        out.push(place({ kind: TREES[Math.floor(m.tone * 3)], at: m.at, size: l.kind === 'orchard' ? 5.6 : m.size * (0.5 + m.tone * 0.26), angle: 0 }));
        break;
      case 'vineyard':
        out.push(`<circle cx="${x}" cy="${y}" r="${m.size}" fill="#6f8045"/>`);
        break;
      case 'marsh':
        out.push(`<path d="M${x} ${y}l-2 -5M${x} ${y}l0 -6M${x} ${y}l2 -5" stroke="#5f7a4c" stroke-width=".9" fill="none" stroke-linecap="round"/>`);
        break;
    }
  }
  l.things.forEach(t => out.push(place(t)));
  return out.join('');
}
