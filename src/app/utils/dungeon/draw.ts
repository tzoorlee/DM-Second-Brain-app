import type { Point } from '../region/geography';
import { placeSymbol, symbolDefs, TopSymbol } from '../symbols/top';
import { BuiltLevel, BuiltWay, buildDungeon, LEVEL_H, LEVEL_W, stubOf, stubSteps } from './build';
import { Step, tunnelLine } from './cave';
import type { Seen } from './check';
import type { DungeonPlan } from './plan';

// Draws a dungeon's levels side by side, the entrance on the left, in the paper and ink of
// the other maps. No names and no text: the Atlas's labels carry them. With `seen`, only what
// players have seen: rooms explored, the ways between them, and the start of the others.

export const DUNGEON_WIDTH = 3000;
export const DUNGEON_HEIGHT = 2000;

const INK = '#5d5348';
const FLOOR = 'url(#dg-flags)';
// Bare: a corridor's, a cave's
const GROUND = '#ddd3bd';
const MARGIN = 100;
const GAP = 80;
// Room for the level's name above it
const TOP = 160;
const WALL = 12;
// A corridor's floor, two metres wide
const CORRIDOR = 50;

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');

interface Frame {
  id: string;
  left: number;
  top: number;
  scale: number;
}

// Every level the same size, all at one scale, centred
function frames(plan: DungeonPlan, levels?: string[]): Frame[] {
  const shown = plan.levels.filter(l => !levels || levels.includes(l.id));
  const n = Math.max(1, shown.length);
  const scale = Math.min((DUNGEON_WIDTH - 2 * MARGIN - GAP * (n - 1)) / (n * LEVEL_W), (DUNGEON_HEIGHT - MARGIN - TOP) / LEVEL_H);
  const used = n * LEVEL_W * scale + GAP * (n - 1);
  const left = (DUNGEON_WIDTH - used) / 2;
  const top = TOP + (DUNGEON_HEIGHT - MARGIN - TOP - LEVEL_H * scale) / 2;
  return shown.map((l, i) => ({ id: l.id, left: left + i * (LEVEL_W * scale + GAP), top, scale }));
}

// Each level's place in the picture, in percent. `levels`: only those, as players see them.
export function levelFrames(plan: DungeonPlan, levels?: string[]): { id: string; x: number; y: number; w: number; h: number }[] {
  return frames(plan, levels).map(f => ({
    id: f.id,
    x: (f.left / DUNGEON_WIDTH) * 100,
    y: (f.top / DUNGEON_HEIGHT) * 100,
    w: ((LEVEL_W * f.scale) / DUNGEON_WIDTH) * 100,
    h: ((LEVEL_H * f.scale) / DUNGEON_HEIGHT) * 100,
  }));
}

