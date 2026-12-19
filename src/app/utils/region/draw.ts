import { hash, random } from '../city/geometry';
import { Area, AreaKind, Geography, Place, placeKey, Point } from './geography';
import { bend, distance, HEIGHT, isPans, keepClear, Layout, layOut, NOTHING, onLand, OUTSIDE, path, round, spread, toPixels, WIDTH } from './ground';
import { ashore, MARK_DRAWINGS, MARK_SCALE, MARK_SIZES } from './marks';
import { drawSymbol, FADES, HILL, INK, SIZES, STONE, SymbolKind, variant } from './symbols';
import { layWays, River, riverWidth, Way } from './ways';

// Draws a region as SVG, in colour. The same geography always gives the same picture, and a
// change only touches what is near it: so the players' picture, drawn without hidden places, has
// no gap where they are. No names and no text: the Atlas's pins carry them.

export { HEIGHT, WIDTH };

// Which look a picture has. A map saved without one has the first.
export const LOOK = 2;

const GROUND: Record<Geography['ground'], string> = { temperate: '#c9d3a3', dry: '#e2d3a0', cold: '#d3dac8' };
const [SEA, LAKE, VERGE] = ['#7fa8bc', '#93b9c8', '#a9cad5'];
const [ROAD, ROAD_EDGE, TRACK] = ['#f0e5c8', '#8a7757', '#7d6747'];
const FIELDS = ['#d9c98f', '#c4cf8b', '#cdbd78', '#b4c478'];

const n1 = (n: number) => n.toFixed(1);

// --- What stands where

export interface Standing {
  at: Point;
  size: number;
  kind: SymbolKind;
  variant: number;
}

export interface Field {
  strips: { poly: Point[]; tone: number }[];
  middle: Point;
}

export interface Land {
  layout: Layout;
  rivers: River[];
  ways: Way[];
  bridges: ReturnType<typeof layWays>['bridges'];
  symbols: Standing[];
  fields: Field[];
  // Where each mark is drawn: by the water, a little inland of its point
  marks: { place: Place; at: Point }[];
}

type Free = ReturnType<typeof keepClear>;

// Strips of fields around cities and villages, on open land only
function layFields(g: Geography, layout: Layout, marks: Land['marks'], free: Free): Field[] {
  const fields: Field[] = [];
  for (const { place, at } of marks) {
    if (place.mark !== 'city' && place.mark !== 'town' && place.mark !== 'village') continue;
    const r = random(g.seed, 'fields', placeKey(place));
    const city = place.mark !== 'village';
    for (let k = 0; k < (city ? 30 : 18); k++) {
      const [a, far] = [r() * Math.PI * 2, (city ? 70 : 50) + r() * (city ? 70 : 48)];
      const middle: Point = [at[0] + Math.cos(a) * far * 1.15, at[1] + Math.sin(a) * far * 0.85];
      const [turn, n, w, h] = [r() * Math.PI, 3 + Math.floor(r() * 3), 9.5, 32 + r() * 12];
      const tones = Array.from({ length: n }, () => Math.floor(r() * FIELDS.length));
      const point = (x: number, y: number): Point => [middle[0] + x * Math.cos(turn) - y * Math.sin(turn), middle[1] + (x * Math.sin(turn) + y * Math.cos(turn)) * 0.82];
      const x0 = (-n * w) / 2;
      const strips = tones.map((tone, i) => ({ tone, poly: [point(x0 + i * w, -h / 2), point(x0 + (i + 1) * w, -h / 2), point(x0 + (i + 1) * w, h / 2), point(x0 + i * w, h / 2)] }));
      const test = [middle, ...strips.flatMap(s => s.poly)];
      if (fields.some(f => distance(f.middle, middle) < 50) || !test.every(p => layout.top(p) === NOTHING && free(p, 8) && onLand(layout, p))) continue;
      fields.push({ middle, strips });
    }
  }
  return fields;
}

