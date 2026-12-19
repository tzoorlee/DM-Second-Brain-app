import { NextResponse } from 'next/server';
import { CampaignError } from '../../utils/campaign-error';
import { adaptMonster, blockOf, keepMonster, monstersView, saveMonsters } from '../../utils/monsters';
import { getStudioModel } from '../../utils/studio-model';
import { NO_AI } from '../ingest/common';
import { BadRequest, readJson, studioError } from '../studio/common';

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404 });

// The monsters of the SRD and the DM's own, for the DM only. With `name` and `vault`: one stat block.
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('mode') !== 'dm') return notFound();
    const name = searchParams.get('name');
    return NextResponse.json(name === null ? monstersView() : blockOf(name, searchParams.get('vault') ?? ''));
  } catch (error) {
    return studioError(error);
  }
}

// { mode: "dm", action, vault } (vault: from GET): adapt { name, request, before } (asks the AI, saves nothing),
// keep { monster }, save { text, base }
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    const body = await readJson(request);
    if (body.mode !== 'dm') return notFound();
    const str = (value: unknown) => (typeof value === 'string' ? value : '');
    // What the page was showing: another tab may have opened another campaign
    const vault = str(body.vault);
    switch (body.action) {
      case 'save':
        if (typeof body.text !== 'string' || typeof body.base !== 'string') throw new BadRequest('Send the text of the monsters, and the one it started from.');
        return NextResponse.json(saveMonsters(body.text, body.base, vault));
      case 'keep': {
        const m = (body.monster ?? {}) as Record<string, unknown>;
        return NextResponse.json(keepMonster({ name: str(m.name), from: str(m.from), looks: str(m.looks), behaviour: str(m.behaviour), trait: str(m.trait) }, vault));
      }
      case 'adapt': {
        const model = getStudioModel('prep');
        if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
        const before = Array.isArray(body.before) ? body.before.filter((n): n is string => typeof n === 'string') : [];
        return NextResponse.json(await adaptMonster(model, { name: str(body.name), request: str(body.request), before }, vault));
      }
      default:
        throw new BadRequest('action is adapt, keep or save.');
    }
  } catch (error) {
    return studioError(error);
  }
}
