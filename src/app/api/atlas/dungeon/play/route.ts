import { NextResponse } from 'next/server';
import { z } from 'zod';
import { setPlayOf } from '../../../../utils/atlas';
import { CampaignError } from '../../../../utils/campaign-error';
import { BadRequest, readJson, studioError } from '../../../studio/common';

const Body = z.object({ id: z.string(), change: z.object({ what: z.enum(['explored', 'known', 'found']), id: z.string().max(10), on: z.boolean() }) });

// One click at the table: a room explored or named, a secret found
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new BadRequest('Unknown change to what the party found.');
    return NextResponse.json(setPlayOf(parsed.data.id, parsed.data.change));
  } catch (error) {
    return studioError(error);
  }
}
