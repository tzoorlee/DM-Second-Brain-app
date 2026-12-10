import { placeKey } from '../region/geography';
import type { Point } from '../region/geography';
import { SYMBOLS } from '../region/symbols';
import { buildCity, City, CITY_HEIGHT, CITY_WIDTH, dist, inside, middle, riverWidthFor } from './build';
import { placeSymbol, symbolDefs } from '../symbols/top';
import { drawLand } from './surroundings';
import type { Thing } from './village';
import { Castle, MOAT_WIDTH } from './castle';
import { CityPlan, DistrictKind, Landmark } from './plan';

// Draws a city as SVG, in the watercolour of the region maps. No names and no text: the
// Atlas's pins and labels carry them.

export { CITY_HEIGHT, CITY_WIDTH, riverWidthFor };
export const CITY_SCALE = 3;

const INK = '#5d5348';

const ROOFS: Record<DistrictKind, string[]> = {
  market: ['#b5654a', '#c0705a', '#a95d44'],
  rich: ['#8f5a46', '#a85a43', '#7f4e3e'],
  crafts: ['#b98c5a', '#a8774a', '#c29a66'],
  warehouses: ['#9a8a70', '#8b7d66', '#a39478'],
  homes: ['#c0705a', '#b5654a', '#cf8064'],
  poor: ['#a88d6c', '#98805f', '#b39875'],
  harbour: ['#8c8f86', '#a0786a', '#9c8c74'],
  temple: ['#c9b9a0', '#b9a98f', '#c0705a'],
  castle: ['#9c958a', '#8a847a', '#a8a094'],
  park: ['#b3c99b'],
};

const path = (points: Point[], closed = false) => 'M' + points.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (closed ? 'Z' : '');

export const scaled = (poly: Point[], by: number) => {
  const m = middle(poly);
  return poly.map((p): Point => [m[0] + (p[0] - m[0]) * by, m[1] + (p[1] - m[1]) * by]);
};

// A landmark fills its block; the library's symbol on top says what it is
const BLOCK: Record<Exclude<Landmark, 'none'>, string | null> = {
  palace: '#8f5a46', temple: '#d8ccb4', inn: '#8f6a3f', tower: null, 'wizard-tower': null, keep: '#a8a094', warehouse: '#9a8a70', house: '#a85a43',
  stable: '#8b5e3c', barracks: '#9a7b5c', chapel: '#d8ccb4', hall: '#a8a094',
};

function landmark(l: City['landmarks'][number]): string {
  if (l.kind === 'none') return '';
  const fill = l.poly.length > 2 ? BLOCK[l.kind] : null;
  return (fill ? `<path d="${path(l.poly, true)}" fill="${fill}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>` : '') + placeSymbol(l.kind, l.at, l.size);
}

const STONE = '#cfc5ad';

// The builder's keep, the curtain wall with its walk, round towers, and gatehouses with
// their passage
function drawCastle(c: Castle): string {
  const out: string[] = [];
  if (c.keep) out.push(`<path d="${path(scaled([[c.keep.at[0] - c.keep.size * 0.8, c.keep.at[1] - c.keep.size * 0.8], [c.keep.at[0] + c.keep.size * 0.8, c.keep.at[1] - c.keep.size * 0.8], [c.keep.at[0] + c.keep.size * 0.8, c.keep.at[1] + c.keep.size * 0.8], [c.keep.at[0] - c.keep.size * 0.8, c.keep.at[1] + c.keep.size * 0.8]], 1), true)}" fill="#a8a094" stroke="${INK}" stroke-width="1.6"/>` + placeSymbol('keep', c.keep.at, c.keep.size));
  const d = path(c.wall, true);
  out.push(`<path class="castle-wall" d="${d}" fill="none" stroke="${INK}" stroke-width="22" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${STONE}" stroke-width="16" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#b8ad94" stroke-width="1.2" stroke-dasharray="5 4"/>`);
  c.towers.forEach(([x, y]) => {
    if (c.gatehouses.some(g => dist(g.at, [x, y]) < 50)) return;
    out.push(`<circle class="castle-tower" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="24" fill="${STONE}" stroke="${INK}" stroke-width="2.6"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="#b8ad94" stroke="${INK}" stroke-width="1.2"/>`);
  });
  c.gatehouses.forEach(({ at: [x, y], angle }) => {
    const turn = ((angle * 180) / Math.PI).toFixed(1);
    const [cx, cy] = [x.toFixed(1), y.toFixed(1)];
    out.push(
      `<g class="castle-gate" transform="rotate(${turn} ${cx} ${cy})">` +
        `<rect x="${(x - 22).toFixed(1)}" y="${(y - 30).toFixed(1)}" width="44" height="60" rx="3" fill="${STONE}" stroke="${INK}" stroke-width="2.4"/>` +
        [-30, 30].map(dy => `<circle cx="${(x + 6).toFixed(1)}" cy="${(y + dy).toFixed(1)}" r="16" fill="${STONE}" stroke="${INK}" stroke-width="2.4"/>`).join('') +
        `<rect x="${(x - 24).toFixed(1)}" y="${(y - 7).toFixed(1)}" width="48" height="14" fill="#8d7f66" stroke="${INK}" stroke-width="1.2"/>` +
        `</g>`,
    );
  });
  return out.join('');
}

