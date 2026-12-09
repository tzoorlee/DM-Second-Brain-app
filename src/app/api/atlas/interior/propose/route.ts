import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseInterior } from '../../../../utils/atlas';
import { CampaignError } from '../../../../utils/campaign-error';
import { proposeInterior } from '../../../../utils/interior-ai';
import { getStudioModel } from '../../../../utils/studio-model';
import { getCampaignRoot } from '../../../../utils/vault';
import { NO_AI } from '../../../ingest/common';
import { BadRequest, readJson, studioError } from '../../../studio/common';

const Body = z.object({ place: z.string().min(1), current: z.unknown(), request: z.string().max(2000).nullable() });

// The AI's idea of a building. Nothing is saved.
export async function POST(request: Request) {
  try {
    // Other websites can post plain text here, but not JSON
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    getCampaignRoot();
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Send place, current and request.');
    const { place, current, request: wish } = parsed.data;
    const plan = current ? parseInterior(current) : null;
    const model = getStudioModel('setup');
    if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
    return NextResponse.json(await proposeInterior({ place, current: plan, request: wish?.trim() || null }, model));
  } catch (error) {
    return studioError(error);
  }
}
