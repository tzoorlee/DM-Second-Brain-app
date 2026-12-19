import { NextResponse } from 'next/server';
import { nextSessionNumber, readPlan } from '../../utils/session-plan';
import { errorStatus, getCampaignRoot, isWorldOpen } from '../../utils/vault';

// The next session's plan, for the table screen. Plans are all secrets: anything other
// than an explicit DM request is treated as player-safe and finds nothing.
export async function GET(request: Request) {
  try {
    if (new URL(request.url).searchParams.get('mode') !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    getCampaignRoot();
    if (isWorldOpen()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const session = nextSessionNumber();
    return NextResponse.json({ session, plan: readPlan(session) });
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message || 'Failed to read the plan' }, { status: errorStatus(error) });
  }
}
