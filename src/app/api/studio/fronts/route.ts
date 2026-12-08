import { NextResponse } from 'next/server';
import { acceptSuggestion, dismissSuggestion, frontsView, setFrontStopped, setSign } from '../../../utils/fronts';
import { getCampaignRoot } from '../../../utils/vault';
import { BadRequest, readJson, studioError } from '../common';

// The DM's changes to the fronts. Fronts and signs are found by their exact text.
export async function POST(request: Request) {
  try {
    getCampaignRoot();
    const { action, front, sign, done, stopped, id, dateInWorld } = await readJson(request);
    let item: number | null = null;
    if (action === 'mark' && typeof front === 'string' && typeof sign === 'string' && typeof done === 'boolean') setSign(front, sign, done);
    else if (action === 'stop' && typeof front === 'string' && typeof stopped === 'boolean') setFrontStopped(front, stopped);
    else if (action === 'accept' && typeof id === 'string') item = acceptSuggestion(id, typeof dateInWorld === 'string' ? dateInWorld : undefined).item;
    else if (action === 'dismiss' && typeof id === 'string') dismissSuggestion(id);
    else throw new BadRequest('Send mark (front, sign, done), stop (front, stopped), accept (id, dateInWorld) or dismiss (id).');
    return NextResponse.json({ ...frontsView(), item });
  } catch (error) {
    return studioError(error);
  }
}
