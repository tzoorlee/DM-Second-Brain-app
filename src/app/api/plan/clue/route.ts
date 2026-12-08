import { NextResponse } from 'next/server';
import type { ClueMark } from '../../../utils/plan-format';
import { markClue } from '../../../utils/session-plan';
import { getCampaignRoot } from '../../../utils/vault';
import { BadRequest, readJson, studioError } from '../../studio/common';

const MARKS: unknown[] = ['open', 'revealed', 'discarded'] satisfies ClueMark[];

// Ticks, unticks or discards one clue, found by its exact text
export async function POST(request: Request) {
  try {
    getCampaignRoot();
    const { session, text, mark } = await readJson(request);
    if (typeof session !== 'number' || !Number.isInteger(session) || session < 0) throw new BadRequest('session is a session number.');
    if (typeof text !== 'string') throw new BadRequest('text is the clue.');
    if (!MARKS.includes(mark)) throw new BadRequest('mark is open, revealed or discarded.');
    markClue(session, text, mark as ClueMark);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return studioError(error);
  }
}