function layLand(g: Geography): Land {
  const layout = layOut(g);
  const { shapes, top, isWater } = layout;
  const marks = g.places.map(place => ({ place, at: ashore(layout, place) }));
  const { rivers, ways, bridges } = layWays(layout, g, marks);
  const free = keepClear([
    ...[...rivers, ...ways].flatMap(l => l.shape.map(at => ({ at, room: 8 }))),
    ...marks.map(({ place, at }) => ({ at, room: 10 + MARK_SIZES[place.mark][0] * 0.9 })),
  ]);
  const fields = layFields(g, layout, marks, free);
  const symbols: Standing[] = [];
  const put = (at: Point, size: number, kind: SymbolKind, t: number) => symbols.push({ at, size, kind, variant: variant(kind, t) });

  // Nothing that matters on it, nor hidden behind it
  const clear = (at: Point, kind: 'mountain' | 'peak' | 'hill', size: number) => {
    const [w, h] = SIZES[kind]!.map(v => v * size);
    const steps = Math.ceil(w / 22);
    for (let row = 0; row <= 3; row++) {
      const half = w * (1 - row / 3.6);
      for (let k = -steps; k <= steps; k++) {
        const p: Point = [at[0] + (half * k) / steps, at[1] - (h * row) / 3];
        if (isWater(top(p)) || !free(p, 14)) return false;
      }
    }
    return true;
  };
  // How much of what is around belongs to the same area: 1 in the middle, less at the edge
  const depth = (at: Point, i: number) => {
    let n = 0;
    for (let k = 0; k < 16; k++) {
      const r = 22 + (k % 4) * 22;
      const t = top([at[0] + Math.cos(k * 1.1) * r, at[1] + Math.sin(k * 1.1) * r]);
      if (t === i || t === OUTSIDE) n++;
    }
    return n / 16;
  };
  const tree = (at: Point, size: number, r: number, t: number) =>
    put(at, size, g.ground === 'cold' ? (r < 0.85 ? 'fir' : 'broadleaf') : g.ground === 'dry' ? (r < 0.55 ? 'broadleaf' : 'acacia') : r < 0.82 ? 'broadleaf' : 'fir', t);

  g.areas.forEach((area, i) => {
    const each = (gapX: number, gapY: number, draw: (at: Point, pick: (n: number) => number) => void) => {
      for (const { at, pick } of spread(`${g.seed}|${area.id}`, gapX, gapY, shapes[i])) if (top(at) === i && onLand(layout, at)) draw(at, pick);
    };
    switch (area.kind) {
      case 'mountains': {
        const range: Standing[] = [];
        each(78, 44, (at, pick) => {
          const d = depth(at, i);
          const size = 0.5 + 0.6 * d * d + pick(2) * 0.18;
          if (range.some(m => distance(m.at, at) < 34)) return;
          if (d > 0.45 && clear(at, 'mountain', size)) range.push({ at, size, kind: 'mountain', variant: variant('mountain', pick(3)) });
          else if (clear(at, 'peak', 0.75 + pick(2) * 0.3)) range.push({ at, size: 0.75 + pick(2) * 0.3, kind: 'peak', variant: variant('peak', pick(3)) });
        });
        // No peak or two on their own, far from the range they belong to
        const groups: Standing[][] = [];
        for (const m of range) {
          const near = groups.filter(group => group.some(o => distance(o.at, m.at) < 100));
          for (const group of near) groups.splice(groups.indexOf(group), 1);
          groups.push([...near.flat(), m]);
        }
        const most = Math.max(...groups.map(group => group.length));
        symbols.push(...groups.filter(group => group.length >= Math.min(3, most)).flat());
        break;
      }
      case 'hills':
        each(62, 38, (at, pick) => {
          const size = 0.75 + depth(at, i) * 0.45 + pick(2) * 0.15;
          if (pick(4) < 0.9 && clear(at, 'hill', size)) put(at, size, 'hill', pick(3));
        });
        break;
      case 'wood':
        each(14.5, 9.5, (at, pick) => {
          if (free(at, 14)) tree(at, 0.85 + pick(2) * 0.35, pick(3), pick(4));
        });
        break;
      case 'snow':
        each(44, 30, (at, pick) => {
          if (pick(5) > 0.8 || !free(at, 14)) return;
          put(at, 0.9 + pick(2) * 0.3, 'snowfir', pick(4));
          const by: Point = [at[0] + 13, at[1] + 5];
          if (pick(6) < 0.5 && top(by) === i && free(by, 14)) put(by, 0.8, 'snowfir', pick(7));
        });
        break;
      case 'marsh':
        each(36, 22, (at, pick) => {
          if (pick(5) < 0.85 && free(at, 22)) put(at, 0.8 + pick(2) * 0.4, 'reeds', 0);
        });
        break;
      case 'desert':
        each(64, 36, (at, pick) => {
          if (pick(5) < 0.75 && free(at, 60)) put(at, 0.7 + pick(2) * 0.6, 'dune', 0);
        });
    }
  });

  // Groups of trees and grass on open land
  const open = (at: Point, room: number) => top(at) === NOTHING && onLand(layout, at) && free(at, room) && fields.every(f => distance(f.middle, at) > 38);
  for (const { at, pick } of spread(`${g.seed}|copses`, 105, 78)) {
    if (top(at) !== NOTHING || pick(2) > 0.62) continue;
    const many = g.ground === 'dry' ? 1 : 1 + Math.floor(pick(3) * 4);
    for (let k = 0; k < many; k++) {
      const p: Point = [at[0] + (pick(10 + k) - 0.5) * 34, at[1] + (pick(20 + k) - 0.5) * 20];
      if (open(p, 16)) tree(p, 0.85 + pick(30 + k) * 0.3, pick(40 + k), pick(50 + k));
    }
  }
  for (const { at, pick } of spread(`${g.seed}|grass`, 62, 46)) if (pick(2) < 0.5 && open(at, 14)) put(at, 0.7 + pick(3) * 0.4, 'tuft', 0);
  return { layout, rivers, ways, bridges, symbols, fields, marks };
}

