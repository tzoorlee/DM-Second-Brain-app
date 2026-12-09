import type { Point } from '../region/geography';
import { placeSymbol, symbolDefs, TopSymbol } from '../symbols/top';
import { BuiltFloor, buildInterior, floorOutline } from './build';
import type { InteriorPlan, Level, RoomKind } from './plan';

// Draws a building's floors side by side, lowest on the left, in the paper and ink of the
// other maps. No names and no text: the Atlas's labels carry the floors' and rooms' names.

export const INTERIOR_WIDTH = 3000;
export const INTERIOR_HEIGHT = 2000;

const INK = '#5d5348';
const MARGIN = 120;
const GAP = 140;
// Room for the floor's name above it
const TOP = 220;
const OUTER = 14;
const INNER = 6;

const WOOD: RoomKind[] = ['common-room', 'bedroom', 'hall', 'study', 'library', 'shop-floor', 'corridor', 'guard-room', 'chapel', 'barracks'];
const tone = (kind: RoomKind) => (kind === 'stable' ? 'url(#in-straw)' : kind === 'yard' ? '#c4cfa2' : WOOD.includes(kind) ? 'url(#in-planks)' : 'url(#in-flags)');

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');
const bounds = (poly: Point[]) => ({ x0: Math.min(...poly.map(p => p[0])), y0: Math.min(...poly.map(p => p[1])), x1: Math.max(...poly.map(p => p[0])), y1: Math.max(...poly.map(p => p[1])) });

interface Frame {
  id: string;
  level: Level;
  // In picture pixels
  left: number;
  top: number;
  scale: number;
}

// Where each floor goes in the picture: all at one scale, centred
function frames(plan: InteriorPlan): Frame[] {
  const b = bounds(floorOutline(plan));
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  const n = plan.floors.length;
  const scale = Math.min((INTERIOR_WIDTH - 2 * MARGIN - GAP * (n - 1)) / (n * w), (INTERIOR_HEIGHT - MARGIN - TOP) / h);
  const used = n * w * scale + GAP * (n - 1);
  const left = (INTERIOR_WIDTH - used) / 2;
  const top = TOP + (INTERIOR_HEIGHT - MARGIN - TOP - h * scale) / 2;
  return plan.floors.map((f, i) => ({ id: f.id, level: f.level, left: left + i * (w * scale + GAP) - b.x0 * scale, top: top - b.y0 * scale, scale }));
}

// Each floor's place in the picture, in percent
export function floorFrames(plan: InteriorPlan): { id: string; level: Level; x: number; y: number; w: number; h: number }[] {
  const b = bounds(floorOutline(plan));
  return frames(plan).map(f => ({
    id: f.id,
    level: f.level,
    x: ((f.left + b.x0 * f.scale) / INTERIOR_WIDTH) * 100,
    y: ((f.top + b.y0 * f.scale) / INTERIOR_HEIGHT) * 100,
    w: (((b.x1 - b.x0) * f.scale) / INTERIOR_WIDTH) * 100,
    h: (((b.y1 - b.y0) * f.scale) / INTERIOR_HEIGHT) * 100,
  }));
}

// A point of a floor, in percent of the floor, to percent of the picture
export function toPicture(plan: InteriorPlan, floorId: string, [x, y]: [number, number]): [number, number] {
  const f = floorFrames(plan).find(q => q.id === floorId);
  if (!f) return [50, 50];
  return [f.x + (x / 100) * f.w, f.y + (y / 100) * f.h];
}

// A point of the picture, in percent, to percent of a floor: where a pin was dragged to
export function fromPicture(plan: InteriorPlan, floorId: string, [x, y]: [number, number]): [number, number] {
  const f = floorFrames(plan).find(q => q.id === floorId);
  if (!f) return [50, 50];
  const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
  return [clamp(((x - f.x) / f.w) * 100), clamp(((y - f.y) / f.h) * 100)];
}

export function interiorWarnings(plan: InteriorPlan): { id: string; problem: 'cramped' }[] {
  return buildInterior(plan).flatMap(f => f.cramped.map(id => ({ id, problem: 'cramped' as const })));
}

