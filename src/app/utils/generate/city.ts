import { buildCity, CITY_HEIGHT, CITY_WIDTH, inside } from '../city/build';
import { random } from '../city/geometry';
import { cityWarnings } from '../city/draw';
import { CityPlace, CityPlan, District, DistrictKind, freeCityId, Gate, Landmark, MAX_CITY, Square, Surrounding, SurroundingKind } from '../city/plan';
import type { Choice } from './choice';

// A village, town or city from its size, water and walls: districts, gates, squares, its
// landmarks and the land around, with no names. The app builds streets and houses from them.

type CityChoice = Extract<Choice, { what: 'city' }>;
type Size = CityChoice['size'];

const plain = { guess: false, reason: '' };
const named = { name: '', known: false, ...plain };
// 10 of x is as far as 15 of y
const ASPECT = 1.5;
const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;

const WALLED: Record<Size, number> = { village: 0, town: 0.4, small: 0.6, medium: 0.8, large: 0.95 };
const DISTRICTS: Record<Size, [number, number]> = { village: [0, 3], town: [2, 4], small: [4, 5], medium: [5, 7], large: [7, 9] };
const GATES: Record<Size, [number, number]> = { village: [1, 3], town: [2, 3], small: [2, 3], medium: [3, 4], large: [3, 5] };
// How far from the middle districts, gates and the land around stand, in x
const REACH: Record<Size, { district: number; gate: number; land: [number, number] }> = {
  village: { district: 11, gate: 14, land: [20, 34] },
  town: { district: 12, gate: 18, land: [26, 38] },
  small: { district: 14, gate: 20, land: [30, 40] },
  medium: { district: 16, gate: 24, land: [33, 42] },
  large: { district: 18, gate: 28, land: [36, 44] },
};
// Kinds districts are drawn from, the first ones more often
const KINDS: DistrictKind[] = ['homes', 'homes', 'homes', 'crafts', 'crafts', 'poor', 'poor', 'rich', 'temple', 'warehouses', 'park'];
const VILLAGE_KINDS: DistrictKind[] = ['homes', 'homes', 'crafts', 'poor'];
const VILLAGE_LAND: SurroundingKind[] = ['fields', 'fields', 'pasture', 'orchard', 'vineyard', 'mill', 'wood', 'graveyard', 'marsh'];
const CITY_LAND: SurroundingKind[] = ['fields', 'fields', 'pasture', 'graveyard', 'mill', 'quarry', 'vineyard', 'orchard', 'wood'];

