import type { Point } from '../region/geography';
import { placeSymbol, symbolDefs, TopSymbol } from '../symbols/top';
import { BuiltLevel, BuiltWay, buildDungeon, LEVEL_H, LEVEL_W, stubOf, stubSteps } from './build';
import { tunnelLine } from './cave';
import type { Seen } from './check';
import { hatching } from './ink';
import type { DungeonPlan } from './plan';

// Draws a dungeon's levels side by side, the entrance on the left, in the paper and ink of
// the other maps. No names and no text: the Atlas's labels carry them. With `seen`, only what
// players have seen: rooms explored, the ways between them, and the start of the others.

export const DUNGEON_WIDTH = 3000;
export const DUNGEON_HEIGHT = 2000;

// Which look a picture has. A map saved without one has the first.
export const LOOK = 2;

const INK = '#3f372f';
const PAPER = '#e0d4b8';
// Under the strokes
const WASH = '#c3b696';
const FLOOR = '#eee5d0';
const SHORE = '#5f7c82';
const MARGIN = 80;
const GAP = 60;
// Room for a level's name above it
const TOP = 90;
const WALL = 8;
// A corridor's floor, two metres wide
const CORRIDOR = 50;

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');

interface Frame {
  id: string;
  left: number;
  top: number;
  scale: number;
}

// Every level the same size, all at one scale, centred: side by side, or on two rows from
// three on
function frames(plan: DungeonPlan, levels?: string[]): Frame[] {
  const shown = plan.levels.filter(l => !levels || levels.includes(l.id));
  const n = Math.max(1, shown.length);
  const rows = n > 2 ? 2 : 1;
  const cols = Math.ceil(n / rows);
  const scale = Math.min((DUNGEON_WIDTH - 2 * MARGIN - GAP * (cols - 1)) / (cols * LEVEL_W), (DUNGEON_HEIGHT - MARGIN - TOP * rows) / (rows * LEVEL_H));
  const [w, h] = [LEVEL_W * scale, LEVEL_H * scale];
  const top = (DUNGEON_HEIGHT - MARGIN - rows * (h + TOP)) / 2 + TOP;
  return shown.map((l, i) => {
    const row = Math.floor(i / cols);
    const here = Math.min(cols, n - row * cols);
    const left = (DUNGEON_WIDTH - (here * w + GAP * (here - 1))) / 2;
    return { id: l.id, left: left + (i - row * cols) * (w + GAP), top: top + row * (h + TOP), scale };
  });
}

// The first look's, to find the rooms in the pictures it left: one row, whatever the levels
function firstFrames(plan: DungeonPlan, levels?: string[]): Frame[] {
  const shown = plan.levels.filter(l => !levels || levels.includes(l.id));
  const n = Math.max(1, shown.length);
  const scale = Math.min((DUNGEON_WIDTH - 200 - 80 * (n - 1)) / (n * LEVEL_W), (DUNGEON_HEIGHT - 260) / LEVEL_H);
  const left = (DUNGEON_WIDTH - n * LEVEL_W * scale - 80 * (n - 1)) / 2;
  const top = 160 + (DUNGEON_HEIGHT - 260 - LEVEL_H * scale) / 2;
  return shown.map((l, i) => ({ id: l.id, left: left + i * (LEVEL_W * scale + 80), top, scale }));
}

// Each level's place in the picture, in percent. `levels`: only those, as players see them.
// `look`: which one the picture has.
export function levelFrames(plan: DungeonPlan, levels?: string[], look = LOOK): { id: string; x: number; y: number; w: number; h: number }[] {
  return (look === 1 ? firstFrames : frames)(plan, levels).map(f => ({
    id: f.id,
    x: (f.left / DUNGEON_WIDTH) * 100,
    y: (f.top / DUNGEON_HEIGHT) * 100,
    w: ((LEVEL_W * f.scale) / DUNGEON_WIDTH) * 100,
    h: ((LEVEL_H * f.scale) / DUNGEON_HEIGHT) * 100,
  }));
}

