import { NextResponse } from 'next/server';
import { getStudioModel } from '../../../utils/studio-model';
import { getCampaignRoot, worldOf } from '../../../utils/vault';
import { FactInput, factsView, isAnswer, lookForFacts, sendFacts, setFact, takeBackFacts } from '../../../utils/world-facts';
import { NO_AI } from '../../ingest/common';
import { BadRequest, readJson, studioError } from '../../studio/common';

// What was played and can go to the world, for the DM only. Every action answers with the
// whole view; send answers with the world and the ingest to open there.
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    if (body.mode !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    getCampaignRoot();
    switch (body.action) {
      case 'view':
        return NextResponse.json(factsView());
      case 'look': {
        const model = getStudioModel('prep');
        if (!(await model.available())) return NextResponse.json({ error: NO_AI }, { status: 503 });
        return NextResponse.json(await lookForFacts(model));
      }
      case 'set': {
        const { id, text, date, map, answer } = body;
        if (id !== null && typeof id !== 'string') throw new BadRequest('Send the id of the fact, or null for a new one.');
        if (answer !== undefined && !isAnswer(answer)) throw new BadRequest('answer is bring, later or here.');
        const input: FactInput = {
          ...(typeof text === 'string' ? { text } : {}), ...(typeof date === 'string' ? { date } : {}),
          ...(typeof map === 'string' || map === null ? { map } : {}), ...(answer !== undefined ? { answer } : {}),
        };
        return NextResponse.json(setFact(id, input));
      }
      case 'send':
        return NextResponse.json({ source: sendFacts(), world: worldOf()!.id });
      case 'take-back':
        return NextResponse.json(takeBackFacts());
      default:
        throw new BadRequest('action is view, look, set, send or take-back.');
    }
  } catch (error) {
    return studioError(error);
  }
}
