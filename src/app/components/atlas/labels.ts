import { wide } from './names';

// Where the names of places go over a map, so that no two of them overlap. Each stays where it
// naturally goes when it can; in a crowd some move aside, and those that end up far from their
// place get a line to it.

export interface MapLabel {
  id: string;
  // Its place, in percent of the picture
  x: number;
  y: number;
  // About its size on screen, in pixels
  w: number;
  h: number;
  // Where its middle goes from its place, in pixels, best first
  spots: [number, number][];
  // How far the drawing at its place reaches, in pixels: names keep off it
  mark: number;
  // Stays in its first spot: the others move
  fixed?: boolean;
  // Gets a line when far from its place
  leads?: boolean;
}

export interface PlacedLabel {
  // Its middle, from its place, in pixels
  dx: number;
  dy: number;
  // The spot it took, or -1 when none was free
  spot: number;
  // From the edge of its place's drawing to the edge of the name, both from the place, in pixels
  lead: [number, number, number, number] | null;
}

interface Size {
  w: number;
  h: number;
}

const GAP = 3;
// Steps aside, in widths and in rows of the name
const ACROSS = [0, -0.2, 0.2, -0.35, 0.35, -0.5, 0.5, -0.65, 0.65, -0.8, 0.8, -1.1, 1.1];
const ROWS = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6];

// The name of a place: over its drawing on the app's own maps, beside its point on a picture
export function pinLabel(id: string, at: { x: number; y: number }, text: string, above: boolean, width: number): MapLabel {
  const w = wide(text) + 30;
  const h = 22;
  const mark = above ? width * 0.024 : 5;
  return { id, x: at.x, y: at.y, w, h, mark, leads: true, spots: above ? [[0, -mark - h / 2]] : [[w / 2 - 11, 0], [11 - w / 2, 0]] };
}

// The name of a district or a gate, just under its point
export const districtLabel = (id: string, at: { x: number; y: number }, text: string, gate = false): MapLabel =>
  ({ id, x: at.x, y: at.y, w: wide(text) + 14, h: 20, mark: 0, spots: [[0, gate ? 18 : 14]] });

// What names must not cover: a name that doesn't move, the Party flag
export const fixedLabel = (id: string, at: { x: number; y: number }, w: number, h: number): MapLabel =>
  ({ id, x: at.x, y: at.y, w, h, mark: 0, spots: [[0, 0]], fixed: true });

// From its place to its middle, whatever its true size
export const labelStyle = (placed: PlacedLabel | undefined) =>
  placed && { transform: `translate(calc(-50% + ${placed.dx.toFixed(1)}px), calc(-50% + ${placed.dy.toFixed(1)}px))` };

// What two boxes share, given their middles and sizes
const shared = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  Math.max(0, Math.min(aw, bw, (aw + bw) / 2 - Math.abs(ax - bx))) * Math.max(0, Math.min(ah, bh, (ah + bh) / 2 - Math.abs(ay - by)));

export function placeLabels(labels: MapLabel[], sheet: Size): Map<string, PlacedLabel> {
  const out = new Map<string, PlacedLabel>();
  if (!sheet.w || !sheet.h) return out;
  const all = labels
    .map(l => ({ l, px: (l.x / 100) * sheet.w, py: (l.y / 100) * sheet.h, dx: l.spots[0][0], dy: l.spots[0][1], spot: 0, set: !!l.fixed }))
    .sort((a, b) => a.py - b.py || a.px - b.px || (a.l.id < b.l.id ? -1 : 1));
  type Item = (typeof all)[number];

  const cost = (me: Item, dx: number, dy: number): number => {
    const { w, h } = me.l;
    const [x, y] = [me.px + dx, me.py + dy];
    // What is off the picture counts as covered
    let names = w * h - shared(x, y, w, h, sheet.w / 2, sheet.h / 2, sheet.w, sheet.h);
    let marks = 0;
    for (const o of all) {
      if (o !== me && o.set) names += shared(x, y, w + GAP, h + GAP, o.px + o.dx, o.py + o.dy, o.l.w, o.l.h);
      // A name beside its point has the point in it
      if (o.l.mark && (o !== me || me.l.spots.length === 1)) marks += shared(x, y, w, h, o.px, o.py, 2 * o.l.mark, 2 * o.l.mark);
    }
    return names * 100 + marks * 0.1;
  };

  const choose = (me: Item) => {
    let best = Infinity;
    let pick = { dx: me.dx, dy: me.dy, spot: me.spot };
    const attempt = (dx: number, dy: number, spot: number, far: number) => {
      if (far >= best) return;
      const c = cost(me, dx, dy) + far;
      if (c < best) {
        best = c;
        pick = { dx, dy, spot };
      }
    };
    me.l.spots.forEach(([dx, dy], i) => attempt(dx, dy, i, i));
    // Not free: aside, the nearest first. Sideways a name still stands over its place.
    const [x0, y0] = [me.l.spots.length > 1 ? 0 : me.l.spots[0][0], me.l.spots[0][1]];
    for (const row of ROWS) {
      for (const step of ACROSS) {
        const [dx, dy] = [x0 + step * me.l.w, y0 + row * (me.l.h + GAP)];
        attempt(dx, dy, -1, 8 + Math.hypot((dx - x0) * 0.5, dy - y0));
      }
    }
    Object.assign(me, pick, { set: true });
  };

  const free = all.filter(i => !i.l.fixed);
  // One at a time, then each again now that all have a place
  for (let pass = 0; pass < 3; pass++) free.forEach(choose);

  for (const { l, dx, dy, spot } of all) {
    // The point of the name nearest to its place
    const near = (d: number, half: number) => (Math.abs(d) <= half ? 0 : d - Math.sign(d) * half);
    const [ex, ey] = [near(dx, l.w / 2), near(dy, l.h / 2)];
    const far = Math.hypot(ex, ey);
    const from = far > 0 ? l.mark / far : 0;
    const lead = l.leads && spot === -1 && far > l.mark + 8;
    out.set(l.id, { dx, dy, spot, lead: lead ? [ex * from, ey * from, ex, ey] : null });
  }
  return out;
}
