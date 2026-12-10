'use client';

import { useRef, useState } from 'react';
import { defaultCity } from '../../utils/city/check';
import type { CityPlan } from '../../utils/city/plan';
import { newSeed } from '../../utils/watabou';
import { atlasApi } from './api';
import { change, History, start } from './region-edit';

// The city open in the editor
export interface OpenCity {
  key: number;
  // null until it is saved as a map
  id: string | null;
  name: string;
  // The city's page; none for a map generated without one
  place: string | null;
  // The map has a picture of its own: saving replaces it, once the DM says so
  replaces: boolean;
  history: History<CityPlan>;
  // As saved in the atlas; null for a new one, which has nothing yet
  saved: CityPlan | null;
  asking: boolean;
  // What the AI left out
  notes: string[];
  error: string;
}

export const isCityChanged = (city: OpenCity) => city.saved === null || city.history.now !== city.saved;

// Kept apart from the editor, like the land of a region: Player Safe closes the editor at once,
// and the DM finds the work again after. An answer for a city closed meanwhile is dropped.
export function useCity() {
  const [city, setCity] = useState<OpenCity | null>(null);
  const keys = useRef(0);

  // A new one is a city, or a castle when asked
  // first: a generated city, not saved yet
  const open = (map: { id: string | null; name: string; place: string | null; replaces: boolean }, plan: CityPlan | null = null, size: CityPlan['size'] = 'medium', first?: CityPlan) => {
    const now = plan ?? first ?? defaultCity(newSeed(), size);
    const next: OpenCity = { ...map, key: ++keys.current, history: start(now), saved: plan, asking: false, notes: [], error: '' };
    setCity(next);
    return next;
  };

  const update = (key: number, to: (city: OpenCity) => Partial<OpenCity>) => setCity(c => (c?.key === key ? { ...c, ...to(c) } : c));

  // fresh: a new city from the wiki, or a castle. Else, with a request, the city changed;
  // without, what is new.
  // match: Make it match the wiki
  const ask = async (from: OpenCity, request: string | null, fresh = false, castle = false, match = false) => {
    const { key, place, history: { now } } = from;
    if (place === null) {
      update(key, () => ({ error: 'The AI reads the map’s page: this map has none.' }));
      return false;
    }
    update(key, () => ({ asking: true, notes: [], error: '' }));
    try {
      const idea = await atlasApi.proposeCity(place, fresh ? null : now, request, castle, match);
      const same = JSON.stringify(idea.plan) === JSON.stringify(now);
      update(key, c => ({ asking: false, notes: same ? ['Nothing changed.', ...idea.dropped] : idea.dropped, history: same ? c.history : change(c.history, idea.plan) }));
      return true;
    } catch (err) {
      update(key, () => ({ asking: false, error: (err as Error).message }));
      return false;
    }
  };

  return { city, open, ask, update, close: () => setCity(null) };
}

export type CityTools = ReturnType<typeof useCity>;
