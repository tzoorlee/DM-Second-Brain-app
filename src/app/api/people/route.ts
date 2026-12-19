import { NextResponse } from 'next/server';
import { CampaignError } from '../../utils/campaign-error';
import { askPerson, fillPeople, markPersonUsed, peopleView, savePeople } from '../../utils/people';
import { getStudioModel } from '../../utils/studio-model';
import { NO_AI } from '../ingest/common';
import { BadRequest, readJson, studioError } from '../studio/common';

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404 });

// The stock of people ready to play, for the DM only
export async function GET(request: Request) {
  try {
    if (new URL(request.url).searchParams.get('mode') !== 'dm') return notFound();
    return NextResponse.json(peopleView());
  } catch (error) {
    return studioError(error);
  }
}

// { mode: "dm", action, vault } (vault: from GET): fill (asks the AI), save { text, base }, use { person: its key },
// ask { request, group, kind, before } (asks the AI)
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
        if (typeof body.text !== 'string' || typeof body.base !== 'string') throw new BadRequest('Send the text of the people, and the one it started from.');
        return NextResponse.json(savePeople(body.text, body.base, vault));
      case 'use':
        markPersonUsed(str(body.person), vault);
        return NextResponse.json({ ok: true });
      case 'fill':
      case 'ask': {
        const model = getStudioModel('prep');
        if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
        if (body.action === 'fill') return NextResponse.json(await fillPeople(model, vault));
        const before = Array.isArray(body.before) ? body.before.filter((n): n is string => typeof n === 'string') : [];
        return NextResponse.json(await askPerson(model, { request: str(body.request), group: str(body.group).slice(0, 80), kind: str(body.kind), before }, vault));
      }
      default:
        throw new BadRequest('action is fill, save, use or ask.');
    }
  } catch (error) {
    return studioError(error);
  }
}
