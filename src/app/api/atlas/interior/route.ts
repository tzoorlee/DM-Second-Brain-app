import { NextResponse } from 'next/server';
import { z } from 'zod';
import { interiorKey, parseInterior, playersInterior, readInterior, saveInterior } from '../../../utils/atlas';
import { CampaignError } from '../../../utils/campaign-error';
import { BadRequest, readJson, studioError } from '../../studio/common';

// The plan a building is drawn from. It has the secret rooms and every name: for the DM only.
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.get('mode') !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(readInterior(params.get('id') ?? ''));
  } catch (error) {
    return studioError(error);
  }
}

const picture = z.string().transform(text => new Uint8Array(Buffer.from(text, 'base64')));
const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('players'), plan: z.unknown() }),
  z.object({
    action: z.literal('save'), id: z.string().nullable(), name: z.string(), place: z.string().nullable(), plan: z.unknown(),
    image: picture, playersImage: picture, playersKey: z.string(), replace: z.boolean(),
    studio: z.int().min(0).optional(), world: z.boolean().optional(),
  }),
]);

// The browser draws both pictures: it asks first what players may see, then saves
export async function POST(request: Request) {
  try {
    // Other websites can post plain text here, but not JSON
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    // Two pictures of 30 MB as text
    if (Number(request.headers.get('content-length')) > 85 * 1024 * 1024) throw new CampaignError('The pictures are too large.', 413);
    const parsed = Action.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Unknown change to the building.');
    const plan = parseInterior(parsed.data.plan);
    if (parsed.data.action === 'save') return NextResponse.json({ id: saveInterior({ ...parsed.data, plan }) });
    const players = playersInterior(plan);
    return NextResponse.json({ plan: players, key: interiorKey(players) });
  } catch (error) {
    return studioError(error);
  }
}