// A point of a level, in percent of the level, to percent of the picture
export function toPicture(plan: DungeonPlan, levelId: string, [x, y]: [number, number], levels?: string[], look = LOOK): [number, number] {
  const f = levelFrames(plan, levels, look).find(q => q.id === levelId);
  if (!f) return [50, 50];
  return [f.x + (x / 100) * f.w, f.y + (y / 100) * f.h];
}

// A point of the picture, in percent, to percent of a level: where a room was dragged to
export function fromPicture(plan: DungeonPlan, levelId: string, [x, y]: [number, number]): [number, number] {
  const f = levelFrames(plan).find(q => q.id === levelId);
  if (!f) return [50, 50];
  const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
  return [clamp(((x - f.x) / f.w) * 100), clamp(((y - f.y) / f.h) * 100)];
}

// What one level shows: everything for the DM, what was seen for players
interface Shown {
  rooms: Set<string>;
  ways: Set<string>;
  stubs: { way: string; from: string }[];
  // Secrets are drawn as such for the DM only
  dm: boolean;
}

const END_SYMBOL: Record<string, TopSymbol> = { stairs: 'stairs', shaft: 'shaft', ladder: 'ladder' };

// A fade along the start of a way, from a to b: its definition, and the name to use it by
const fade = (id: string, a: Point, b: Point) =>
  `<linearGradient id="${id}-g" gradientUnits="userSpaceOnUse" x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>` +
  `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${LEVEL_W}" height="${LEVEL_H}"><rect width="${LEVEL_W}" height="${LEVEL_H}" fill="url(#${id}-g)"/></mask>`;

// Always the same way round, so that shapes drawn in one path never cancel out
const clockwise = (line: Point[]) => (line.reduce((sum, [x, y], i) => sum + x * line[(i + 1) % line.length][1] - line[(i + 1) % line.length][0] * y, 0) < 0 ? [...line].reverse() : line);

// A corridor's floor, a piece for each stretch, reaching a little into the rooms it joins.
// `cut`: its last end is where players stop seeing it.
function stretches(points: Point[], cut = false): Point[][] {
  const half = CORRIDOR / 2;
  return points.slice(1).map((b, i) => {
    const a = points[i];
    const [dx, dy] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    const before = i === 0 ? 24 : half;
    const after = i === points.length - 2 ? (cut ? 0 : 24) : half;
    const [p, q]: Point[] = [[a[0] - dx * before, a[1] - dy * before], [b[0] + dx * after, b[1] + dy * after]];
    return clockwise([[p[0] - dy * half, p[1] + dx * half], [q[0] - dy * half, q[1] + dx * half], [q[0] + dy * half, q[1] - dx * half], [p[0] + dy * half, p[1] - dx * half]]);
  });
}