export function drawCity(plan: CityPlan, { paper = true } = {}): string {
  const city: City = buildCity(plan);
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CITY_WIDTH}" height="${CITY_HEIGHT}" viewBox="0 0 ${CITY_WIDTH} ${CITY_HEIGHT}"><defs>`,
    `${[0, 45, 90, 135].map(a => `<pattern id="city-rows-${a}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(${a})"><path d="M0 3.5h7" stroke="#97a673" stroke-width=".8" opacity=".55"/></pattern>`).join('')}`,
    `<symbol id="city-tree" viewBox="${SYMBOLS['deciduous-1'].viewBox}">${SYMBOLS['deciduous-1'].body}</symbol>`,
    symbolDefs([...city.landmarks.flatMap(l => (l.kind === 'none' ? [] : [l.kind])), ...[...city.things, ...city.lands.flatMap(l => l.things)].map(t => t.kind), ...(city.castle?.keep ? ['keep' as const] : [])]),
    paper
      ? '<filter id="city-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="5" seed="4"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .33 0 0 0 0 .25 .9 0 0 0 -.36"/></filter>'
      : '',
    '</defs><rect width="100%" height="100%" fill="#d3dcbb"/>',
  ];
  const FIELDS = ['#c9d6a6', '#d6dcae', '#bfd09d', '#cfd8a8'];
  city.fields.forEach(f => {
    const d = path(f.poly, true);
    out.push(`<path d="${d}" fill="${FIELDS[Math.floor(f.tone * FIELDS.length)]}" stroke="#b3bf8f" stroke-width=".8"/>`);
    out.push(`<path d="${d}" fill="url(#city-rows-${[0, 45, 90, 135][Math.floor(f.tone * 16) % 4]})"/>`);
  });
  const place = (t: Thing) => placeSymbol(t.kind, t.at, t.size, t.angle);
  // The land around, under the water but the docks
  city.lands.forEach(l => l.kind !== 'docks' && out.push(drawLand(l, INK, place)));
  if (city.sea) {
    out.push(`<path d="${path(city.sea, true)}" fill="none" stroke="#b3cedb" stroke-width="22"/>`, `<path d="${path(city.sea, true)}" fill="#8fb4cc" stroke="#5f869f" stroke-width="4"/>`);
  }
  if (city.river) {
    const w = riverWidthFor(plan);
    out.push(`<path d="${path(city.river)}" fill="none" stroke="#5f869f" stroke-width="${(w + 6).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(city.river)}" fill="none" stroke="#8fb4cc" stroke-width="${w.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  city.lands.forEach(l => l.kind === 'docks' && out.push(drawLand(l, INK, place)));
  if (city.castle?.moat) {
    const d = path(city.castle.moat, true);
    out.push(`<path class="castle-moat" d="${d}" fill="none" stroke="#5f869f" stroke-width="${MOAT_WIDTH + 6}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#8fb4cc" stroke-width="${MOAT_WIDTH}" stroke-linejoin="round"/>`);
  }
  // The town's paving, under houses and streets
  city.cells.forEach(c => c.inside && !c.water && out.push(`<path d="${path(c.poly, true)}" fill="#e6dcc3"/>`));
  // Every edge first, then every road on them: crossings join
  for (const road of city.roads) out.push(`<path d="${path(road)}" fill="none" stroke="#8d7f66" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`);
  // A village's open space is part of its roads: they run into it
  city.plazas.forEach(p => out.push(`<path d="${path(p, true)}" fill="#8d7f66" stroke="#8d7f66" stroke-width="4" stroke-linejoin="round"/>`));
  for (const road of city.roads) out.push(`<path d="${path(road)}" fill="none" stroke="#efe6cf" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`);
  // A castle's courtyard, beaten earth inside the wall
  if (city.castle) out.push(`<path d="${path(city.castle.wall, true)}" fill="#e2d6b8"/>`);
  city.plazas.forEach(p => out.push(`<path d="${path(p, true)}" fill="#efe6cf"/>`));
  for (const street of city.streets) out.push(`<path d="${path(street)}" fill="none" stroke="#f3ecd8" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>`);
  city.piers.forEach(p => out.push(`<path d="${path(p, true)}" fill="#b49a76" stroke="${INK}" stroke-width="1.5"/>`));
  // A deck with a railing on each side
  city.bridges.forEach(({ deck: [a, b, c, d] }) => {
    const rail = (p: Point, q: Point, inwards: Point) => {
      const l = dist(p, inwards) || 1;
      const k = 2.5 / l;
      return path([[p[0] + (inwards[0] - p[0]) * k, p[1] + (inwards[1] - p[1]) * k], [q[0] + (inwards[0] - p[0]) * k, q[1] + (inwards[1] - p[1]) * k]]);
    };
    out.push(`<path d="${path([a, b, c, d], true)}" fill="#d9cfb8" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="${rail(a, b, d)}${rail(d, c, a)}" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`);
  });
  city.cells.forEach(c => c.square && out.push(`<path d="${path(c.poly, true)}" fill="#f3ecd8" stroke="#f3ecd8" stroke-width="2"/>`));
  if (!city.plazas.length) city.squares.forEach(([x, y]) => out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#8fb4cc" stroke="${INK}" stroke-width="1.6"/>`));
  city.yards.forEach(y => out.push(`<path d="${path(y, true)}" fill="#c8d49e" stroke="#a9b57f" stroke-width=".7"/>`));
  for (const h of city.houses) {
    const roofs = ROOFS[h.kind];
    out.push(`<path d="${path(h.poly, true)}" fill="${roofs[Math.floor(h.tone * roofs.length)]}" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(scaled(h.poly, 0.45), true)}" fill="#000" opacity=".08"/>`);
  }
  city.things.forEach(t => out.push(place(t)));
  city.trees.forEach(([x, y]) => out.push(`<use href="#city-tree" x="${(x - 14).toFixed(1)}" y="${(y - 14).toFixed(1)}" width="28" height="28"/>`));
  city.landmarks.forEach(l => out.push(landmark(l)));
  if (city.castle) out.push(drawCastle(city.castle));
  else if (city.wall) {
    const wall = city.wall;
    // Runs of wall on land
    const runs: Point[][] = [];
    let run: Point[] = [];
    for (let k = 0; k <= wall.length; k++) {
      const i = k % wall.length;
      if (city.seaWall[i]) {
        if (run.length > 1) runs.push(run);
        run = [];
      } else run.push(wall[i]);
    }
    if (run.length > 1) runs.push(run);
    const closed = !city.seaWall.some(Boolean);
    for (const r of closed ? [wall] : runs) {
      out.push(`<path d="${path(r, closed)}" fill="none" stroke="${INK}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/><path d="${path(r, closed)}" fill="none" stroke="#d9cfb8" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
    wall.forEach(([x, y], i) => {
      if (!city.seaWall[i] && !city.gates.some(g => dist(g.at, [x, y]) < 40)) out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="#d9cfb8" stroke="${INK}" stroke-width="2"/>`);
    });
  }
  if (city.wall && !city.castle) city.gates.forEach(({ at: [x, y] }) => out.push(`<rect x="${(x - 13).toFixed(1)}" y="${(y - 13).toFixed(1)}" width="26" height="26" rx="3" fill="#d9cfb8" stroke="${INK}" stroke-width="2.5"/><rect x="${(x - 5).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="10" height="10" fill="${INK}"/>`));
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#city-paper)" opacity=".35"/>');
  out.push('</svg>');
  return out.join('');
}

// Places in the water, or outside the walls when their district is inside
export function cityWarnings(plan: CityPlan): { id: string; problem: 'water' | 'outside' | 'dry' }[] {
  const city = buildCity(plan);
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
