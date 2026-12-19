'use client';

import { useRef, useState } from 'react';
import type { CampaignLanguage } from '../../utils/campaign-language';
import { defaultInterior } from '../../utils/interior/check';
import type { InteriorPlan } from '../../utils/interior/plan';
import { newSeed } from '../../utils/watabou';
import { atlasApi } from './api';
import { floorAfter } from './interior-edit';
import { change, History, start } from './region-edit';

// The building open in the editor
export interface OpenInterior {
  key: number;
  // null until it is saved as a map
  id: string | null;
  name: string;
  // The building's page; none for a map generated without one
  place: string | null;
  // The map has a picture of its own: saving replaces it, once the DM says so
  replaces: boolean;
  history: History<InteriorPlan>;
  // As saved in the atlas; null for a new one, which has nothing yet
  saved: InteriorPlan | null;
  // The floor on screen
  floor: string;
  asking: boolean;
  // What the AI left out
  notes: string[];
  // The AI's answer that the page is not a building
  notBuilding: string | null;
  error: string;
}

export const isInteriorChanged = (inside: OpenInterior) => inside.saved === null || inside.history.now !== inside.saved;

const groundOf = (plan: InteriorPlan) => plan.floors.find(f => f.level === 'ground')!.id;

// Kept apart from the editor, like a city: Player Safe closes the editor at once, and the DM
// finds the work again after. An answer for a building closed meanwhile is dropped.
// language: the campaign's, for the names of new rooms
export function useInterior(language: CampaignLanguage = 'en') {
  const [inside, setInside] = useState<OpenInterior | null>(null);
  const keys = useRef(0);
  const shown = useRef(0);

  // first: a generated building, not saved yet
  const open = (map: { id: string | null; name: string; place: string | null; replaces: boolean }, plan: InteriorPlan | null = null, first?: InteriorPlan) => {
    const now = plan ?? first ?? defaultInterior('house', newSeed(), language);
    const next: OpenInterior = { ...map, key: ++keys.current, history: start(now), saved: plan, floor: groundOf(now), asking: false, notes: [], notBuilding: null, error: '' };
    setInside(next);
    shown.current = next.key;
    return next;
  };

  const update = (key: number, to: (inside: OpenInterior) => Partial<OpenInterior>) => setInside(c => (c?.key === key ? { ...c, ...to(c) } : c));

  // fresh: a new building from the wiki. Else, with a request, the building changed. Answers
  // 'castle' when the AI says the page is a castle, to draw from above.
  // match: Make it match the wiki
  const ask = async (from: OpenInterior, request: string | null, fresh = false, match = false): Promise<boolean | 'castle'> => {
    const { key, place, history: { now } } = from;
    if (place === null) {
      update(key, () => ({ error: 'The AI reads the map’s page: this map has none.' }));
      return false;
    }
    update(key, () => ({ asking: true, notes: [], notBuilding: null, error: '' }));
    try {
      const idea = await atlasApi.proposeInterior(place, fresh ? null : now, request, match);
      if (idea.castle) {
        update(key, () => ({ asking: false, notBuilding: idea.castle }));
        // Only for the building still open
        return shown.current === key ? 'castle' : false;
      }
      if (!idea.plan) {
        update(key, () => ({ asking: false, notBuilding: idea.notBuilding ?? 'The AI says this page is not a building.' }));
        return false;
      }
      const plan = idea.plan;
      const same = JSON.stringify(plan) === JSON.stringify(now);
      update(key, c => ({
        asking: false,
        notes: same ? ['Nothing changed.', ...idea.dropped] : idea.dropped,
        history: same ? c.history : change(c.history, plan),
        floor: floorAfter(c.history.now, c.floor, plan, fresh),
      }));
      return true;
    } catch (err) {
      update(key, () => ({ asking: false, error: (err as Error).message }));
      return false;
    }
  };

  const close = () => {
    shown.current = 0;
    setInside(null);
  };

  return { inside, open, ask, update, close, language };
}

export type InteriorTools = ReturnType<typeof useInterior>;
