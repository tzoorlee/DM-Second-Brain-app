'use client';

import { useRef, useState } from 'react';
import type { CampaignLanguage } from '../../utils/campaign-language';
import { defaultDungeon } from '../../utils/dungeon/check';
import type { DungeonPlan } from '../../utils/dungeon/plan';
import { newSeed } from '../../utils/watabou';
import { atlasApi } from './api';
import { change, History, start } from './region-edit';

// The dungeon open in the editor
export interface OpenDungeon {
  key: number;
  // null until it is saved as a map
  id: string | null;
  name: string;
  // The dungeon's page; none for a map generated without one
  place: string | null;
  // The map has a picture of its own: saving replaces it, once the DM says so
  replaces: boolean;
  history: History<DungeonPlan>;
  // As saved in the atlas; null for a new one
  saved: DungeonPlan | null;
  // The level whose rooms the side list shows
  level: string;
  asking: boolean;
  // What the AI left out
  notes: string[];
  // The AI's answer that the page is not a dungeon
  notDungeon: string | null;
  error: string;
}

export const isDungeonChanged = (open: OpenDungeon) => open.saved === null || open.history.now !== open.saved;

// The same level after the plan is replaced, else the first
const levelAfter = (plan: DungeonPlan, level: string) => (plan.levels.some(l => l.id === level) ? level : plan.levels[0].id);

// Kept apart from the editor, like a building: Player Safe closes the editor at once, and the
// DM finds the work again after. An answer for a dungeon closed meanwhile is dropped.
// language: the campaign's, for the names of new rooms
export function useDungeon(language: CampaignLanguage = 'en') {
  const [dungeon, setDungeon] = useState<OpenDungeon | null>(null);
  const keys = useRef(0);

  // first: a generated dungeon, not saved yet
  const open = (map: { id: string | null; name: string; place: string | null; replaces: boolean }, plan: DungeonPlan | null = null, first?: DungeonPlan) => {
    const now = plan ?? first ?? defaultDungeon('crypt', newSeed(), 'built', language);
    const next: OpenDungeon = { ...map, key: ++keys.current, history: start(now), saved: plan, level: now.levels[0].id, asking: false, notes: [], notDungeon: null, error: '' };
    setDungeon(next);
    return next;
  };

  const update = (key: number, to: (open: OpenDungeon) => Partial<OpenDungeon>) => setDungeon(c => (c?.key === key ? { ...c, ...to(c) } : c));

  // fresh: a new dungeon from the wiki. Else, with a request, the dungeon changed.
  // match: Make it match the wiki
  const ask = async (from: OpenDungeon, request: string | null, fresh = false, match = false): Promise<boolean> => {
    const { key, place, history: { now } } = from;
    if (place === null) {
      update(key, () => ({ error: 'The AI reads the map’s page: this map has none.' }));
      return false;
    }
    update(key, () => ({ asking: true, notes: [], notDungeon: null, error: '' }));
    try {
      const idea = await atlasApi.proposeDungeon(place, fresh ? null : now, request, match);
      if (!idea.plan) {
        update(key, () => ({ asking: false, notDungeon: idea.notDungeon ?? 'The AI says this page is not a dungeon.' }));
        return false;
      }
      const plan = idea.plan;
      const same = JSON.stringify(plan) === JSON.stringify(now);
      update(key, c => ({
        asking: false,
        notes: same ? ['Nothing changed.', ...idea.dropped] : idea.dropped,
        history: same ? c.history : change(c.history, plan),
        level: levelAfter(plan, c.level),
      }));
      return true;
    } catch (err) {
      update(key, () => ({ asking: false, error: (err as Error).message }));
      return false;
    }
  };

  const close = () => setDungeon(null);

  return { dungeon, open, ask, update, close, language };
}

export type DungeonTools = ReturnType<typeof useDungeon>;
