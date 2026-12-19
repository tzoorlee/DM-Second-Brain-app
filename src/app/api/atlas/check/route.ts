import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ignoreFindings, lookForMissing, readMapCheck } from '../../../utils/atlas-check';
import { CampaignError } from '../../../utils/campaign-error';
import { getStudioModel } from '../../../utils/studio-model';
import { NO_AI } from '../../ingest/common';
import { BadRequest, readJson, studioError } from '../../studio/common';

// Where a map and its page say different things, secrets included: for the DM only
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.get('mode') !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(readMapCheck(params.get('id') ?? ''));
  } catch (error) {
    return studioError(error);
  }
}

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ignore'), id: z.string(), keys: z.array(z.string().max(1000)).max(200) }),
  // The AI reads the page and the map's plan
  z.object({ action: z.literal('look'), id: z.string() }),
]);

export async function POST(request: Request) {
  try {
    // Other websites can post plain text here, but not JSON
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Unknown request to the map check.');
    if (parsed.data.action === 'ignore') return NextResponse.json(ignoreFindings(parsed.data.id, parsed.data.keys));
    const model = getStudioModel('setup');
    if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
    return NextResponse.json(await lookForMissing(parsed.data.id, model));
  } catch (error) {
    return studioError(error);
  }
}
