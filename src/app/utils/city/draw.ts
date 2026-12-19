import { placeKey } from '../region/geography';
import type { Point } from '../region/geography';
import { buildCity, City, CITY_HEIGHT, CITY_WIDTH, dist, House, inside, middle, riverWidthFor, ROAD, STREET } from './build';
import { area, clip, curve, hash, toLine } from './geometry';
import { placeShade, placeSymbol, symbolDefs, TopSymbol } from '../symbols/top';
import { drawLand, drawStrips, TREES } from './surroundings';
import type { Thing } from './village';
import { MOAT_WIDTH } from './castle';
import { CityPlan, DistrictKind } from './plan';

// Draws a city as SVG, in colour: the district shows in its roofs, and the places that matter
// have roofs no house has. No names and no text: the Atlas's pins and labels carry them.

export { CITY_HEIGHT, CITY_WIDTH, riverWidthFor };
export const CITY_SCALE = 3;

// Which look a picture has. A map saved without one has the first.
export const LOOK = 3;

const INK = '#4a3f35';
const GROUND = '#c9d3a3';
const PAVING = '#e3d7ba';
const WAY = '#f0e5c8';
const EDGE = '#9b8a69';
const WATER = '#8db3c4';
const RIPPLE = '#759fb3';
const WALL = '#cfc6b2';
const GREEN = '#b7c78c';
const TIMBER = '#a98a63';
const DARK = '#2a1a10';

const ROOFS: Record<DistrictKind, string[]> = {
  market: ['#b9583f', '#c4694b', '#a84c37', '#c97a54'],
  rich: ['#8d4a3c', '#9c5443', '#7f4337'],
  crafts: ['#b3784a', '#a66a40', '#c08a58'],
  warehouses: ['#8f7a5e', '#9a8568', '#84705a'],
  homes: ['#bd6247', '#c97455', '#b1573f', '#c58a5f'],
  poor: ['#b09468', '#a3875c', '#bda47a'],
  harbour: ['#8b8378', '#a56b54', '#9a8268'],
  temple: ['#b98f6a', '#b9674d', '#c9a27c'],
  castle: ['#8f8a84', '#9c958a', '#86807a'],
  park: [GREEN],
};

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');
const moved = (points: Point[], x: number, y: number) => points.map((p): Point => [p[0] + x, p[1] + y]);
const fill = (d: string, colour: string, more = '') => (d ? `<path d="${d}" fill="${colour}"${more}/>` : '');
const inked = (width: number) => ` stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"`;
const stroke = (points: Point[], colour: string, width: number, closed = false, more = '') =>
  `<path d="${path(points, closed)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${more}/>`;

// All the roofs at once, a path for each colour: two slopes, the lower in the shade, a ridge, and
// the shadow on the ground
function drawHouses(houses: House[]): string {
  const roofs = new Map<string, string>();
  let [shadow, shade, outline, ridges] = ['', '', '', ''];
  for (const h of houses) {
    const set = ROOFS[h.kind];
    const colour = set[Math.floor(h.tone * set.length)];
    const d = path(h.poly, true);
    roofs.set(colour, (roofs.get(colour) ?? '') + d);
    outline += d;
    shadow += path(moved(h.poly, 2, 3), true);
    let t = h.front;
    if (!t) {
      let long = 0;
      h.poly.forEach((a, i) => {
        const b = h.poly[(i + 1) % h.poly.length];
        const l = dist(a, b);
        if (l > long) [long, t] = [l, [(b[0] - a[0]) / l, (b[1] - a[1]) / l]];
      });
    }
    if (!t) continue;
    const n: Point = t[0] > 0 || (t[0] === 0 && t[1] < 0) ? [-t[1], t[0]] : [t[1], -t[0]];
    const v = h.poly.map(p => p[0] * n[0] + p[1] * n[1]);
    const mid = (Math.min(...v) + Math.max(...v)) / 2;
    const low = clip(h.poly, [-n[0], -n[1]], -mid);
    if (low.length < 3) continue;
    shade += path(low, true);
    const ends = low.filter(p => Math.abs(p[0] * n[0] + p[1] * n[1] - mid) < 0.01);
    if (ends.length > 1) ridges += path([ends[0], ends[ends.length - 1]]);
  }
  return (
    fill(shadow, DARK, ' opacity=".24"') +
    [...roofs].map(([colour, d]) => fill(d, colour)).join('') +
    fill(shade, DARK, ' opacity=".2"') +
    (outline ? `<path d="${outline}" fill="none"${inked(0.85)}/>` : '') +
    (ridges ? `<path d="${ridges}" fill="none" stroke="${INK}" stroke-width=".5" opacity=".7"/>` : '')
  );
}

