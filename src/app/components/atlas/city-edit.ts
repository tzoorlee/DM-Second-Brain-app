import { CityPlace, CityPlan, District, freeCityId, Gate, Landmark, MAX_CITY, Square, Surrounding, SurroundingKind } from '../../utils/city/plan';
import { placeKey } from '../../utils/region/geography';

// The editor's changes to a city's plan. Each gives a new plan, or the same one when the change
// can't be made. Squares, districts and gates go by id, places by page (or id, when they have none).

type Item = Square | District | Gate | CityPlace | Surrounding;

const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
// What the DM decides is no longer a guess
const sure = { guess: false };
const added = { guess: false, reason: '' };

const idOf = (item: Item) => ('landmark' in item ? placeKey(item) : item.id);

export function findItem(plan: CityPlan, id: string): Item | undefined {
  return [...plan.squares, ...plan.districts, ...plan.gates, ...plan.places, ...plan.surroundings].find(item => idOf(item) === id);
}

type Change = Partial<Omit<District, 'id' | 'kind'>> & Partial<Omit<Gate, 'id'>> & Partial<Omit<CityPlace, 'page'>> & Partial<Omit<Surrounding, 'id' | 'kind' | 'page'>> & {
  kind?: District['kind'] | SurroundingKind;
  page?: string | null;
};

export function setItem(plan: CityPlan, id: string, to: Change): CityPlan {
  if (!findItem(plan, id)) return plan;
  const clean = to.name === undefined ? to : { ...to, name: to.name.slice(0, MAX_CITY.name) };
  const set = <T extends Item>(list: T[]): T[] => list.map(item => (idOf(item) === id ? { ...item, ...pick(item, clean), ...sure } : item));
  return { ...plan, squares: set(plan.squares), districts: set(plan.districts), gates: set(plan.gates), places: set(plan.places), surroundings: set(plan.surroundings) };
}

// Only the fields the item has
// A place is known by its page, which never changes here (giveCityPage gives one)
const pick = (item: Item, to: object) => Object.fromEntries(Object.entries(to).filter(([key]) => key in item && !((key === 'page' || key === 'id') && 'landmark' in item)));

export const moveItem = (plan: CityPlan, id: string, x: number, y: number) => setItem(plan, id, { x: round(x), y: round(y) });

export function removeItem(plan: CityPlan, id: string): CityPlan {
  // A city has a square
  if (plan.squares.length === 1 && plan.squares[0].id === id) return plan;
  return {
    ...plan,
    squares: plan.squares.filter(s => s.id !== id),
    districts: plan.districts.filter(d => d.id !== id),
    gates: plan.gates.filter(g => g.id !== id),
    places: plan.places.filter(p => placeKey(p) !== id),
    surroundings: plan.surroundings.filter(l => l.id !== id),
  };
}

export const addSquare = (plan: CityPlan): CityPlan =>
  plan.squares.length >= MAX_CITY.squares ? plan : { ...plan, squares: [...plan.squares, { id: freeCityId('s', plan.squares), x: 50, y: 50, ...added }] };

export const addDistrict = (plan: CityPlan): CityPlan =>
  plan.districts.length >= MAX_CITY.districts
    ? plan
    : { ...plan, districts: [...plan.districts, { id: freeCityId('d', plan.districts), name: 'New district', kind: 'homes', x: 50, y: 50, outside: false, known: false, ...added }] };

export const addGate = (plan: CityPlan): CityPlan =>
  plan.gates.length >= MAX_CITY.gates
    ? plan
    : { ...plan, gates: [...plan.gates, { id: freeCityId('g', plan.gates), name: 'New gate', x: 50, y: 20, road: null, known: false, ...added }] };

export function addCityPlace(plan: CityPlan, page: string, type?: string): CityPlan {
  if (plan.places.length >= MAX_CITY.places || plan.places.some(p => p.page === page)) return plan;
  return { ...plan, places: [...plan.places, { page, x: 50, y: 50, landmark: type === 'dungeon' ? 'tower' : 'house', ...added }] };
}

// A place with no wiki page yet: the temple, an inn
export const addAnonymousCityPlace = (plan: CityPlan, landmark: Landmark): CityPlan =>
  plan.places.length >= MAX_CITY.places ? plan : { ...plan, places: [...plan.places, { page: null, id: freeCityId('a', plan.places), x: 50, y: 50, landmark, ...added }] };

// The page a place with none now has: its id goes
export function giveCityPage(plan: CityPlan, id: string, page: string): CityPlan {
  const place = plan.places.find(p => p.page === null && p.id === id);
  if (!place || plan.places.some(p => p.page === page) || plan.surroundings.some(l => l.page === page)) return plan;
  return {
    ...plan,
    places: plan.places.map(p => {
      if (p !== place) return p;
      const named = { ...p, page };
      delete named.id;
      return named;
    }),
  };
}

export const addSurrounding = (plan: CityPlan, kind: SurroundingKind): CityPlan =>
  plan.surroundings.length >= MAX_CITY.surroundings
    ? plan
    : { ...plan, surroundings: [...plan.surroundings, { id: freeCityId('l', plan.surroundings), kind, x: 50, y: 80, size: 'large', page: null, ...added }] };

// A castle is always walled. Districts stay in the plan, unseen, for a castle turned back
// into a town.
export function setCastle(plan: CityPlan, on: boolean): CityPlan {
  if (on) return { ...plan, size: 'castle', walls: true };
  const rest = { ...plan, size: plan.size === 'castle' ? 'medium' : plan.size };
  delete rest.moat;
  return rest;
}

// Only a plan with a moat holds the field: plans without stay as they were saved
export function setMoat(plan: CityPlan, on: boolean): CityPlan {
  const rest = { ...plan };
  delete rest.moat;
  return on ? { ...rest, moat: true } : rest;
}
