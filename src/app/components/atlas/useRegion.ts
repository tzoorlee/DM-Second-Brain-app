'use client';

import { useRef, useState } from 'react';
import type { Geography } from '../../utils/region/geography';
import { newSeed } from '../../utils/watabou';
import { atlasApi } from './api';
import { change, History, start } from './region-edit';

// The land open in the editor
export interface Land {
  key: number;
  // null until it is saved as a map
  id: string | null;
  name: string;
  place: string | null;
  history: History;
  // As saved in the atlas
  saved: Geography;
  asking: boolean;
  // What the AI left out, and why
  notes: string[];
  error: string;
}

const empty = (): Geography => ({ version: 1, seed: newSeed(), km: 60, ground: 'temperate', places: [], areas: [], lines: [] });

export const isEmpty = (g: Geography) => !g.places.length && !g.areas.length && !g.lines.length;

export const isChanged = (land: Land) => land.history.now !== land.saved;

// Keeps the open land apart from the editor: Player Safe closes the editor at once, and the
// DM finds the work again after. An answer for a land closed meanwhile is dropped.
export function useRegion() {
  const [land, setLand] = useState<Land | null>(null);
  const keys = useRef(0);

  // first: a generated land, not saved yet
  const open = (map: { id: string | null; name: string; place: string | null }, geography = empty(), first?: Geography) => {
    const next: Land = { ...map, key: ++keys.current, history: start(first ?? geography), saved: geography, asking: false, notes: [], error: '' };
    setLand(next);
    return next;
  };

  const update = (key: number, to: (land: Land) => Partial<Land>) => setLand(l => (l?.key === key ? { ...l, ...to(l) } : l));

  // Without a request, an empty land is drawn from the wiki, and another gets what is new
  // match: Make it match the wiki
  const ask = async (from: Land, request: string | null, match = false) => {
    const { key, place, history: { now } } = from;
    update(key, () => ({ asking: true, notes: [], error: '' }));
    try {
      const idea = await atlasApi.proposeRegion(place, isEmpty(now) ? null : now, request, match);
      const notes = [...idea.skipped.map(s => `${s.page}: ${s.why}`), ...idea.dropped];
      const same = JSON.stringify(idea.geography) === JSON.stringify(now);
      update(key, l => ({ asking: false, notes: same ? ['Nothing changed.', ...notes] : notes, history: same ? l.history : change(l.history, idea.geography) }));
      return true;
    } catch (err) {
      update(key, () => ({ asking: false, error: (err as Error).message }));
      return false;
    }
  };

  return { land, open, ask, update, close: () => setLand(null) };
}

export type RegionTools = ReturnType<typeof useRegion>;