// A point of a level, in percent of the level, to percent of the picture
export function toPicture(plan: DungeonPlan, levelId: string, [x, y]: [number, number], levels?: string[]): [number, number] {
  const f = levelFrames(plan, levels).find(q => q.id === levelId);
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

// A level of a cave: every wall first, then every floor, so that tunnels open into chambers
function drawCave(level: BuiltLevel, shown: Shown, id: string, used: Set<TopSymbol>): { body: string; defs: string } {
  const [walls, starts, floors, over, defs]: string[][] = [[], [], [], [], []];
  const wall = (d: string) => `<path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="${2 * WALL}" stroke-linejoin="round"/>`;
  const floor = (d: string, extra = '') => `<path${extra} d="${d}" fill="${GROUND}"/>`;
  const line = (steps: Step[]) => path(tunnelLine(steps), true);
  const put = (symbol: TopSymbol, at: Point, size: number, angle: number) => {
    used.add(symbol);
    over.push(placeSymbol(symbol, at, size, angle));
  };
  for (const r of level.rooms) {
    if (!shown.rooms.has(r.id) || !r.cave) continue;
    const { line: edge, water, pebbles } = r.cave;
    walls.push(wall(path(edge, true)));
    floors.push(floor(path(edge, true), ' class="room"'));
    over.push(`<g fill="none" stroke="#a89c82" stroke-width="2">${pebbles.map(p => `<circle cx="${p.at[0].toFixed(1)}" cy="${p.at[1].toFixed(1)}" r="${p.r.toFixed(1)}"/>`).join('')}</g>`);
    if (water) {
      const [cx, cy] = [water.reduce((s, p) => s + p[0], 0) / water.length, water.reduce((s, p) => s + p[1], 0) / water.length];
      const deep = water.map(([x, y]): Point => [cx + (x - cx) * 0.68, cy + (y - cy) * 0.68]);
      over.push(`<path d="${path(water, true)}" fill="#8fadb5" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="${path(deep, true)}" fill="#7395a1" stroke="#5f818d" stroke-width="2" stroke-linejoin="round"/>`);
    }
    for (const t of r.things) put(t.kind, t.at, t.size, t.angle);
  }
  const ends = (w: BuiltWay, room?: string) => {
    for (const e of w.ends.filter(e => !room || e.room === room)) put(w.kind === 'stairs' ? 'slope' : END_SYMBOL[w.kind], e.at, 40, e.angle);
  };
  for (const w of level.ways) {
    if (!shown.ways.has(w.id)) continue;
    if (w.tunnel) {
      walls.push(wall(line(w.tunnel.steps)));
      floors.push(floor(line(w.tunnel.steps)));
      if (shown.dm) for (const d of w.doors.filter(d => d.secret)) put('secret-door', d.at, 26, d.angle);
    }
    ends(w);
  }
  for (const s of shown.stubs) {
    const w = level.ways.find(q => q.id === s.way);
    if (!w) continue;
    ends(w, s.from);
    const steps = stubSteps(w, s.from);
    if (!steps.length) continue;
    const name = `dg-${id}-${w.id}-${s.from}`;
    defs.push(fade(name, w.doors.find(d => d.room === s.from)!.at, steps[steps.length - 1].at));
    starts.push(`<g class="stub" mask="url(#${name})">${wall(line(steps))}${floor(line(steps))}</g>`);
  }
  return { body: [...walls, ...starts, ...floors, ...over].join(''), defs: defs.join('') };
}

function drawLevel(level: BuiltLevel, shown: Shown, id: string, used: Set<TopSymbol>): { body: string; defs: string } {
  const walls: string[] = [];
  const floors: string[] = [];
  const over: string[] = [];
  const defs: string[] = [];
  const corridor = (points: Point[]) => {
    walls.push(`<path d="${path(points)}" fill="none" stroke="${INK}" stroke-width="${CORRIDOR + 2 * WALL}" stroke-linejoin="miter" stroke-linecap="butt"/>`);
    floors.push(`<path d="${path(points)}" fill="none" stroke="${GROUND}" stroke-width="${CORRIDOR}" stroke-linejoin="miter" stroke-linecap="butt"/>`);
  };
  const door = (d: BuiltWay['doors'][number]) => {
    const along = d.angle === 0;
    const [hw, hh] = along ? [CORRIDOR / 2, WALL / 2 + 1] : [WALL / 2 + 1, CORRIDOR / 2];
    over.push(`<rect x="${(d.at[0] - hw).toFixed(1)}" y="${(d.at[1] - hh).toFixed(1)}" width="${2 * hw}" height="${2 * hh}" fill="${GROUND}"/>`);
    if (d.secret && shown.dm) {
      used.add('secret-door');
      over.push(placeSymbol('secret-door', d.at, 26, d.angle));
    } else if (!d.open) {
      used.add('door');
      over.push(placeSymbol('door', d.at, 26, d.angle));
    }
  };
  const end = (w: BuiltWay, room: string) => {
    for (const e of w.ends.filter(e => e.room === room)) {
      const symbol = END_SYMBOL[w.kind];
      used.add(symbol);
      over.push(placeSymbol(symbol, e.at, 45, e.angle));
    }
  };

  for (const w of level.ways) {
    if (!shown.ways.has(w.id)) continue;
    if (w.path.length) corridor(w.path);
  }
  for (const s of shown.stubs) {
    const w = level.ways.find(q => q.id === s.way);
    if (!w || !w.path.length) continue;
    const stub = stubOf(w, s.from);
    const [a, b] = [stub[0], stub[stub.length - 1]];
    const mask = `dg-${id}-${w.id}-${s.from}`;
    defs.push(fade(mask, a, b));
    walls.push(`<g class="stub" mask="url(#${mask})"><path d="${path(stub)}" fill="none" stroke="${INK}" stroke-width="${CORRIDOR + 2 * WALL}" stroke-linecap="butt"/><path d="${path(stub)}" fill="none" stroke="${GROUND}" stroke-width="${CORRIDOR}" stroke-linecap="butt"/></g>`);
  }
  for (const r of level.rooms) {
    if (!shown.rooms.has(r.id)) continue;
    walls.push(`<path d="${path(r.rect, true)}" fill="${INK}" stroke="${INK}" stroke-width="${2 * WALL}" stroke-linejoin="miter"/>`);
    floors.push(`<path class="room" d="${path(r.rect, true)}" fill="${FLOOR}"/>`);
    for (const t of r.things) {
      used.add(t.kind);
      over.push(placeSymbol(t.kind, t.at, t.size, t.angle));
    }
  }
  for (const w of level.ways) {
    if (shown.ways.has(w.id)) {
      for (const d of w.doors) door(d);
      for (const e of w.ends) end(w, e.room);
    }
  }
  for (const s of shown.stubs) {
    const w = level.ways.find(q => q.id === s.way);
    if (!w) continue;
    for (const d of w.doors.filter(d => d.room === s.from)) door(d);
    end(w, s.from);
  }
  return { body: [...walls, ...floors, ...over].join(''), defs: defs.join('') };
}

export function drawDungeon(plan: DungeonPlan, { seen, paper = true }: { seen?: Seen; paper?: boolean } = {}): string {
  const levels = buildDungeon(plan);
  const used = new Set<TopSymbol>();
  const parts: { frame: Frame; body: string }[] = [];
  const defs: string[] = [];
  for (const frame of frames(plan, seen?.levels)) {
    const level = levels.find(l => l.id === frame.id)!;
    const shown: Shown = seen
      ? { rooms: new Set(seen.rooms), ways: new Set(seen.ways), stubs: seen.stubs, dm: false }
      : { rooms: new Set(level.rooms.map(r => r.id)), ways: new Set(level.ways.map(w => w.id)), stubs: [], dm: true };
    const drawn = (plan.style === 'cave' ? drawCave : drawLevel)(level, shown, frame.id, used);
    parts.push({ frame, body: drawn.body });
    defs.push(drawn.defs);
  }
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${DUNGEON_WIDTH}" height="${DUNGEON_HEIGHT}" viewBox="0 0 ${DUNGEON_WIDTH} ${DUNGEON_HEIGHT}"><defs>`,
    '<pattern id="dg-flags" width="50" height="50" patternUnits="userSpaceOnUse"><rect width="50" height="50" fill="#ddd3bd"/><path d="M0 0h50M0 25h50M0 0v25M25 25v25" stroke="#c4b99f" stroke-width="1.6"/></pattern>',
    '<pattern id="dg-rock" width="36" height="36" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="36" height="36" fill="#cdc2a8"/><path d="M0 9h36M0 27h36" stroke="#b3a88e" stroke-width="2"/></pattern>',
    symbolDefs(used),
    ...defs,
    paper
      ? '<filter id="dg-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>'
      : '',
    '</defs><rect width="100%" height="100%" fill="#e6dcc3"/>',
  ];
  for (const { frame, body } of parts) {
    out.push(
      `<g transform="translate(${frame.left.toFixed(1)} ${frame.top.toFixed(1)}) scale(${frame.scale.toFixed(4)})"><rect width="${LEVEL_W}" height="${LEVEL_H}" fill="url(#dg-rock)" stroke="${INK}" stroke-width="6"/>${body}</g>`,
    );
  }
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#dg-paper)" opacity=".5"/>');
  out.push('</svg>');
  return out.join('');
}

export function dungeonWarningsDrawn(plan: DungeonPlan): { id: string; problem: 'cramped' | 'moved' }[] {
  return buildDungeon(plan).flatMap(l => [...l.cramped.map(id => ({ id, problem: 'cramped' as const })), ...l.moved.map(id => ({ id, problem: 'moved' as const }))]);
}
