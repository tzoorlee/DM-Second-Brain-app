import type { Point } from '../region/geography';
import { dist, hash, overlap, random } from './geometry';

// The country round a town that the DM said nothing of: farmland in groups of long strips, and
// trees here and there. Told only of the ways, the water, the wall and the DM's own land, never
// of the places.

export interface Field {
  // A strip: its first side is a long one
  poly: Point[];
  tone: number;
}

export interface CountryContext {
  seed: number;
  centre: Point;
  // How far the town reaches
  radius: number;
  size: [number, number];
  // Nothing of the country may stand at `p`, nor nearer than `margin` to what is there
  busy: (p: Point, margin: number) => boolean;
}

export function buildFields({ seed, centre, radius, size, busy }: CountryContext): Field[] {
  const out: Field[] = [];
  const groups: { at: Point; r: number }[] = [];
  const start = hash(seed, 'fields') * Math.PI * 2;
  for (let i = 0; i < 74; i++) {
    const r = random(seed, 'group', i);
    const a = start + i * 2.39996 + (r() - 0.5) * 0.5;
    const far = radius * 1.15 + 50 + Math.sqrt(i / 74) * radius * 1.6 + r() * 40;
    const at: Point = [centre[0] + Math.cos(a) * far * 1.15, centre[1] + Math.sin(a) * far];
    const [strips, blocks, wide, long] = [3 + Math.floor(r() * 4), 1 + Math.floor(r() * 2), 17 + r() * 8, 62 + r() * 34];
    const [turn, lean, leave] = [r() * Math.PI, (r() - 0.5) * 0.35, r()];
    const reach = Math.hypot(strips * wide, blocks * long) / 2;
    if (leave < 0.1 || at[0] < -60 || at[1] < -60 || at[0] > size[0] + 60 || at[1] > size[1] + 60) continue;
    if (groups.some(g => dist(g.at, at) < (g.r + reach) * 0.8)) continue;
    groups.push({ at, r: reach });
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const on = (u: number, v: number): Point => [at[0] + (u + v * lean) * cos - v * sin, at[1] + (u + v * lean) * sin + v * cos];
    const group: Field[] = [];
    for (let b = 0; b < blocks; b++) {
      for (let s = 0; s < strips; s++) {
        const [tone, cut, jog] = [r(), r(), r()];
        const v0 = (s - strips / 2) * wide;
        const u0 = (b - blocks / 2) * (long + 5) + jog * 7;
        const u1 = u0 + long * (0.86 + cut * 0.14);
        const poly = [on(u0, v0), on(u1, v0), on(u1, v0 + wide - 2), on(u0, v0 + wide - 2)];
        const test = [...poly, on((u0 + u1) / 2, v0), on((u0 + u1) / 2, v0 + wide - 2), on(u0 + (u1 - u0) / 4, v0 + wide / 2), on(u1 - (u1 - u0) / 4, v0 + wide / 2)];
        if (!test.some(p => busy(p, 12)) && !out.some(f => dist(f.poly[0], at) < 320 && overlap(f.poly, poly, -4))) group.push({ poly, tone });
      }
    }
    // Never a strip on its own
    if (group.length > 2) out.push(...group);
  }
  return out;
}

export function buildCopses({ seed, size, busy }: CountryContext, taken: (p: Point) => boolean): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < 80; i++) {
    const r = random(seed, 'copse', i);
    const at: Point = [r() * size[0], r() * size[1]];
    const n = 1 + Math.floor(r() ** 2 * 9);
    for (let k = 0; k < n; k++) {
      const p: Point = [at[0] + (r() - 0.5) * 11 * n, at[1] + (r() - 0.5) * 8 * n];
      if (!taken(p) && !busy(p, 13)) out.push(p);
    }
  }
  return out;
}