function drawFloor(f: BuiltFloor): string {
  const out: string[] = [];
  out.push(`<path d="${path(f.outline, true)}" fill="#cfc4ab"/>`);
  for (const r of f.rooms) if (r.merged === null) out.push(`<path d="${path(r.poly, true)}" fill="${tone(r.kind)}"/>`);
  // Stairs and trapdoors under the furniture
  for (const s of f.stairs) {
    const b = bounds(s.poly);
    if (s.kind === 'trapdoor') {
      out.push(placeSymbol('trapdoor', [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], (b.x1 - b.x0) / 2));
      continue;
    }
    const across = b.x1 - b.x0 > b.y1 - b.y0;
    const steps: string[] = [];
    for (let t = 15; t < (across ? b.x1 - b.x0 : b.y1 - b.y0); t += 15) steps.push(across ? `M${(b.x0 + t).toFixed(1)} ${b.y0}V${b.y1}` : `M${b.x0} ${(b.y0 + t).toFixed(1)}H${b.x1}`);
    out.push(`<path d="${path(s.poly, true)}" fill="#d8ccb4" stroke="${INK}" stroke-width="2"/><path d="${steps.join('')}" stroke="${INK}" stroke-width="1.2"/>`);
  }
  for (const t of f.things) out.push(placeSymbol(t.kind, t.at, t.size, t.angle));
  // Walls over everything, then the openings in them
  out.push(`<path d="${f.walls.map(w => path(w)).join('')}" stroke="${INK}" stroke-width="${INNER}" stroke-linecap="square"/>`);
  out.push(`<path class="outline" d="${path(f.outline, true)}" fill="none" stroke="${INK}" stroke-width="${OUTER}" stroke-linejoin="miter"/>`);
  for (const w of f.windows) {
    const along = w.angle === 0;
    const [hw, hh] = along ? [18, OUTER / 2 + 1] : [OUTER / 2 + 1, 18];
    out.push(`<rect x="${(w.at[0] - hw).toFixed(1)}" y="${(w.at[1] - hh).toFixed(1)}" width="${2 * hw}" height="${2 * hh}" fill="#e9e0c9" stroke="${INK}" stroke-width="1.5"/>`);
    out.push(`<path d="${along ? `M${(w.at[0] - hw).toFixed(1)} ${w.at[1].toFixed(1)}h${2 * hw}` : `M${w.at[0].toFixed(1)} ${(w.at[1] - hh).toFixed(1)}v${2 * hh}`}" stroke="#8fb4cc" stroke-width="4"/>`);
  }
  for (const d of f.doors) {
    if (d.secret) {
      out.push(placeSymbol('secret-door', d.at, 22, d.angle));
      continue;
    }
    const thick = d.between[1] === null ? OUTER : INNER;
    const along = d.angle === 0;
    const [hw, hh] = along ? [20, thick / 2 + 1] : [thick / 2 + 1, 20];
    out.push(`<rect x="${(d.at[0] - hw).toFixed(1)}" y="${(d.at[1] - hh).toFixed(1)}" width="${2 * hw}" height="${2 * hh}" fill="#d8c9a6"/>`);
    out.push(placeSymbol('door', d.at, 22, d.angle));
  }
  return out.join('');
}

export function drawInterior(plan: InteriorPlan, { paper = true } = {}): string {
  const floors = buildInterior(plan);
  const used = new Set<TopSymbol>(['door', 'trapdoor']);
  for (const f of floors) {
    for (const t of f.things) used.add(t.kind);
    if (f.doors.some(d => d.secret)) used.add('secret-door');
  }
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${INTERIOR_WIDTH}" height="${INTERIOR_HEIGHT}" viewBox="0 0 ${INTERIOR_WIDTH} ${INTERIOR_HEIGHT}"><defs>`,
    '<pattern id="in-planks" width="60" height="16" patternUnits="userSpaceOnUse"><rect width="60" height="16" fill="#c9a878"/><path d="M0 16h60M20 0v8M50 8v8" stroke="#a88a5e" stroke-width="1.2"/></pattern>',
    '<pattern id="in-flags" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#c4bcae"/><path d="M0 0h40M0 20h40M0 0v20M20 20v20" stroke="#a8a094" stroke-width="1.4"/></pattern>',
    '<pattern id="in-straw" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#d9c79f"/><path d="M2 6l8 -3M12 16l8 -3M4 20l6 2" stroke="#b89f6a" stroke-width="1"/></pattern>',
    symbolDefs(used),
    paper
      ? '<filter id="in-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>'
      : '',
    '</defs><rect width="100%" height="100%" fill="#e6dcc3"/>',
  ];
  frames(plan).forEach((fr, i) => out.push(`<g transform="translate(${fr.left.toFixed(1)} ${fr.top.toFixed(1)}) scale(${fr.scale.toFixed(4)})">${drawFloor(floors[i])}</g>`));
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#in-paper)" opacity=".5"/>');
  out.push('</svg>');
  return out.join('');
}
