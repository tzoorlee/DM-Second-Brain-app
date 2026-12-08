import { NextResponse } from 'next/server';
import { CampaignError } from '../../../utils/campaign-error';
import { suggestDrawing } from '../../../utils/drawing-ai';
import { getStudioModel } from '../../../utils/studio-model';
import { getCampaignRoot } from '../../../utils/vault';
import { NO_AI } from '../../ingest/common';
import { readJson, studioError } from '../../studio/common';

// How to draw a place's map, suggested by the AI from its wiki page
export async function POST(request: Request) {
  try {
    // Other websites can post plain text here, but not JSON
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    getCampaignRoot();
    const { page } = await readJson(request);
    const model = getStudioModel('prep');
    if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
    return NextResponse.json(await suggestDrawing(String(page), model));
  } catch (error) {
    return studioError(error);
  }
}
