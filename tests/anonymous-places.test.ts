import { describe, expect, it } from 'vitest';
import { addAnonymousCityPlace, giveCityPage, moveItem, removeItem } from '../src/app/components/atlas/city-edit';
import { addAnonymousPlace, givePage, movePlace, remove } from '../src/app/components/atlas/region-edit';
import { cityKey, regionKey } from '../src/app/utils/atlas';
import { buildCity } from '../src/app/utils/city/build';
import { CityPlanSchema, cityForPlayers, cleanCityPlan, defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import { cleanGeography, forPlayers, GeographySchema } from '../src/app/utils/region/check';
import { Geography, linePoints, placeKey } from '../src/app/utils/region/geography';

const note = { guess: false, reason: 'why' };
const OLD_LAND: Geography = {
  version: 1, seed: 7, km: 60, ground: 'dry',
  places: [{ page: 'carda', x: 80, y: 36, mark: 'city', ...note }, { page: 'lair', x: 20, y: 80, mark: 'cave', ...note }],
  areas: [{ id: 'a1', kind: 'wood', page: null, points: [[0, 0], [9, 0], [0, 9]], ...note }],
  lines: [{ id: 'l1', kind: 'path', page: null, from: 'carda', to: 'lair', via: [], ...note }],
};
const OLD_CITY: CityPlan = { ...defaultCity(7), places: [{ page: 'palazzo', x: 50, y: 40, landmark: 'palace', ...note }] };
const LAND: Geography = {
  ...OLD_LAND,
  places: [...OLD_LAND.places, { page: null, id: 'p1', x: 40, y: 50, mark: 'village', ...note }],
  lines: [...OLD_LAND.lines, { id: 'l2', kind: 'road', page: null, from: 'p1', to: 'carda', via: [[60, 40]], ...note }],
};
const CITY: CityPlan = { ...OLD_CITY, places: [...OLD_CITY.places, { page: null, id: 'a1', x: 60, y: 55, landmark: 'inn', ...note }] };

describe('places without a page', () => {
  it('keeps the keys of maps saved before', () => {
    expect(GeographySchema.parse(OLD_LAND)).toEqual(OLD_LAND);
    expect(CityPlanSchema.parse(OLD_CITY)).toEqual(OLD_CITY);
    expect(regionKey(forPlayers(OLD_LAND, () => true))).toBe('d6c56619f3a0ecd30242a987774a928c74683bf0b851b9d3ca42c22ff7cb8186');
    expect(cityKey(cityForPlayers(OLD_CITY, () => true))).toBe('66a6eca973fdbb59084e703a7a003047df8181e9b7d25c5a1cb3992ec01d4056');
  });

  it('reads a region place with no page, by its id', () => {
    expect(GeographySchema.parse(LAND)).toEqual(LAND);
    expect(placeKey(LAND.places[2])).toBe('p1');
    expect(linePoints(LAND, LAND.lines[1])).toEqual([[40, 50], [60, 40], [80, 36]]);
    const bad = (places: object[], lines = OLD_LAND.lines) => GeographySchema.safeParse({ ...OLD_LAND, places, lines }).success;
    expect(bad([...OLD_LAND.places, { page: null, x: 1, y: 1, mark: 'none', ...note }])).toBe(false);
    expect(bad([...OLD_LAND.places, { page: 'x', id: 'p1', x: 1, y: 1, mark: 'none', ...note }])).toBe(false);
    expect(bad([...OLD_LAND.places, { page: null, id: 'p1', x: 1, y: 1, mark: 'none', ...note }, { page: null, id: 'p1', x: 2, y: 2, mark: 'none', ...note }])).toBe(false);
    expect(bad(LAND.places, [{ ...LAND.lines[1], from: 'p9' }])).toBe(false);
    // A line with a free end: an anonymous place never matches a null end
    expect(linePoints(LAND, { ...LAND.lines[1], from: null })).toEqual([[60, 40], [80, 36]]);
  });

  it('reads a city place with no page, by its id', () => {
    expect(CityPlanSchema.parse(CITY)).toEqual(CITY);
    const bad = (places: object[]) => CityPlanSchema.safeParse({ ...OLD_CITY, places }).success;
    expect(bad([{ page: null, x: 1, y: 1, landmark: 'inn', ...note }])).toBe(false);
    expect(bad([{ page: 'x', id: 'a1', x: 1, y: 1, landmark: 'inn', ...note }])).toBe(false);
    expect(bad([{ page: null, id: 'a1', x: 1, y: 1, landmark: 'inn', ...note }, { page: null, id: 'a1', x: 2, y: 2, landmark: 'inn', ...note }])).toBe(false);
  });

  it('shows players the places without a page, with no notes', () => {
    const land = forPlayers(LAND, page => page !== 'lair');
    expect(land.places.map(placeKey)).toEqual(['carda', 'p1']);
    expect(land.lines.map(l => l.id)).toEqual(['l2']);
    expect(land.places[1]).toMatchObject({ guess: false, reason: '' });
    const city = cityForPlayers(CITY, () => false);
    expect(city.places).toEqual([{ page: null, id: 'a1', x: 60, y: 55, landmark: 'inn', guess: false, reason: '' }]);
  });

  it('gives a region place a page, and its roads follow; a hidden page hides both', () => {
    const g = givePage(LAND, 'p1', 'borgo');
    expect(g.places[2]).toEqual({ page: 'borgo', x: 40, y: 50, mark: 'village', guess: false, reason: 'why' });
    expect(g.lines[1]).toMatchObject({ from: 'borgo', to: 'carda' });
    expect(GeographySchema.safeParse(g).success).toBe(true);
    const seen = forPlayers(g, page => page !== 'borgo');
    expect(seen.places.map(placeKey)).toEqual(['carda', 'lair']);
    expect(seen.lines.map(l => l.id)).toEqual(['l1']);
    expect(givePage(LAND, 'p1', 'carda')).toBe(LAND);
    expect(givePage(LAND, 'p7', 'borgo')).toBe(LAND);
  });

  it('adds, moves and removes a region place with no page', () => {
    const g = addAnonymousPlace(OLD_LAND, 'inn');
    expect(g.places[2]).toEqual({ page: null, id: 'p1', x: 50, y: 50, mark: 'inn', guess: false, reason: '' });
    expect(placeKey(addAnonymousPlace(g, 'ruin').places[3])).toBe('p2');
    expect(movePlace(LAND, 'p1', 10, 20).places[2]).toMatchObject({ x: 10, y: 20 });
    const gone = remove(LAND, 'p1');
    expect(gone.places.map(placeKey)).toEqual(['carda', 'lair']);
    expect(gone.lines.map(l => l.id)).toEqual(['l1']);
  });

  it('gives a city place a page, and adds, moves and removes one with none', () => {
    const p = giveCityPage(CITY, 'a1', 'locanda');
    expect(p.places[1]).toEqual({ page: 'locanda', x: 60, y: 55, landmark: 'inn', ...note });
    expect(CityPlanSchema.safeParse(p).success).toBe(true);
    expect(giveCityPage(CITY, 'a1', 'palazzo')).toBe(CITY);
    const added = addAnonymousCityPlace(OLD_CITY, 'temple');
    expect(added.places[1]).toEqual({ page: null, id: 'a1', x: 50, y: 50, landmark: 'temple', guess: false, reason: '' });
    expect(moveItem(CITY, 'a1', 30, 30).places[1]).toMatchObject({ x: 30, y: 30 });
    expect(removeItem(CITY, 'a1').places).toHaveLength(1);
  });

  it('draws a place with no page as it draws one with a page', () => {
    const named = { ...CITY, places: [CITY.places[0], { page: 'locanda', x: 60, y: 55, landmark: 'inn' as const, ...note }] };
    const at = (plan: CityPlan) => buildCity(plan).landmarks.map(l => [l.at, l.kind, l.size]);
    expect(at(CITY)).toEqual(at(named));
  });

  it('keeps a place with no page the map had in an AI answer, by its id', () => {
    expect(cleanGeography({ ...OLD_LAND, places: [...OLD_LAND.places, { page: null, id: 'p1', x: 1, y: 1, mark: 'inn', ...note }] }, new Set(['carda', 'lair']), new Set(['p1'])).geography.places[2]).toMatchObject({ page: null, id: 'p1' });
    expect(cleanCityPlan({ ...OLD_CITY, places: [{ page: null, id: 'a1', x: 1, y: 1, landmark: 'inn', ...note }] }, new Set(), new Set(['a1'])).plan.places).toEqual([{ page: null, id: 'a1', x: 1, y: 1, landmark: 'inn', ...note }]);
    // One the map didn't have is left out: players would see it
    expect(cleanCityPlan({ ...OLD_CITY, places: [{ page: null, x: 1, y: 1, landmark: 'inn', ...note }] }, new Set()).plan.places).toEqual([]);
    // The model writes null for a missing id, and may write an empty page
    expect(cleanCityPlan({ ...OLD_CITY, places: [{ page: null, id: null, x: 1, y: 1, landmark: 'inn', ...note }, { page: '', id: 'a3', x: 2, y: 2, landmark: 'temple', ...note }] }, new Set(), new Set(['a3'])).plan.places.map(p => p.id)).toEqual(['a3']);
    expect(cleanGeography({ ...OLD_LAND, places: [...OLD_LAND.places, { page: '', id: 'p4', x: 1, y: 1, mark: 'inn', ...note }] }, new Set(['carda', 'lair']), new Set(['p4'])).geography.places[2]).toMatchObject({ page: null, id: 'p4' });
    // A page not in the wiki is still left out
    expect(cleanCityPlan({ ...OLD_CITY, places: [{ page: 'atlantis', x: 1, y: 1, landmark: 'inn', ...note }] }, new Set()).plan.places).toEqual([]);
  });
});