export function generateCity(choice: CityChoice, seed: number): CityPlan {
  const { size } = choice;
  const next = random(seed, 'city', size, choice.water, choice.walls);
  const between = ([lo, hi]: [number, number]) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const village = size === 'village';

  const waterKind = choice.water !== 'any' ? choice.water : (([w, x]) => (w < 0.45 ? 'none' : x))([next(), next() < 0.55 ? 'river' : 'coast'] as const);
  const angle = Math.round(next() * 72) * 5;
  const water = { kind: waterKind, angle, harbour: waterKind === 'coast' && !village && next() < 0.75 };
  const walls = !village && (choice.walls === 'yes' || (choice.walls === 'any' && next() < WALLED[size]));
  const reach = REACH[size];
  // A point `far` of x from the middle, toward an angle (0 east, 90 north)
  const toward = (a: number, far: number, from: [number, number] = [50, 50]): [number, number] => [
    round(from[0] + far * Math.cos((a * Math.PI) / 180)),
    round(from[1] - far * Math.sin((a * Math.PI) / 180) * ASPECT),
  ];
  const sea = water.kind === 'coast' ? angle : null;
  const offSea = (a: number) => sea === null || Math.abs((((a - sea) % 360) + 540) % 360 - 180) > 60;
  const spin = next() * 360;

  const squares: Square[] = [{ id: 's1', x: round(50 + (next() - 0.5) * 6), y: round(50 + (next() - 0.5) * 6), ...plain }];
  if ((size === 'medium' || size === 'large') && next() < 0.5) {
    const [x, y] = toward(spin + 180, reach.district * 0.9);
    squares.push({ id: 's2', x, y, ...plain });
  }

  // Districts: the market in the middle, the others round it
  const districts: District[] = [];
  const far = (x: number, y: number) => districts.every(d => Math.hypot(d.x - x, (d.y - y) / ASPECT) >= 10.5);
  const addDistrict = (kind: DistrictKind, x: number, y: number, outside = false) => {
    if (districts.length >= MAX_CITY.districts || !far(x, y)) return false;
    districts.push({ id: freeCityId('d', districts), kind, x, y, outside, ...named });
    return true;
  };
  const count = between(DISTRICTS[size]);
  if (count > 0 && !village) addDistrict('market', squares[0].x, squares[0].y);
  if (water.harbour) addDistrict('harbour', ...toward(angle, reach.district));
  else if (water.kind === 'coast' && !village) addDistrict('warehouses', ...toward(angle, reach.district));
  if (size === 'large' && walls && next() < 0.4) addDistrict('castle', ...toward(spin + 90, reach.district * 1.1));
  for (let tries = 0; districts.length < count && tries < 40; tries++) {
    const a = spin + (tries * 360) / Math.max(count, 3) + (next() - 0.5) * 30;
    const d = reach.district * (0.75 + next() * 0.5);
    if (!offSea(a)) continue;
    let kind = village ? pick(VILLAGE_KINDS) : pick(KINDS);
    // One park at most: a large one looks like a hole in the city
    if (kind === 'park' && districts.some(d => d.kind === 'park')) kind = 'homes';
    // A poor borough sometimes stands outside the walls, by a gate
    const outside = walls && (kind === 'poor' || kind === 'homes') && next() < 0.2;
    addDistrict(kind, ...toward(a, outside ? reach.gate * 1.15 : d), outside);
  }

  // Gates, toward the roads; none on the sea
  const gates: Gate[] = [];
  const gateCount = Math.min(MAX_CITY.gates, between(GATES[size]));
  for (let i = 0, tries = 0; gates.length < gateCount && tries < 24; tries++, i++) {
    const a = spin + 45 + (i * 360) / gateCount + (next() - 0.5) * 25;
    if (!offSea(a)) continue;
    const [x, y] = toward(a, reach.gate * (0.9 + next() * 0.2));
    if (gates.some(g => Math.hypot(g.x - x, (g.y - y) / ASPECT) < 12)) continue;
    gates.push({ id: freeCityId('g', gates), x, y, road: null, ...named });
  }

  // Landmarks, with no page: in a district of theirs, else by the main square
  const places: CityPlace[] = [];
  const near = (kinds: DistrictKind[]) => districts.find(d => kinds.includes(d.kind) && !d.outside && !places.some(p => Math.hypot(p.x - d.x, (p.y - d.y) / ASPECT) < 4));
  const addPlace = (landmark: Landmark, kinds: DistrictKind[]) => {
    const home = near(kinds) ?? (districts.length ? pick(districts.filter(d => !d.outside).concat()) : undefined);
    const [cx, cy] = home ? [home.x, home.y] : [squares[0].x, squares[0].y];
    const [x, y] = toward(next() * 360, 3 + next() * 3, [cx, cy]);
    places.push({ page: null, id: freeCityId('a', places), x, y, landmark, ...plain });
  };
  if (village) {
    if (next() < 0.6) addPlace('inn', []);
    if (next() < 0.5) addPlace('chapel', []);
  } else {
    addPlace('temple', ['temple']);
    addPlace('inn', ['market', 'homes']);
    if (size !== 'town' && next() < 0.5) addPlace('inn', ['crafts', 'poor']);
    if (water.kind !== 'none') addPlace('warehouse', ['harbour', 'warehouses']);
    if (size === 'large') addPlace('palace', ['castle', 'rich']);
    else if (size === 'medium' && next() < 0.3) addPlace('palace', ['rich']);
    if (size !== 'town' && next() < 0.3) addPlace('tower', ['rich', 'crafts']);
    if ((size === 'medium' || size === 'large') && next() < 0.12) addPlace('wizard-tower', ['rich', 'park']);
  }

  // The land around, beyond the houses and off the sea
  const surroundings: Surrounding[] = [];
  const addLand = (kind: SurroundingKind, a: number, d: number, landSize: Surrounding['size']) => {
    const [x, y] = toward(a, d);
    surroundings.push({ id: freeCityId('l', surroundings), kind, x, y, size: landSize, page: null, ...plain });
  };
  const lands = village ? between([2, 4]) : between([1, 3]);
  for (let i = 0, tries = 0; i < lands && tries < 20; tries++) {
    const a = spin + 20 + (tries * 360) / (lands + 1) + (next() - 0.5) * 30;
    if (!offSea(a)) continue;
    const kind = pick(village ? VILLAGE_LAND : CITY_LAND);
    addLand(kind, a, reach.land[0] + next() * (reach.land[1] - reach.land[0]), next() < 0.5 ? 'small' : 'large');
    i++;
  }

  const plan: CityPlan = { version: 1, seed, size, walls, water, squares, districts, gates, places, surroundings };
  // A fishing village's docks, on the shore toward the sea
  if (village && water.kind === 'coast') {
    const shore = shoreFrom(plan);
    if (shore !== null) surroundings.unshift({ id: freeCityId('l', surroundings), kind: 'docks', x: toward(angle, shore)[0], y: toward(angle, shore)[1], size: 'small', page: null, ...plain });
  }
  return settle(plan);
}

