import { DungeonPlan, DungeonPlay, roomsOf } from './plan';

export interface PlayChange {
  what: 'explored' | 'known' | 'found';
  id: string;
  on: boolean;
}

const toggle = (list: string[], id: string, on: boolean) =>
  (on ? [...new Set([...list, id])] : list.filter(x => x !== id)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

// One click at the table. Exploring a secret room finds it; losing it un-explores it.
// Throws for an id the plan doesn't have, or a found that isn't a secret.
export function setPlay(play: DungeonPlay, plan: DungeonPlan, { what, id, on }: PlayChange): DungeonPlay {
  const room = roomsOf(plan).find(r => r.id === id);
  const way = plan.ways.find(w => w.id === id);
  if (what === 'found' ? !(room?.secret || way?.secret) : !room) throw new Error(`Nothing to mark ${what}: ${id}.`);
  const next = { ...play, [what]: toggle(play[what], id, on) };
  if (what === 'explored' && on && room!.secret) next.found = toggle(next.found, id, true);
  if (what === 'found' && !on && room) next.explored = toggle(next.explored, id, false);
  return next;
}