// One level, from the bottom up: ink around what is shown, every wall, the starts of
// unexplored ways, every floor, so that ways open into rooms, then what stands on them
function drawLevel(level: BuiltLevel, shown: Shown, plan: DungeonPlan, ink: boolean, used: Set<TopSymbol>): { body: string; defs: string } {
  const id = `dg-${level.id}`;
  const cave = plan.style === 'cave';
  const join = cave ? 'round' : 'miter';
  const [under, starts, rooms, floors, over, defs]: string[][] = [[], [], [], [], [], []];
  const line = (shapes: Point[][]) => shapes.map(s => path(s, true)).join('');
  const put = (symbol: TopSymbol, at: Point, size: number, angle: number) => {
    used.add(symbol);
    over.push(placeSymbol(symbol, at, size, angle));
  };
  const strokes = (shapes: Point[][], skip: Point[][] = []) => {
    const wash = `<path d="${line(shapes)}" fill="${WASH}" stroke="${WASH}" stroke-width="90" stroke-linejoin="round"/>`;
    if (!ink) return wash;
    const laid = hatching(shapes, plan.seed, level.id, [LEVEL_W, LEVEL_H], skip);
    return `${wash}<path d="${laid.strokes}" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><g fill="none" stroke="${INK}" stroke-width="2.4">${laid.dots}</g>`;
  };
  const wall = (shapes: Point[][]) => `<path d="${line(shapes)}" fill="${INK}" stroke="${INK}" stroke-width="${2 * WALL}" stroke-linejoin="${join}"/>`;

  const open: Point[][] = [];
  for (const r of level.rooms) {
    if (!shown.rooms.has(r.id)) continue;
    const edge = clockwise(r.line);
    open.push(edge);
    rooms.push(`<path class="room" d="${path(edge, true)}" fill="${FLOOR}"/>`);
    if (r.water) {
      const [cx, cy] = [r.water.reduce((s, p) => s + p[0], 0) / r.water.length, r.water.reduce((s, p) => s + p[1], 0) / r.water.length];
      const deep = r.water.map(([x, y]): Point => [cx + (x - cx) * 0.85, cy + (y - cy) * 0.85]);
      over.push(`<path d="${path(r.water, true)}" fill="#9fb6b8" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="${path(deep, true)}" fill="none" stroke="${SHORE}" stroke-width="2.5" stroke-dasharray="46 14 12 16" stroke-linecap="round"/>`);
    }
    if (r.pebbles.length) over.push(`<g fill="${FLOOR}" stroke="${INK}" stroke-width="2">${r.pebbles.map(p => `<circle cx="${p.at[0].toFixed(1)}" cy="${p.at[1].toFixed(1)}" r="${p.r.toFixed(1)}"/>`).join('')}</g>`);
    for (const t of r.things) put(t.kind, t.at, t.size, t.angle);
  }
  const doors = (w: BuiltWay, room?: string) => {
    for (const d of w.doors.filter(d => !room || d.room === room)) {
      if (d.secret) {
        // Once found, players see a plain opening
        if (shown.dm) put('secret-door', d.at, 28, d.angle);
      } else if (!d.open) put('stone-door', d.at, 30, d.angle);
    }
    for (const e of w.ends.filter(e => !room || e.room === room)) put(cave && w.kind === 'stairs' ? 'slope' : END_SYMBOL[w.kind], e.at, cave ? 40 : 45, e.angle);
  };
  for (const w of level.ways) {
    if (!shown.ways.has(w.id)) continue;
    if (w.tunnel) open.push(clockwise(tunnelLine(w.tunnel.steps)));
    else if (w.path.length) open.push(...stretches(w.path));
    doors(w);
  }
  const cut: Point[][] = [];
  for (const s of shown.stubs) {
    const w = level.ways.find(q => q.id === s.way);
    if (!w) continue;
    doors(w, s.from);
    const steps = stubSteps(w, s.from);
    const points = steps.length ? steps.map(q => q.at) : stubOf(w, s.from);
    if (!points.length) continue;
    const shapes = steps.length ? [clockwise(tunnelLine(steps))] : stretches(points, true);
    const name = `${id}-${w.id}-${s.from}`;
    defs.push(fade(name, w.doors.find(d => d.room === s.from)!.at, points[points.length - 1]));
    cut.push(...shapes);
    under.push(`<g mask="url(#${name})">${strokes(shapes)}</g>`);
    starts.push(`<g class="stub" mask="url(#${name})">${wall(shapes)}<path d="${line(shapes)}" fill="${FLOOR}"/></g>`);
  }
  if (!open.length) return { body: '', defs: '' };
  floors.push(`<path d="${line(open)}" fill="${FLOOR}"/>`, ...rooms);
  // Squares on a mason's floor, and a shadow along the walls on one side
  const every = line([...open, ...cut]);
  defs.push(`<clipPath id="${id}-floor"><path d="${line(open)}"/></clipPath>`);
  defs.push(`<mask id="${id}-shade" maskUnits="userSpaceOnUse" x="0" y="0" width="${LEVEL_W}" height="${LEVEL_H}"><rect width="${LEVEL_W}" height="${LEVEL_H}" fill="#fff"/><path d="${every}" fill="#000" transform="translate(13 13)"/></mask>`);
  const all = `width="${LEVEL_W}" height="${LEVEL_H}"`;
  floors.push(`<g clip-path="url(#${id}-floor)">${cave ? '' : `<rect ${all} fill="url(#dg-squares)"/>`}<rect ${all} fill="#6b5d47" opacity=".38" mask="url(#${id}-shade)"/></g>`);
  return { body: [strokes(open, cut), ...under, wall(open), ...starts, ...floors, ...over].join(''), defs: defs.join('') };
}

