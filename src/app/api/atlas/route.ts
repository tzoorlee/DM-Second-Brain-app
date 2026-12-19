import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  atlasView, cancelUnlock, deleteMap, finishCorrection, lockMap, refuseTie, removePin, removePlayersImage, restoreVersion, saveVersion, setParty, setPin, unlockMap, updateMap,
} from '../../utils/atlas';
import { CampaignError } from '../../utils/campaign-error';
import { hiddenFromPlayers } from '../../utils/vault';
import { BadRequest, readJson, studioError } from '../studio/common';

// The maps and pins one mode may see. Anything other than an explicit DM request is
// treated as player-safe.
export async function GET(request: Request) {
  try {
    const mode = new URL(request.url).searchParams.get('mode') === 'dm' ? 'dm' : 'player';
    if (hiddenFromPlayers(mode)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(atlasView(mode));
  } catch (error) {
    return studioError(error);
  }
}

const id = z.string();
const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('update'), id, name: z.string().optional(), place: z.string().nullable().optional(), shown: z.boolean().optional() }),
  z.object({ action: z.literal('pin'), id, page: z.string(), x: z.number(), y: z.number() }),
  z.object({ action: z.literal('unpin'), id, page: z.string() }),
  z.object({ action: z.literal('party'), party: z.object({ map: z.string(), x: z.number(), y: z.number() }).nullable() }),
  z.object({ action: z.literal('remove-players-image'), id }),
  z.object({ action: z.literal('delete'), id }),
  // The history of a map: Lock makes version 1, Save version the next one
  z.object({ action: z.literal('lock'), id, date: z.string(), what: z.string() }),
  z.object({ action: z.literal('unlock'), id }),
  z.object({ action: z.literal('save-version'), id, date: z.string(), what: z.string() }),
  z.object({ action: z.literal('cancel'), id }),
  // A Studio map before play: version 1 becomes the map as it is now
  z.object({ action: z.literal('finish-correction'), id }),
  // Not this one: a Studio map is not the map of that page
  z.object({ action: z.literal('not-this-one'), id, page: z.string() }),
  z.object({ action: z.literal('restore'), id, n: z.int().min(1), date: z.string(), what: z.string() }),
]);
export type AtlasAction = z.infer<typeof Action>;

// The DM's changes. Pages and maps are named, never given as paths.
export async function POST(request: Request) {
  try {
    // Other websites can post plain text here, but not JSON
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    const parsed = Action.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Unknown change to the atlas.');
    const a = parsed.data;
    if (a.action === 'update') updateMap(a.id, a);
    else if (a.action === 'pin') setPin(a.id, a.page, a.x, a.y);
    else if (a.action === 'unpin') removePin(a.id, a.page);
    else if (a.action === 'party') setParty(a.party);
    else if (a.action === 'remove-players-image') removePlayersImage(a.id);
    else if (a.action === 'lock') lockMap(a.id, a);
    else if (a.action === 'unlock') unlockMap(a.id);
    else if (a.action === 'save-version') saveVersion(a.id, a);
    else if (a.action === 'cancel') cancelUnlock(a.id);
    else if (a.action === 'finish-correction') finishCorrection(a.id);
    else if (a.action === 'not-this-one') refuseTie(a.id, a.page);
    else if (a.action === 'restore') restoreVersion(a.id, a.n, a);
    else deleteMap(a.id);
    return NextResponse.json(atlasView('dm'));
  } catch (error) {
    return studioError(error);
  }
}
