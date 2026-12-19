import { NextResponse } from 'next/server';
import { CampaignError } from '../../utils/campaign-error';
import { openIngest } from '../../utils/ingest-sources';
import { factsToLook } from '../../utils/world-facts';
import { followWorld, openWorld, settleMap, settlePage, WorldChange, worldChanges, WorldLink } from '../../utils/world-link';
import { BadRequest, readJson, studioError } from '../studio/common';

// How the open campaign follows its world. For the DM only: nothing is read or taken from
// Player Safe.

export interface WorldNews {
  // null: the open campaign has no world
  world: string | null;
  // What was taken just now, with nothing to ask
  followed: { pages: string[]; maps: string[] };
  changes: WorldChange[];
  problems: string[];
  // Pages and maps changed by the facts of other groups, not brought here
  held: number;
  // What waits for the DM in Bring to the world
  toBring: number;
  // An ingest is open: until it ends nothing is taken
  waiting: boolean;
}

function news(l: WorldLink | null): WorldNews {
  if (!l) return { world: null, followed: { pages: [], maps: [] }, changes: [], problems: [], held: 0, toBring: 0, waiting: false };
  const waiting = openIngest() !== null;
  const followed = waiting ? { pages: [], maps: [] } : followWorld(l);
  const rest = worldChanges(l);
  let toBring = 0;
  try {
    toBring = factsToLook();
  } catch (error) {
    // What arrived must be said all the same
    rest.problems.push((error as Error).message);
  }
  return { world: l.title, followed, ...rest, toBring, waiting };
}

// { mode: "dm" } takes what asks nothing of the DM and answers with the rest. With
// { kind, id, stamp, choice }, the DM's answer to one of them first.
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    if (body.mode !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const l = openWorld()?.link ?? null;
    if (body.choice !== undefined) {
      const { kind, id, stamp, choice, text } = body;
      if (!l) throw new CampaignError('This campaign has no world.', 409);
      if (openIngest()) throw new CampaignError('An ingest is open: finish or discard it first.', 409);
      if (typeof id !== 'string' || typeof stamp !== 'string') throw new BadRequest('Send the id and the stamp of the change.');
      if (kind === 'page' && choice === 'text' && typeof text === 'string') settlePage(l, id, stamp, { text });
      else if (choice !== 'mine' && choice !== 'world') throw new BadRequest('choice is mine, world or text.');
      else if (kind === 'page') settlePage(l, id, stamp, choice);
      else if (kind === 'map') settleMap(l, id, stamp, choice);
      else throw new BadRequest('kind is page or map.');
    }
    return NextResponse.json(news(l));
  } catch (error) {
    return studioError(error);
  }
}
