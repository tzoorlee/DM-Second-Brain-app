// Where the names of a dungeon's or a building's rooms go over their picture: on a wall, so that the room stays
// in sight. Only the names given count: players' are placed by those they see.

export interface NamedRoom {
  id: string;
  name: string;
  // Its middle and its size, in percent of the picture
  box: { x: number; y: number; w: number; h: number };
}

// About what a label's letters and its edges take, in pixels
const letter = (c: string) => (/[mwMW]/.test(c) ? 11 : /[ijltfI' ’.,]/.test(c) ? 4.5 : /\p{Lu}/u.test(c) ? 9.5 : 7);
export const wide = (text: string) => [...text].reduce((s, c) => s + letter(c), 0);
const EDGE = 16;
const LINE = 18;

// One line if it is no wider than its room, else two as even as its words allow
function sizeOf(name: string, room: number): { width: number; height: number } {
  const one = wide(name) + EDGE;
  const words = name.split(/\s+/);
  if (one <= Math.max(room, 70) || words.length < 2) return { width: one, height: LINE };
  const longest = Math.min(...words.slice(1).map((_, i) => Math.max(wide(words.slice(0, i + 1).join(' ')), wide(words.slice(i + 1).join(' ')))));
  return { width: longest + EDGE, height: 2 * LINE };
}

// `sheet`: the picture on screen, in pixels. Answers the middle of each name in percent of it,
// and its size in pixels.
export function placeNames(rooms: NamedRoom[], sheet: { w: number; h: number }): Map<string, { x: number; y: number; width: number; height: number }> {
  const [W, H] = [sheet.w || 1, sheet.h || 1];
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const out = new Map<string, { x: number; y: number; width: number; height: number }>();
  const within = (n: number, half: number, size: number) => (2 * half >= size ? size / 2 : Math.min(size - half, Math.max(half, n)));
  for (const { id, name, box } of [...rooms].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x || (a.id < b.id ? -1 : 1))) {
    const { width, height } = sizeOf(name, (box.w / 100) * W);
    const x = within((box.x / 100) * W, width / 2, W);
    // One line on the wall, the other out of the room
    const beyond = (height - LINE) / 2;
    const [low, high] = [((box.y + box.h / 2) / 100) * H + beyond, ((box.y - box.h / 2) / 100) * H - beyond];
    const covered = (y: number) => placed.reduce((sum, p) => sum + Math.max(0, (p.w + width) / 2 - Math.abs(p.x - x)) * Math.max(0, (p.h + height) / 2 + 2 - Math.abs(p.y - y)), 0);
    // Its walls first, then just past or before them
    const spots = [low, high, low + height, high - height, low - height].map(y => within(y, height / 2, H));
    const y = spots.reduce((best, s) => (covered(s) < covered(best) ? s : best));
    placed.push({ x, y, w: width, h: height });
    out.set(id, { x: (x / W) * 100, y: (y / H) * 100, width, height });
  }
  return out;
}
