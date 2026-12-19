import { NextResponse } from 'next/server';
import { CampaignError } from '../../utils/campaign-error';
import { askNames, fillNames, markUsed, namesView, saveNames } from '../../utils/names';
import { getStudioModel } from '../../utils/studio-model';
import { NO_AI } from '../ingest/common';
import { BadRequest, readJson, studioError } from '../studio/common';

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404 });

// The stock of names ready to use, for the DM only
export async function GET(request: Request) {
  try {
    if (new URL(request.url).searchParams.get('mode') !== 'dm') return notFound();
    return NextResponse.json(namesView());
  } catch (error) {
    return studioError(error);
  }
}

// { mode: "dm", action }: fill (asks the AI), save { text, base }, use { name },
// ask { request, group, kind, before } (asks the AI)
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new CampaignError('Send JSON.', 415);
    const body = await readJson(request);
    if (body.mode !== 'dm') return notFound();
    const str = (value: unknown) => (typeof value === 'string' ? value : '');
    switch (body.action) {
      case 'save':
        if (typeof body.text !== 'string' || typeof body.base !== 'string') throw new BadRequest('Send the text of the names, and the one it started from.');
        return NextResponse.json(saveNames(body.text, body.base));
      case 'use':
        markUsed(str(body.name));
        return NextResponse.json({ ok: true });
      case 'fill':
      case 'ask': {
        const model = getStudioModel('prep');
        if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
        if (body.action === 'fill') {
          const { added } = await fillNames(model);
          return NextResponse.json({ ...namesView(), added });
        }
        const before = Array.isArray(body.before) ? body.before.filter((n): n is string => typeof n === 'string') : [];
        return NextResponse.json({ names: await askNames(model, { request: str(body.request), group: str(body.group).slice(0, 80), kind: str(body.kind), before }) });
      }
      default:
        throw new BadRequest('action is fill, save, use or ask.');
    }
  } catch (error) {
    return studioError(error);
  }
}
