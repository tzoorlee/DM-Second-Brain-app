import type { Point } from '../region/geography';
import type { TopSymbol } from '../symbols/top';
import { clip, dist, inside, random } from './geometry';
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
}

export interface LandContext {
  at: (x: number, y: number) => Point;
  // Something of the town stands there
  busy: (p: Point, margin: number) => boolean;
  wet: (p: Point) => boolean;
  // The nearest shore: where it is, the way to the water, how far a pier may go out
  shore: (p: Point) => { at: Point; dir: Point; reach: number } | null;
  seed: number;
}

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
    const land: Land = { id: s.id, kind: s.kind, poly, parts: [], marks: [], things: [], dry: false };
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
      case 'mill':
      case 'quarry':
      case 'graveyard': {
        const size: Record<string, number> = { mill: R * 0.3, quarry: R * 0.42, graveyard: R * 0.42 };
        land.poly = s.kind === 'graveyard' ? [] : blob(c, R * (s.kind === 'mill' ? 0.45 : 0.55), turn, r);
        land.things.push({ kind: s.kind as TopSymbol, at: c, size: size[s.kind], angle: s.kind === 'mill' ? 0 : turn });
        if (s.kind === 'graveyard') mark([[c[0] + R * 0.45, c[1] - R * 0.2], [c[0] - R * 0.4, c[1] + R * 0.25]], 14, 10);
        break;
      }
    }
    return land;
  });
}

// Drawn under the town: houses and roads stand over it
const FILL: Record<SurroundingKind, string> = {
  'salt-pans': '#cfc7a6', fields: '#cfd8a8', pasture: '#c5d49c', wood: '#b4c68f', vineyard: '#d3d6a4', orchard: '#c9d6a0',
  marsh: '#b8c9a3', docks: '#b49a76', mill: '#cfd8a8', quarry: '#cdc6b4', graveyard: '#c4cfa2',
};
const FIELDS = ['#c9d6a6', '#d6dcae', '#bfd09d', '#cfd8a8', '#dccf9c'];
const BASINS = ['#eef2ef', '#dfe8ea', '#e8e4d8'];

const path = (points: Point[]) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + 'Z';
const turned = ([x, y]: Point, s: number, a: number): Point[] =>
  [[-s, -s], [s, -s], [s, s], [-s, s]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]);

export function drawLand(l: Land, ink: string, place: (t: Thing) => string): string {
  const out: string[] = [];
  if (l.poly.length > 2) {
    const fence = l.kind === 'pasture' ? ` stroke="#8d7f66" stroke-width="1.4" stroke-dasharray="5 3"` : ` stroke="${l.kind === 'docks' ? ink : '#a9b57f'}" stroke-width="${l.kind === 'docks' ? 1.5 : 0.8}"`;
    if (l.kind !== 'fields') out.push(`<path d="${path(l.poly)}" fill="${FILL[l.kind]}"${fence}/>`);
  }
  for (const part of l.parts) {
    if (l.kind === 'fields') {
      const d = path(part.poly);
      out.push(`<path d="${d}" fill="${FIELDS[Math.floor(part.tone * FIELDS.length)]}" stroke="#b3bf8f" stroke-width=".8"/><path d="${d}" fill="url(#city-rows-${[0, 45, 90, 135][Math.floor(part.tone * 16) % 4]})"/>`);
    } else if (l.kind === 'marsh') out.push(`<path d="${path(part.poly)}" fill="#8fb4cc" stroke="#5f869f" stroke-width=".8"/>`);
    else out.push(`<path d="${path(part.poly)}" fill="#b49a76" stroke="${ink}" stroke-width="1.3"/>`);
  }
  for (const m of l.marks) {
    const [x, y] = m.at.map(v => v.toFixed(1));
    switch (l.kind) {
      case 'salt-pans':
        out.push(`<path d="${path(turned(m.at, m.size, m.angle))}" fill="${BASINS[Math.floor(m.tone * BASINS.length)]}" stroke="#9fb5bf" stroke-width=".9"/>`);
        break;
      case 'pasture':
        out.push(`<circle cx="${x}" cy="${y}" r="${m.size}" fill="#f4f0e4" stroke="${ink}" stroke-width=".5"/>`);
        break;
      case 'wood':
      case 'graveyard':
        // Crowns seen from above
        out.push(`<circle cx="${x}" cy="${y}" r="${(m.size * (0.55 + m.tone * 0.25)).toFixed(1)}" fill="${['#7f9f5c', '#8fae6a', '#769656'][Math.floor(m.tone * 3)]}" stroke="${ink}" stroke-width=".6"/>`);
        break;
      case 'vineyard':
        out.push(`<circle cx="${x}" cy="${y}" r="${m.size}" fill="#6f7f45"/>`);
        break;
      case 'orchard':
        out.push(`<circle cx="${x}" cy="${y}" r="${m.size}" fill="#8fae6a" stroke="${ink}" stroke-width=".6"/>`);
        break;
      case 'marsh':
        out.push(`<path d="M${x} ${y}l-2 -5M${x} ${y}l0 -6M${x} ${y}l2 -5" stroke="#6f8a5a" stroke-width=".9" fill="none" stroke-linecap="round"/>`);
        break;
    }
  }
  l.things.forEach(t => out.push(place(t)));
  return out.join('');
}
