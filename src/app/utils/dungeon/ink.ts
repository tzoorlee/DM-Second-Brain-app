import { hash } from '../city/geometry';
import type { Point } from '../region/geography';
import { inside, toLine } from './cave';

// The ink around a dungeon's walls: short strokes in bundles, on a loose grid, and a few dots
// further out. Told only of the shapes being drawn: what players don't see can't show in it,
// not even as a space left clear. Each spot has numbers of its own, so one more room changes
// nothing around the others.

// Between two spots
const GRID = 27;
const BAND = 34;
const DOTS = 68;

interface Box {
  line: Point[];
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const boxOf = (line: Point[]): Box => {
  const [xs, ys] = [line.map(p => p[0]), line.map(p => p[1])];
  return { line, x0: Math.min(...xs) - DOTS, x1: Math.max(...xs) + DOTS, y0: Math.min(...ys) - DOTS, y1: Math.max(...ys) + DOTS };
};

// `skip`: shapes drawn with ink of their own, the starts of unexplored ways
export function hatching(shapes: Point[][], seed: number, level: string, size: [number, number], skip: Point[][] = []): { strokes: string; dots: string } {
  const strokes: string[] = [];
  const dots: string[] = [];
  const seen = new Set<number>();
  const boxes = shapes.map(boxOf);
  const others = skip.map(boxOf);
  const cols = Math.ceil(size[0] / GRID);
  for (const box of boxes) {
    for (let gy = Math.max(0, Math.floor(box.y0 / GRID) - 1); gy * GRID <= Math.min(size[1], box.y1); gy++) {
      for (let gx = Math.max(0, Math.floor(box.x0 / GRID) - 1); gx * GRID <= Math.min(size[0], box.x1); gx++) {
        const key = gy * (cols + 2) + gx;
        if (seen.has(key)) continue;
        seen.add(key);
        const n = (what: string) => hash(seed, what, level, gx, gy);
        const at: Point = [(gx + n('x') * 0.7) * GRID, (gy + n('y') * 0.7) * GRID];
        let d = Infinity;
        let within = false;
        for (const b of boxes) {
          if (at[0] < b.x0 || at[0] > b.x1 || at[1] < b.y0 || at[1] > b.y1) continue;
          const to = toLine(at, b.line);
          // Under a floor: only what may come out from under its wall counts
          if (inside(at, b.line)) within ||= to > 22;
          d = Math.min(d, inside(at, b.line) ? 0 : to);
        }
        if (within || others.some(b => inside(at, b.line))) continue;
        if (d < BAND + n('far') * 16) {
          const a = n('angle') * Math.PI;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          for (let k = -2; k <= 2; k++) {
            const l = 15 + n(`l${k}`) * 5;
            strokes.push(`M${Math.round(at[0] - s * k * 7.5 - c * l)} ${Math.round(at[1] + c * k * 7.5 - s * l)}l${Math.round(2 * c * l)} ${Math.round(2 * s * l)}`);
          }
        } else if (d < DOTS && n('dot') < 0.12) dots.push(`<circle cx="${Math.round(at[0])}" cy="${Math.round(at[1])}" r="${(2 + n('r') * 4).toFixed(1)}"/>`);
      }
    }
  }
  return { strokes: strokes.join(''), dots: dots.join('') };
}
