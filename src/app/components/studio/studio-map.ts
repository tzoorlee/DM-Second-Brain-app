import type { AtlasView, MapView } from '../../utils/atlas';

// The maps made in a Studio step, by name
export const stepMaps = (view: AtlasView, n: number): MapView[] =>
  view.maps.filter(m => m.studio === n).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

// open: never locked, free to change. correcting: unlocked before play, version 1 to rewrite.
// locked-correctable: locked, and may still be corrected. locked: locked, changes make a new
// version. history: unlocked after play, its next version is saved in the Atlas.
export type MapState = 'open' | 'correcting' | 'locked-correctable' | 'locked' | 'history';

export function mapState(map: MapView): MapState {
  if (map.locked) return map.correctable ? 'locked-correctable' : 'locked';
  if (!map.history) return 'open';
  return map.correctable ? 'correcting' : 'history';
}

// What a drawn map was drawn from
export const mapKind = (map: MapView): 'region' | 'city' | 'building' | 'dungeon' | null =>
  map.region ? 'region' : map.city ? 'city' : map.interior ? 'building' : map.dungeon ? 'dungeon' : null;

// A map made in the World Studio for a place whose page the ingest hasn't written yet. Not the
// whole world: an Atlas map with no page is the world map, and its editors offer every place.
export const noPageYet = (map: MapView | undefined) => map !== undefined && map.studio !== undefined && map.place === null && !map.world;

// Another, Make it match the draft and Keep work only on a map free to change
export const canChange = (state: MapState) => state === 'open' || state === 'correcting';