// Places the builder finds in the water or beyond the wall move toward the main square, or go
export function settle(plan: CityPlan): CityPlan {
  let p = plan;
  for (let round = 0; round < 6; round++) {
    const wrong = cityWarnings(p);
    if (!wrong.length) return p;
    const ids = new Set(wrong.map(w => w.id));
    const [sx, sy] = [p.squares[0].x, p.squares[0].y];
    const closer = <T extends { x: number; y: number }>(item: T): T => ({ ...item, x: Math.round((item.x + (sx - item.x) * 0.35) * 10) / 10, y: Math.round((item.y + (sy - item.y) * 0.35) * 10) / 10 });
    p = {
      ...p,
      places: p.places.map(q => (ids.has(q.id!) ? closer(q) : q)),
      surroundings: p.surroundings.map(l => (ids.has(l.id) ? (round < 5 ? { ...l, ...towardWater(p, l) } : l) : l)),
    };
  }
  const wrong = new Set(cityWarnings(p).map(w => w.id));
  return { ...p, places: p.places.filter(q => !wrong.has(q.id!)), surroundings: p.surroundings.filter(l => !wrong.has(l.id)) };
}

// How far from the middle, in x, the sea begins toward its angle
function shoreFrom(plan: CityPlan): number | null {
  const sea = buildCity({ ...plan, surroundings: [] }, { quick: true }).sea;
  if (!sea) return null;
  const a = (plan.water.angle * Math.PI) / 180;
  for (let d = 8; d < 60; d += 1) {
    const [x, y] = [50 + d * Math.cos(a), 50 - d * Math.sin(a) * ASPECT];
    if (inside([(x * CITY_WIDTH) / 100, (y * CITY_HEIGHT) / 100], sea)) return Math.max(8, d - 2);
  }
  return null;
}

// Docks with no water near go further out, toward the sea
function towardWater(p: CityPlan, l: Surrounding): { x: number; y: number } {
  const a = (p.water.angle * Math.PI) / 180;
  return { x: round(l.x + 5 * Math.cos(a)), y: round(l.y - 5 * Math.sin(a) * ASPECT) };
}