const ball = ([x, y]: Point, r: number, scale = 1, name = '') =>
  `<circle cx="${(x + 2).toFixed(1)}" cy="${(y + 3).toFixed(1)}" r="${r}" fill="${DARK}" opacity=".24"/><circle${name} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${WALL}"${inked(1.8 * scale)}/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r * 0.55).toFixed(1)}" fill="none"${inked(0.8 * scale)}/>`;

// A passage through the wall, with a tower on each side
function gate(at: Point, angle: number, big: number, name: string): string {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // u along the wall, v out of it
  const on = (u: number, v: number): Point => [at[0] + (v * c - u * s) * big, at[1] + (v * s + u * c) * big];
  const box = (u: number, v: number) => path([on(-u, -v), on(u, -v), on(u, v), on(-u, v)], true);
  return `<g class="${name}">${fill(box(14, 8), WALL, inked(1.8))}${fill(box(5, 9), '#6a5644', inked(1))}${ball(on(-13, 0), 8.5 * big, 1.2)}${ball(on(13, 0), 8.5 * big, 1.2)}</g>`;
}

function drawWall(city: City): string {
  const { castle, wall } = city;
  if (!wall) return '';
  const big = castle ? 1.9 : 1;
  const out: string[] = [];
  const runs = castle ? [{ line: wall, closed: true }] : city.wallRuns;
  runs.forEach(r => out.push(stroke(moved(r.line, 2.5, 4), DARK, 9 * big, r.closed, ' opacity=".24"')));
  runs.forEach(r => out.push(`<path${castle ? ' class="castle-wall"' : ''} d="${path(r.line, r.closed)}" fill="none" stroke="${INK}" stroke-width="${9.5 * big}" stroke-linejoin="round" stroke-linecap="round"/>`, stroke(r.line, WALL, 6.2 * big, r.closed), stroke(r.line, INK, 0.7, r.closed, ' stroke-dasharray="3 3" opacity=".6"')));
  const ends = runs.flatMap(r => (r.closed ? [] : [r.line[0], r.line[r.line.length - 1]]));
  const gates = castle ? castle.gatehouses.map(g => g.at) : city.gates.map(g => g.at);
  const built = (p: Point) => runs.some(r => toLine(p, r.closed ? [...r.line, r.line[0]] : r.line) < 2);
  (castle ? castle.towers : wall.filter((_, i) => i % 2 === 0)).forEach(p => {
    if (!gates.some(g => dist(g, p) < 36 * big * 0.8) && !ends.some(e => dist(e, p) < 24) && built(p)) out.push(ball(p, castle ? 18 : 8, castle ? 1.4 : 1, castle ? ' class="castle-tower"' : ''));
  });
  ends.forEach(p => out.push(ball(p, 8)));
  if (castle) castle.gatehouses.forEach(g => out.push(gate(g.at, g.angle, 1.7, 'castle-gate')));
  else
    city.gates.forEach(({ at }) => {
      const k = wall.reduce((m, a, i) => (toLine(at, [a, wall[(i + 1) % wall.length]]) < toLine(at, [wall[m], wall[(m + 1) % wall.length]]) ? i : m), 0);
      const [a, b] = [wall[k], wall[(k + 1) % wall.length]];
      out.push(gate(at, Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, 1, 'city-gate'));
    });
  return out.join('');
}

function drawBridges(city: City): string {
  return city.bridges
    .map(({ deck: [a, b, c, d] }) => {
      const rail = stroke([a, b], INK, 4.2) + stroke([d, c], INK, 4.2) + stroke([a, b], WALL, 2) + stroke([d, c], WALL, 2);
      return `<g class="city-bridge">${fill(path(moved([a, b, c, d], 3, 5), true), '#1f2d33', ' opacity=".25"')}${fill(path([a, b, c, d], true), WAY)}${rail}</g>`;
    })
    .join('');
}

