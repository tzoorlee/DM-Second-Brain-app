import { NextResponse } from 'next/server';
import { buildBrief } from '../../../utils/brief';
import { nextSessionNumber } from '../../../utils/session-plan';
import { listItems } from '../../../utils/studio-items';
import { loadStep } from '../../../utils/studio-state';
import { readStepContent } from '../../../utils/studio-steps';
import { getCampaignRoot } from '../../../utils/vault';
import { studioError } from '../common';

// "Where we left off": what is still open in the campaign, for the next session's plan
export async function GET() {
  try {
    getCampaignRoot();
    const session = nextSessionNumber();
    const item = listItems().find(i => i.kind === 'session' && i.session === session);
    return NextResponse.json(buildBrief(item && (loadStep(item.n).draft ?? readStepContent(item.n))));
  } catch (error) {
    return studioError(error);
  }
}