// The last lands laid out: the picture and the editor's outlines ask for the same one
const laid = new WeakMap<Geography, Land>();

// Never change a geography after this
export function buildLand(g: Geography): Land {
  let land = laid.get(g);
  if (!land) laid.set(g, (land = layLand(g)));
  return land;
}

// --- The picture

const PAPER =
  '<filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/>' +
  '<feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>';

const blur = (id: string, by: number) => `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${by}"/></filter>`;
const stroke = (d: string, colour: string, width: number | string, more = '') =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${more}/>`;

// In parts, each a little wider than the one before. In the sea only its mouth is seen.
function drawRiver({ top, isWater }: Layout, { shape }: River, colour: string, extra: number, more = ''): string {
  const parts = 24;
  const dry = shape.map(p => top(p) !== OUTSIDE && !isWater(top(p)));
  return Array.from({ length: parts }, (_, i) => {
    const [from, to] = [Math.floor((i * shape.length) / parts), Math.floor(((i + 1) * shape.length) / parts)];
    let drawn = '';
    for (let k = from; k < to; k++) if (k + 1 < shape.length && (dry[k - 1] || dry[k] || dry[k + 1] || dry[k + 2])) drawn += (drawn.endsWith(path([shape[k]]).slice(1)) ? '' : path([shape[k]])) + 'L' + path([shape[k + 1]]).slice(1);
    return drawn && stroke(drawn, colour, n1(riverWidth(i / parts) + extra)).replace('<path', `<path${more}`);
  }).join('');
}

// Pools of brine on a salt flat
function drawPools(g: Geography, { layout, symbols }: Land, free: Free, area: Area, i: number): string {
  let drawn = '';
  for (const { at, pick } of spread(`${g.seed}|${area.id}|pools`, 105, 60, layout.shapes[i])) {
    const size = 6 + pick(2) * 15;
    if (pick(3) > 0.5 || layout.top(at) !== i || !free(at, size * 3) || symbols.some(s => distance(s.at, at) < size * 2)) continue;
    const pool = Array.from({ length: 9 }, (_, k): Point => {
      const radius = size * (0.65 + pick(10 + k) * 0.5);
      return [at[0] + Math.cos((k * 2 * Math.PI) / 9) * radius * 1.5, at[1] + Math.sin((k * 2 * Math.PI) / 9) * radius * 0.7];
    });
    drawn += `<path d="${path(round(pool, true), true)}" fill="#bcd6dd" stroke="#8d9a96"/>`;
  }
  return drawn;
}

// Pans where salt is made, in rows; ruined ones with gaps
function drawPans(g: Geography, { layout }: Land, free: Free, area: Area, i: number): string {
  const ruined = area.kind === 'ruined-pans';
  const colours = ruined ? ['#c9cfc4', '#dcdfd4', '#b7c4c2'] : ['#f6f8f5', '#dcebee', '#bfd9e0'];
  const { noise, top } = layout;
  let drawn = '';
  for (let y = 0; y < HEIGHT; y += 19) {
    for (let x = 0; x < WIDTH; x += 27) {
      if (hash(g.seed, area.id, x, y) < (ruined ? 0.3 : 0.05)) continue;
      const middle = bend(noise, [x + 11, y + 7], 60, 0);
      if (top(middle) !== i || !free(middle, 22)) continue;
      const pan = ([[x, y], [x + 23, y], [x + 23, y + 15], [x, y + 15]] as Point[]).map(p => bend(noise, p, 60, 0));
      drawn += `<path d="${path(pan, true)}" fill="${colours[Math.floor(hash(g.seed, y, x) * 3)]}" stroke="${ruined ? '#8d8573' : '#7f7a66'}" stroke-width="1.2"/>`;
    }
  }
  return drawn;
}

function drawWater(land: Land, g: Geography): string {
  const { shapes, isWater, top } = land.layout;
  const waters = g.areas.flatMap((area, i) => {
    const [xs, ys] = [0, 1].map(axis => shapes[i].map(p => p[axis]));
    const box = [xs, ys].map(v => [v.reduce((m, n) => Math.min(m, n)), v.reduce((m, n) => Math.max(m, n))]);
    return isWater(i) ? [{ i, box, d: path(shapes[i], true), lake: area.kind === 'lake' }] : [];
  });
  // Waters that touch are one: first every shore, then the water, then the shallows, not in another water
  let drawn = waters.map(w => stroke(w.d, INK, 4)).join('');
  drawn += waters.map(w => `<path d="${w.d}" fill="${w.lake ? LAKE : SEA}" fill-rule="evenodd"/>`).join('');
  for (const w of waters) {
    const others = waters.filter(o => o !== w && o.box.every(([from, to], axis) => from < w.box[axis][1] && to > w.box[axis][0]));
    drawn += `<clipPath id="land-in-${w.i}"><path d="${w.d}" clip-rule="evenodd"/></clipPath>`;
    if (waters.some(o => o !== w)) drawn += `<clipPath id="land-off-${w.i}"><path d="M-900-900H2400V1900H-900z${w.d}" clip-rule="evenodd"/></clipPath>`;
    const rings = w.lake ? stroke(w.d, VERGE, 9) : stroke(w.d, '#86aec1', 110) + stroke(w.d, '#8fb6c7', 64) + stroke(w.d, '#a5c8d4', 26);
    drawn += others.reduce((inner, o) => `<g clip-path="url(#land-off-${o.i})">${inner}</g>`, `<g clip-path="url(#land-in-${w.i})">${rings}</g>`);
  }
  let waves = '';
  for (const { at, pick } of spread(`${g.seed}|waves`, 120, 80)) {
    const i = top(at);
    const far = i >= 0 && g.areas[i].kind === 'sea' && [[62, 0], [-62, 0], [0, 56], [0, -56]].every(([x, y]) => [i, OUTSIDE].includes(top([at[0] + x, at[1] + y])));
    if (far && pick(4) < 0.5) waves += `M${n1(at[0] - 12)} ${n1(at[1])}q4-5 8 0t8 0t8 0`;
  }
  return drawn + (waves ? stroke(waves, '#a9cad8', 1.3, ' opacity=".7"') : '');
}

function drawWays({ ways, bridges }: Land): string {
  const roads = ways.filter(w => w.line.kind === 'road').map(w => path(w.shape));
  return (
    // A path that joins a road goes under it
    ways.filter(w => w.line.kind === 'path').map(w => stroke(path(w.shape), TRACK, 2.4, ' stroke-dasharray="7 6"')).join('') +
    roads.map(d => stroke(d, ROAD_EDGE, 7.8)).join('') + roads.map(d => stroke(d, ROAD, 5.2)).join('') +
    bridges.map(({ at, turn, reach }) => {
      const [l, long] = [n1(-reach), n1(2 * reach)];
      return (
        `<g transform="translate(${n1(at[0])} ${n1(at[1])}) rotate(${n1((turn * 180) / Math.PI)})"><path d="M${l} -4.5h${long}v9h-${long}z" fill="${STONE}"/>` +
        stroke(`M${n1(-reach - 2)} -6.5l2 2h${long}l2 -2M${n1(-reach - 2)} 6.5l2 -2h${long}l2 2`, INK, 1.7) + '</g>'
      );
    }).join('')
  );
}

// The paper grain is slow to draw: leave it out while something is dragged
export function drawRegion(g: Geography, { paper = true } = {}): string {
  const land = buildLand(g);
  const { shapes } = land.layout;
  const free = keepClear([
    ...[...land.rivers, ...land.ways].flatMap(l => l.shape.map(at => ({ at, room: 8 }))),
    ...land.marks.map(({ place, at }) => ({ at, room: 10 + MARK_SIZES[place.mark][0] * 0.9 })),
  ]);
  const wash = (kind: AreaKind, colour: string, opacity: number) =>
    g.areas.map((a, i) => (a.kind === kind ? `<path d="${path(shapes[i], true)}" fill="${colour}" fill-rule="evenodd" opacity="${opacity}"/>` : '')).join('');
  const each = (wanted: (kind: AreaKind) => boolean, draw: typeof drawPans) => g.areas.map((a, i) => (wanted(a.kind) ? draw(g, land, free, a, i) : '')).join('');

  const used = new Map(land.symbols.map(s => [`land-${s.kind}-${s.variant}`, s]));
  // What is nearer is drawn over what is behind it
  const standing = [
    ...land.symbols.map(s => ({ y: s.at[1], drawn: `<use href="#land-${s.kind}-${s.variant}" transform="translate(${n1(s.at[0])} ${n1(s.at[1])}) scale(${s.size.toFixed(2)})"/>` })),
    ...land.marks.filter(m => m.place.mark !== 'none').map(({ place, at }) => ({
      y: at[1] + MARK_SIZES[place.mark][1],
      drawn: `<g transform="translate(${n1(at[0])} ${n1(at[1])}) scale(${MARK_SCALE})">${MARK_DRAWINGS[place.mark]}</g>`,
    })),
  ].sort((a, b) => a.y - b.y);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><defs>`,
    ...[...used].map(([id, s]) => `<g id="${id}">${drawSymbol(s.kind, s.variant)}</g>`),
    `${FADES}${blur('land-soft', 14)}${blur('land-edge', 4)}${paper ? PAPER : ''}</defs>`,
    `<rect width="100%" height="100%" fill="${GROUND[g.ground]}"/>`,
    `<g filter="url(#land-soft)">${wash('mountains', '#b3ad88', 0.75)}${wash('hills', HILL, 0.8)}</g>`,
    `<g filter="url(#land-edge)">${wash('wood', '#a9bd7c', 0.8)}${wash('desert', '#ecd79a', 1)}${wash('snow', '#f5f7f6', 1)}${wash('marsh', '#a9c0a0', 0.9)}${wash('salt', '#f3f0e6', 1)}${wash('pans', '#d8d2b8', 0.8)}${wash('ruined-pans', '#c9c4a8', 0.8)}</g>`,
    each(kind => kind === 'salt', drawPools),
    // The bank of a river stops at the shore, and its water goes on into the sea
    ...land.rivers.map(r => drawRiver(land.layout, r, INK, 2.6)),
    drawWater(land, g),
    ...land.rivers.map(r => drawRiver(land.layout, r, LAKE, 0, ' class="river"')),
    each(isPans, drawPans),
    land.fields.map(f => f.strips.map(s => `<path d="${path(s.poly, true)}" fill="${FIELDS[s.tone]}" stroke="#8f8a5c" stroke-width=".8"/>`).join('')).join(''),
    drawWays(land),
    ...standing.map(s => s.drawn),
    paper ? '<rect width="100%" height="100%" filter="url(#paper)" opacity=".22"/>' : '',
    '</svg>',
  ].join('');
}

// Areas and lines as they are drawn, in percent, for the editor to click on
export function outlines(g: Geography): Record<string, Point[]> {
  const { layout, rivers, ways } = buildLand(g);
  const toPercent = ([x, y]: Point): Point => [(x * 100) / WIDTH, (y * 100) / HEIGHT];
  return Object.fromEntries([...g.areas.map((a, i) => [a.id, layout.shapes[i].map(toPercent)]), ...[...rivers, ...ways].map(l => [l.line.id, l.shape.map(toPercent)])]);
}

// The keys (page, or id when there is none) of the places that stand in a sea or a lake
export function inWater(g: Geography, places: Place[] = g.places): string[] {
  const { top, isWater } = layOut(g);
  return places.filter(p => isWater(top(toPixels([Math.min(p.x, 99.9), Math.min(p.y, 99.9)])))).map(placeKey);
}
