import type { Point } from '../region/geography';
import { SYMBOLS } from '../region/symbols';
import { buildCity, City, CITY_HEIGHT, CITY_WIDTH, dist, inside, middle, riverWidthFor } from './build';
import { CityPlan, DistrictKind } from './plan';

// Draws a city as SVG, in the watercolour of the region maps. No names and no text: the
// Atlas's pins and labels carry them.

export { CITY_HEIGHT, CITY_WIDTH };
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

// A landmark fills its block; a mark on top says what it is
function landmark(l: City['landmarks'][number]): string {
  const stroke = `stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"`;
  const [x, y] = l.at.map(v => v.toFixed(1));
  const s = l.size;
  const body = (fill: string) => `<path d="${path(l.poly, true)}" fill="${fill}" ${stroke}/>`;
  switch (l.kind) {
    case 'palace':
      return body('#8f5a46') + `<path d="${path(scaled(l.poly, 0.45), true)}" fill="#e9e0c9" ${stroke}/>`;
    case 'temple':
      return body('#d8ccb4') + `<circle cx="${x}" cy="${y}" r="${(s * 0.5).toFixed(1)}" fill="#b9a98f" ${stroke}/>`;
    case 'inn':
      return body('#8f6a3f') + `<circle cx="${x}" cy="${y}" r="${Math.max(3, s * 0.22).toFixed(1)}" fill="#e0b95a" ${stroke}/>`;
    case 'tower':
      return `<circle cx="${x}" cy="${y}" r="${s.toFixed(1)}" fill="#9c958a" ${stroke}/><circle cx="${x}" cy="${y}" r="${(s * 0.45).toFixed(1)}" fill="#7f786e" ${stroke}/>`;
    case 'warehouse':
      return body('#9a8a70') + `<path d="${path(scaled(l.poly, 0.6), true)}" fill="none" stroke="${INK}" stroke-width=".8"/>`;
    case 'house':
      return body('#a85a43');
    case 'none':
      return '';
  }
}

export function drawCity(plan: CityPlan, { paper = true } = {}): string {
  const city: City = buildCity(plan);
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CITY_WIDTH}" height="${CITY_HEIGHT}" viewBox="0 0 ${CITY_WIDTH} ${CITY_HEIGHT}"><defs>`,
    `${[0, 45, 90, 135].map(a => `<pattern id="city-rows-${a}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(${a})"><path d="M0 3.5h7" stroke="#97a673" stroke-width=".8" opacity=".55"/></pattern>`).join('')}`,
    `<symbol id="city-tree" viewBox="${SYMBOLS['deciduous-1'].viewBox}">${SYMBOLS['deciduous-1'].body}</symbol>`,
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
  if (city.sea) {
    out.push(`<path d="${path(city.sea, true)}" fill="none" stroke="#b3cedb" stroke-width="22"/>`, `<path d="${path(city.sea, true)}" fill="#8fb4cc" stroke="#5f869f" stroke-width="4"/>`);
  }
  if (city.river) {
    const w = riverWidthFor(plan);
    out.push(`<path d="${path(city.river)}" fill="none" stroke="#5f869f" stroke-width="${(w + 6).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(city.river)}" fill="none" stroke="#8fb4cc" stroke-width="${w.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  // The town's paving, under houses and streets
  city.cells.forEach(c => c.inside && !c.water && out.push(`<path d="${path(c.poly, true)}" fill="#e6dcc3"/>`));
  for (const road of city.roads) {
    out.push(`<path d="${path(road)}" fill="none" stroke="#8d7f66" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`, `<path d="${path(road)}" fill="none" stroke="#efe6cf" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const street of city.streets) out.push(`<path d="${path(street)}" fill="none" stroke="#f3ecd8" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>`);
  city.piers.forEach(p => out.push(`<path d="${path(p, true)}" fill="#b49a76" stroke="${INK}" stroke-width="1.5"/>`));
  city.bridges.forEach(b => out.push(`<g transform="translate(${b.at[0].toFixed(1)} ${b.at[1].toFixed(1)}) rotate(${((b.angle * 180) / Math.PI).toFixed(1)})"><path d="M-${(riverWidthFor(plan) / 2 + 10).toFixed(1)} -8h${(riverWidthFor(plan) + 20).toFixed(1)}v16h-${(riverWidthFor(plan) + 20).toFixed(1)}z" fill="#d9cfb8" stroke="${INK}" stroke-width="1.8"/></g>`));
  city.cells.forEach(c => c.square && out.push(`<path d="${path(c.poly, true)}" fill="#f3ecd8" stroke="#f3ecd8" stroke-width="2"/>`));
  city.squares.forEach(([x, y]) => out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#8fb4cc" stroke="${INK}" stroke-width="1.6"/>`));
  for (const h of city.houses) {
    const roofs = ROOFS[h.kind];
    out.push(`<path d="${path(h.poly, true)}" fill="${roofs[Math.floor(h.tone * roofs.length)]}" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>`);
    out.push(`<path d="${path(scaled(h.poly, 0.45), true)}" fill="#000" opacity=".08"/>`);
  }
  city.trees.forEach(([x, y]) => out.push(`<use href="#city-tree" x="${(x - 14).toFixed(1)}" y="${(y - 14).toFixed(1)}" width="28" height="28"/>`));
  city.landmarks.forEach(l => out.push(landmark(l)));
  if (city.wall) {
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
  if (city.wall) city.gates.forEach(({ at: [x, y] }) => out.push(`<rect x="${(x - 13).toFixed(1)}" y="${(y - 13).toFixed(1)}" width="26" height="26" rx="3" fill="#d9cfb8" stroke="${INK}" stroke-width="2.5"/><rect x="${(x - 5).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="10" height="10" fill="${INK}"/>`));
  if (paper) out.push('<rect width="100%" height="100%" filter="url(#city-paper)" opacity=".35"/>');
  out.push('</svg>');
  return out.join('');
}

// Places in the water, or outside the walls when their district is inside
export function cityWarnings(plan: CityPlan): { id: string; problem: 'water' | 'outside' }[] {
  const city = buildCity(plan);
  const out: { id: string; problem: 'water' | 'outside' }[] = [];
  for (const p of plan.places) {
    const at: Point = [(p.x * CITY_WIDTH) / 100, (p.y * CITY_HEIGHT) / 100];
    const cell = city.cells.reduce((m, c) => (dist(c.seed, at) < dist(m.seed, at) ? c : m));
    const inDistrict = cell.district >= 0 ? !plan.districts[cell.district].outside : true;
    if (cell.water || (city.sea && inside(at, city.sea))) out.push({ id: p.page, problem: 'water' });
    else if (city.wall && inDistrict && !inside(at, city.wall)) out.push({ id: p.page, problem: 'outside' });
  }
  return out;
}
