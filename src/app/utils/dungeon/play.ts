import { DungeonPlan, DungeonPlay, roomsOf, Way } from './plan';

export interface PlayChange {
  what: 'explored' | 'known' | 'found';
  id: string;
  on: boolean;
}

const toggle = (list: string[], id: string, on: boolean) =>
  (on ? [...new Set([...list, id])] : list.filter(x => x !== id)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const ends = (w: Way) => [w.from, w.to];

// An explored room players see joined to no other, though a secret way goes to one they explored
export function isApart(play: DungeonPlay, plan: DungeonPlan, id: string): boolean {
  const ways = plan.ways.filter(w => ends(w).includes(id));
  const explored = (w: Way) => ends(w).every(r => play.explored.includes(r));
  return play.explored.includes(id) && ways.some(explored) && !ways.some(w => explored(w) && (!w.secret || play.found.includes(w.id)));
}

// One click at the table. Exploring a secret room finds it, and the way in when there is only
// one it can be; losing it un-explores it.
// Throws for an id the plan doesn't have, or a found that isn't a secret.
export function setPlay(play: DungeonPlay, plan: DungeonPlan, { what, id, on }: PlayChange): DungeonPlay {
  const room = roomsOf(plan).find(r => r.id === id);
  const way = plan.ways.find(w => w.id === id);
  if (what === 'found' ? !(room?.secret || way?.secret) : !room) throw new Error(`Nothing to mark ${what}: ${id}.`);
  const next = { ...play, [what]: toggle(play[what], id, on) };
  if (what === 'explored' && on && room!.secret) next.found = toggle(next.found, id, true);
  if (what === 'explored' && on && isApart(next, plan, id)) {
    const ways = plan.ways.filter(w => ends(w).includes(id));
    const taken = ways.filter(w => ends(w).every(r => next.explored.includes(r)));
    if (taken.length === 1 && ways.every(w => w.secret)) next.found = toggle(next.found, taken[0].id, true);
  }
  if (what === 'found' && !on && room) next.explored = toggle(next.explored, id, false);
  return next;
}