// `levels`: the plan's, built already. Without `paper`, quicker: no grain and no strokes, for
// a room being dragged.
export function drawDungeon(plan: DungeonPlan, { seen, paper = true, levels = buildDungeon(plan) }: { seen?: Seen; paper?: boolean; levels?: BuiltLevel[] } = {}): string {
  const used = new Set<TopSymbol>();
  const parts: { frame: Frame; body: string }[] = [];
  const defs: string[] = [];
  for (const frame of frames(plan, seen?.levels)) {
    const level = levels.find(l => l.id === frame.id)!;
    const shown: Shown = seen
      ? { rooms: new Set(seen.rooms), ways: new Set(seen.ways), stubs: seen.stubs, dm: false }
      : { rooms: new Set(level.rooms.map(r => r.id)), ways: new Set(level.ways.map(w => w.id)), stubs: [], dm: true };
    const drawn = drawLevel(level, shown, plan, paper, used);
    parts.push({ frame, body: drawn.body });
    defs.push(drawn.defs);
  }
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${DUNGEON_WIDTH}" height="${DUNGEON_HEIGHT}" viewBox="0 0 ${DUNGEON_WIDTH} ${DUNGEON_HEIGHT}"><defs>`,
    '<pattern id="dg-squares" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M0 0H50M0 0V50" stroke="#8d7f68" stroke-width="2" stroke-dasharray="3 7"/></pattern>',
    symbolDefs(used),
    ...defs,
    paper
      ? '<filter id="dg-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>'
      : '',
    `</defs><rect width="100%" height="100%" fill="${PAPER}"/>`,
  ];
  for (const { frame, body } of parts) out.push(`<g transform="translate(${frame.left.toFixed(1)} ${frame.top.toFixed(1)}) scale(${frame.scale.toFixed(4)})">${body}</g>`);
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#dg-paper)" opacity=".4"/>');
  out.push('</svg>');
  return out.join('');
}

// Each room as built, in percent of the picture: its middle and its size
export function roomBoxes(plan: DungeonPlan, levels?: string[], built: BuiltLevel[] = buildDungeon(plan)): Map<string, { x: number; y: number; w: number; h: number }> {
  return new Map(
    frames(plan, levels).flatMap(f =>
      built.find(l => l.id === f.id)!.rooms.map(r => {
        const [xs, ys] = [r.line.map(p => p[0]), r.line.map(p => p[1])];
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const box = {
          x: ((f.left + ((x0 + x1) / 2) * f.scale) / DUNGEON_WIDTH) * 100,
          y: ((f.top + ((y0 + y1) / 2) * f.scale) / DUNGEON_HEIGHT) * 100,
          w: (((x1 - x0) * f.scale) / DUNGEON_WIDTH) * 100,
          h: (((y1 - y0) * f.scale) / DUNGEON_HEIGHT) * 100,
        };
        return [r.id, box] as const;
      }),
    ),
  );
}

export function dungeonWarningsDrawn(plan: DungeonPlan): { id: string; problem: 'cramped' | 'moved' }[] {
  return buildDungeon(plan).flatMap(l => [...l.cramped.map(id => ({ id, problem: 'cramped' as const })), ...l.moved.map(id => ({ id, problem: 'moved' as const }))]);
}
