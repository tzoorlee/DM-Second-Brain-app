import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseDungeon, playersDungeon, readDungeon, readPlay, saveDungeon, savePlayersPicture } from '../../../utils/atlas';
import { CampaignError } from '../../../utils/campaign-error';
import { BadRequest, readJson, studioError } from '../../studio/common';

// The plan a dungeon is drawn from, and what the party found in it. It has every secret and
// name: for the DM only.
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.get('mode') !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const id = params.get('id') ?? '';
    return NextResponse.json({ plan: readDungeon(id), play: readPlay(id) });
  } catch (error) {
    return studioError(error);
  }
}

const picture = z.string().transform(text => new Uint8Array(Buffer.from(text, 'base64')));
const Action = z.discriminatedUnion('action', [
  // id: the saved map, whose play players have seen; null for a new one
  z.object({ action: z.literal('players'), plan: z.unknown(), id: z.string().nullable() }),
  z.object({
    action: z.literal('save'), id: z.string().nullable(), name: z.string(), place: z.string().nullable(), plan: z.unknown(),
    image: picture, playersImage: picture, playersKey: z.string(), replace: z.boolean(),
    studio: z.int().min(0).optional(), world: z.boolean().optional(),
  }),
  // The players' picture of what the party found, shown at once or not
  z.object({ action: z.literal('picture'), id: z.string(), playersImage: picture, playersKey: z.string(), show: z.boolean() }),
]);

// The browser draws the pictures: it asks first what players may see, then saves
export async function POST(request: Request) {
  try {
    // Other websites can post plain text here, but not JSON
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    // Two pictures of 30 MB as text
    if (Number(request.headers.get('content-length')) > 85 * 1024 * 1024) throw new CampaignError('The pictures are too large.', 413);
    const parsed = Action.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Unknown change to the dungeon.');
    const body = parsed.data;
    if (body.action === 'picture') {
      savePlayersPicture(body.id, body.playersImage, body.playersKey, body.show);
      return NextResponse.json({ ok: true });
    }
    const plan = parseDungeon(body.plan);
    if (body.action === 'save') return NextResponse.json({ id: saveDungeon({ ...body, plan }) });
    return NextResponse.json(playersDungeon(plan, body.id));
  } catch (error) {
    return studioError(error);
  }
}
