import type { CityPlan } from '../../utils/city/plan';
import { DungeonPlan, roomsOf } from '../../utils/dungeon/plan';
import type { InteriorPlan } from '../../utils/interior/plan';
import { Finding, readable } from '../../utils/map-check';
import { removeItem, setItem } from './city-edit';
import { removeRoom as removeDungeonRoom, setRoom as setDungeonRoom, setWay } from './dungeon-edit';
import { removeRoom, setRoom } from './interior-edit';

// What the DM chose for an entry of Map and page. The editor opens with it done and not saved.
// align: the map does as the page. add: the AI adds it. open: only shows it in the editor.
export type Fix = 'align' | 'remove' | 'open' | 'add';

export function fixInterior(plan: InteriorPlan, { item, kind }: Finding, how: Fix): InteriorPlan {
  if (item === null) return plan;
  if (how === 'remove') return removeRoom(plan, item);
  return how === 'align' ? setRoom(plan, item, { secret: kind === 'shown' }) : plan;
}

export function fixDungeon(plan: DungeonPlan, { item, kind }: Finding, how: Fix): DungeonPlan {
  if (item === null) return plan;
  if (how === 'remove') return removeDungeonRoom(plan, item);
  if (how !== 'align') return plan;
  let next = setDungeonRoom(plan, item, { secret: kind === 'shown' });
  if (kind === 'shown') return next;
  // A room players know is reached by a way they know. setWay keeps secret those into what is.
  const ways = next.ways.filter(w => w.from === item || w.to === item);
  const secret = new Set(roomsOf(next).filter(r => r.secret).map(r => r.id));
  if (ways.some(w => !w.secret)) return next;
  for (const w of ways) if (!secret.has(w.from) && !secret.has(w.to)) next = setWay(next, w.id, { secret: false });
  return next;
}

export function fixCity(plan: CityPlan, { item }: Finding, how: Fix): CityPlan {
  if (item === null) return plan;
  if (how === 'remove') return removeItem(plan, item);
  return how === 'align' ? setItem(plan, item, { known: false }) : plan;
}

// In one request, so that the DM looks and saves once
export const addRequest = (findings: Finding[]) =>
  `Add to the map what its page names and the map lacks, and change nothing else:\n${findings.map(({ name, quote, why }) => `- ${name}. The page says: "${readable(quote ?? '')}"${why ? ` ${why}` : ''}`).join('\n')}`.slice(0, 2000);
