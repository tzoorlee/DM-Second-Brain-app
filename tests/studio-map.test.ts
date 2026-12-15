import { describe, expect, it } from 'vitest';
import { hasMaps, MAP_STEPS } from '../src/app/utils/map-steps';
import { canChange, mapKind, mapState, noPageYet, stepMaps } from '../src/app/components/studio/studio-map';
import type { AtlasView, MapView } from '../src/app/utils/atlas';

const map = (over: Partial<MapView>): MapView => ({ id: 'a', name: 'A', place: null, v: 1, up: null, pins: [], above: true, labels: [], ...over });
const history = [{ n: 1, date: '', what: 'Approved in the World Studio', saved: 'x' }];

describe('the Studio Map tab', () => {
  it('knows the steps with maps', () => {
    expect(MAP_STEPS).toEqual([3, 7, 8]);
    expect(hasMaps(7)).toBe(true);
    expect(hasMaps(4)).toBe(false);
    expect(hasMaps(101, 'prepare')).toBe(true);
    expect(hasMaps(102, 'interlude')).toBe(false);
    expect(hasMaps(103, 'session')).toBe(false);
  });

  it('lists the maps of a step by name', () => {
    const view: AtlasView = {
      maps: [map({ id: 'b', name: 'Bree', studio: 7 }), map({ id: 'x', name: 'Other', studio: 8 }), map({ id: 'a', name: 'ashford', studio: 7 }), map({ id: 'w', name: 'World' })],
      party: null,
    };
    expect(stepMaps(view, 7).map(m => m.id)).toEqual(['a', 'b']);
    expect(stepMaps(view, 3)).toEqual([]);
  });

  it('tells the state of a map', () => {
    expect(mapState(map({}))).toBe('open');
    expect(mapState(map({ locked: true, history, correctable: true }))).toBe('locked-correctable');
    expect(mapState(map({ history, correctable: true }))).toBe('correcting');
    expect(mapState(map({ locked: true, history }))).toBe('locked');
    expect(mapState(map({ history }))).toBe('history');
  });

  it('tells the kind of a drawn map', () => {
    expect(mapKind(map({ region: { outdated: false } }))).toBe('region');
    expect(mapKind(map({ city: { outdated: false, unplanned: [] } }))).toBe('city');
    expect(mapKind(map({ interior: { outdated: false, unplanned: [] } }))).toBe('building');
    expect(mapKind(map({ dungeon: { outdated: false, explored: 0, rooms: 5, unplanned: [] } }))).toBe('dungeon');
    expect(mapKind(map({}))).toBeNull();
  });

  it('knows a Studio map with no page yet', () => {
    expect(noPageYet(map({ studio: 7 }))).toBe(true);
    expect(noPageYet(map({ studio: 3, world: true }))).toBe(false);
    expect(noPageYet(map({ studio: 7, place: { page: 'ashford', title: 'Ashford', relativePath: 'x.md' } }))).toBe(false);
    expect(noPageYet(map({}))).toBe(false);
    expect(noPageYet(undefined)).toBe(false);
  });

  it('lets a map change only while it is open or being corrected', () => {
    expect(['open', 'correcting', 'locked-correctable', 'locked', 'history'].filter(s => canChange(s as never))).toEqual(['open', 'correcting']);
  });

});
