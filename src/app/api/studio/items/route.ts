import { NextResponse } from 'next/server';
import { createItem, openSessionPlan } from '../../../utils/studio-items';
import { getCampaignRoot } from '../../../utils/vault';
import { BadRequest, readJson, studioError } from '../common';

// "+ Prepare" and "+ Interlude": a new dated file to work on in the Studio.
// "+ Session": the next session's plan, created or reopened.
export async function POST(request: Request) {
  try {
    getCampaignRoot();
    const body = await readJson(request);
    if (body.kind === 'session') return NextResponse.json({ n: openSessionPlan().n }, { status: 201 });
    if (body.kind !== 'prepare' && body.kind !== 'interlude') throw new BadRequest('kind is prepare, interlude or session.');
    if (typeof body.title !== 'string') throw new BadRequest('Give it a title.');
    const item = createItem(body.kind, body.title, {
      dateInWorld: typeof body.dateInWorld === 'string' ? body.dateInWorld : undefined,
      afterSession: typeof body.afterSession === 'string' ? body.afterSession : undefined,
    });
    return NextResponse.json({ n: item.n }, { status: 201 });
  } catch (error) {
    return studioError(error);
  }
}