export function drawCity(plan: CityPlan, { paper = true } = {}): string {
  const city: City = buildCity(plan);
  const village = plan.size === 'village';
  const used: TopSymbol[] = [...TREES, 'fountain', ...city.landmarks.flatMap(l => (l.kind === 'none' ? [] : [l.kind])), ...[...city.things, ...city.lands.flatMap(l => l.things)].map(t => t.kind), ...(city.castle?.keep ? ['keep' as const] : [])];
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CITY_WIDTH}" height="${CITY_HEIGHT}" viewBox="0 0 ${CITY_WIDTH} ${CITY_HEIGHT}"><defs>`,
    symbolDefs(used),
    city.sea ? `<clipPath id="city-sea"><path d="${path(city.sea, true)}"/></clipPath>` : '',
    city.sea && city.river ? `<clipPath id="city-land"><path clip-rule="evenodd" d="M-4000 -4000H6000V6000H-4000Z${path(city.sea, true)}"/></clipPath>` : '',
    paper
      ? '<filter id="city-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>'
      : '',
    `</defs><rect width="100%" height="100%" fill="${GROUND}"/>`,
  ];
  const place = (t: Thing) => placeShade(t.kind, t.at, t.size, t.angle) + placeSymbol(t.kind, t.at, t.size, t.angle);
  const tree = (p: Point, size: number) => {
    const n = hash('tree', Math.round(p[0] * 10), Math.round(p[1] * 10));
    return placeSymbol(TREES[Math.floor(n * 3)], p, size * (0.8 + ((n * 7) % 1) * 0.45));
  };

  out.push(drawStrips(city.fields.map(f => ({ ...f, way: [(f.poly[1][0] - f.poly[0][0]) / dist(f.poly[0], f.poly[1]), (f.poly[1][1] - f.poly[0][1]) / dist(f.poly[0], f.poly[1])] }))));
  // The land around, under the water but the docks
  const onBank = (t: Thing) => t.kind === 'water-mill';
  city.lands.forEach(l => l.kind !== 'docks' && out.push(drawLand({ ...l, things: l.things.filter(t => !onBank(t)) }, INK, place)));

  // The town's ground, up to its wall; its ways, with a verge that fields and pastures stop at
  if (city.castle) out.push(fill(path(city.castle.wall, true), '#ddcfa9'));
  else if (city.wall && !village) out.push(fill(path(city.wall, true), PAVING));
  const paved = city.paving.map(p => path(p, true)).join('');
  if (paved) out.push(`<path d="${paved}" fill="${PAVING}" stroke="${PAVING}" stroke-width="24" stroke-linejoin="round"/>`);
  for (const road of city.roads) out.push(stroke(road, GROUND, ROAD * 2 + 13));
  const plazas = city.plazas.map(p => path(curve(p, 5, true), true));
  // Every edge first, then every road on them: crossings join
  for (const road of city.roads) out.push(stroke(road, EDGE, ROAD * 2 + 2.6));
  plazas.forEach(d => out.push(`<path d="${d}" fill="${EDGE}" stroke="${EDGE}" stroke-width="2.6"/>`));
  for (const road of city.roads) out.push(stroke(road, WAY, ROAD * 2));
  plazas.forEach(d => out.push(fill(d, WAY)));
  for (const street of city.streets) out.push(stroke(street, WAY, STREET * 2));
  city.cells.forEach(c => c.square && out.push(`<path d="${path(c.poly, true)}" fill="${WAY}" stroke="${WAY}" stroke-width="2"/>`));

  city.landmarks.forEach(l => l.poly.length > 2 && out.push(`<path d="${path(l.poly, true)}" fill="${WAY}" stroke="${EDGE}" stroke-width="1"/>`));

  // The water over all of it: squares and paving stop at the bank
  const w = riverWidthFor(plan);
  // A river that flows into the sea: its banks end at the shore, and the shore opens at its mouth
  const mouth = city.sea && city.river ? `<g clip-path="url(#city-land)">${stroke(city.river, '#b4bd88', w + 11)}</g>` : '';
  if (city.sea) {
    out.push(mouth, stroke(city.sea, '#d8cda2', 18, true), fill(path(city.sea, true), WATER, inked(2)), '<g clip-path="url(#city-sea)">');
    // Lines along the shore, the widest first
    for (const w of [76, 50, 30, 14]) out.push(stroke(city.sea, RIPPLE, w + 1.6, true), stroke(city.sea, WATER, w, true));
    out.push('</g>', stroke(city.sea, INK, 2, true));
  }
  if (city.river) {
    if (city.sea) out.push(`<g clip-path="url(#city-land)">${stroke(city.river, INK, w + 3)}</g>`);
    else out.push(stroke(city.river, '#b4bd88', w + 11), stroke(city.river, INK, w + 3));
    const current = [stroke(city.river, RIPPLE, w - 8), stroke(city.river, WATER, w - 9.6), stroke(city.river, RIPPLE, 1.2, false, ' stroke-dasharray="26 18 8 22"')].join('');
    out.push(stroke(city.river, WATER, w), city.sea ? `<g clip-path="url(#city-land)">${current}</g>` : current);
  }
  city.lands.forEach(l => l.things.filter(onBank).forEach(t => out.push(place(t))));
  if (city.castle?.moat) out.push(`<path class="castle-moat" d="${path(city.castle.moat, true)}" fill="none" stroke="${INK}" stroke-width="${MOAT_WIDTH + 3}" stroke-linejoin="round"/>`, stroke(city.castle.moat, WATER, MOAT_WIDTH, true), stroke(city.castle.moat, RIPPLE, MOAT_WIDTH - 8, true), stroke(city.castle.moat, WATER, MOAT_WIDTH - 9.6, true));
  city.lands.forEach(l => l.kind === 'docks' && out.push(drawLand(l, INK, place)));
  city.piers.forEach(p => out.push(fill(path(moved(p, 2, 4), true), '#1f2d33', ' opacity=".25"'), fill(path(p, true), TIMBER, inked(1.3))));
  out.push(drawBridges(city));
  city.fountains.forEach(p => out.push(placeSymbol('fountain', p, 8)));

  // Parks: a lawn, a path over it, a pond
  for (const p of city.parks) {
    out.push(`<path d="${path(curve(p, 4, true), true)}" fill="${GREEN}" stroke="${EDGE}" stroke-width="1"/>`);
    const m = middle(p);
    if (area(p) > 2400 && hash('pond', Math.round(m[0]), Math.round(m[1])) < 0.5) out.push(`<ellipse cx="${m[0].toFixed(1)}" cy="${m[1].toFixed(1)}" rx="13" ry="9" fill="${WATER}"${inked(1)}/>`);
    else if (area(p) > 1500) out.push(stroke([p[0], m, p[Math.floor(p.length / 2)]], WAY, 4));
  }

  // Gardens and courtyards
  let rows = '';
  const greens: string[] = [];
  const shrubs: string[] = [];
  for (const y of city.yards) {
    const m = middle(y);
    const n = hash('yard', Math.round(m[0]), Math.round(m[1]));
    if (village) {
      greens.push(path(y, true));
      const [a, b, , d] = y;
      const on = (u: number, v: number): Point => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v];
      if (n < 0.65) for (let k = 1; k < 5; k++) rows += path([on(0.1, k / 5), on(0.9, k / 5)]);
      else shrubs.push(tree(m, 5));
    } else if (n < 0.72) {
      greens.push(path(y, true));
      if (area(y) > 150 && n < 0.6) for (let k = 0; k < Math.min(3, area(y) / 260); k++) {
        const q = y[Math.floor(hash('shrub', Math.round(m[0]), k) * y.length)];
        const t = 0.15 + hash('by', Math.round(m[1]), k) * 0.35;
        shrubs.push(tree([m[0] + (q[0] - m[0]) * t, m[1] + (q[1] - m[1]) * t], 4));
      }
    }
  }
  if (greens.length) out.push(`<path d="${greens.join('')}" fill="${GREEN}"${village ? ` stroke="${EDGE}" stroke-width=".9"` : ''}/>`);
  if (rows) out.push(`<path d="${rows}" fill="none" stroke="#7f9457" stroke-width="1.3" stroke-dasharray="2.5 1.5"/>`);

  // The trees of a villa's garden stand behind it
  out.push(...shrubs, drawHouses(city.houses));
  city.things.forEach(t => out.push(place(t)));
  city.copses.forEach(p => !city.landmarks.some(l => dist(l.at, p) < l.size + 8) && out.push(tree(p, 7)));
  city.trees.forEach(p => out.push(tree(p, 7.5)));
  for (const l of city.landmarks) {
    if (l.kind === 'none') continue;
    out.push(place({ kind: l.kind, at: l.at, size: l.size, angle: l.angle }));
  }
  if (city.castle?.keep) out.push(place({ kind: 'keep', ...city.castle.keep, angle: 0 }));
  out.push(drawWall(city));
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#city-paper)" opacity=".3"/>');
  out.push('</svg>');
  return out.join('');
}

// Places in the water, or outside the walls when their district is inside
export function cityWarnings(plan: CityPlan): { id: string; problem: 'water' | 'outside' | 'dry' }[] {
  const city = buildCity(plan, { quick: true });
  const out: { id: string; problem: 'water' | 'outside' | 'dry' }[] = [];
  // Docks with no water near
  for (const l of city.lands) if (l.dry) out.push({ id: l.id, problem: 'dry' });
  for (const p of plan.places) {
    const at: Point = [(p.x * CITY_WIDTH) / 100, (p.y * CITY_HEIGHT) / 100];
    const cell = city.cells.reduce((m, c) => (dist(c.seed, at) < dist(m.seed, at) ? c : m));
    // A castle has no districts: what is beyond its wall is outside
    const inDistrict = plan.size !== 'castle' && cell.district >= 0 ? !plan.districts[cell.district].outside : true;
    if (cell.water || (city.sea && inside(at, city.sea))) out.push({ id: placeKey(p), problem: 'water' });
    else if (city.wall && inDistrict && !inside(at, city.wall)) out.push({ id: placeKey(p), problem: 'outside' });
  }
  return out;
}
