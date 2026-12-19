import { NextResponse } from 'next/server';
import { createWorld } from '../../utils/campaigns';
import { chooseRules, isRules } from '../../utils/srd';
import { campaignErrorResponse } from '../campaigns/errors';

// Creates a world from the template and opens it: { name, rules? }, with rules 5.2.1, 5.1 or
// none. If the rules can't be downloaded the world is made all the same, with a `warning`.
export async function POST(request: Request) {
  const body: Record<string, unknown> = (await request.json().catch(() => null)) ?? {};
  if (typeof body.name !== 'string') return NextResponse.json({ error: 'Send the name of the world as { "name": "..." }.' }, { status: 400 });
  if (body.rules !== undefined && !isRules(body.rules)) return NextResponse.json({ error: 'rules is 5.2.1, 5.1 or none.' }, { status: 400 });
  try {
    const { id } = await createWorld(body.name);
    let warning: string | undefined;
    if (isRules(body.rules)) {
      try {
        await chooseRules(body.rules);
      } catch (error) {
        warning = `The rules could not be downloaded (${error instanceof Error ? error.message : 'unknown error'}). Try again from the World Studio, step Rules reference (SRD).`;
      }
    }
    return NextResponse.json({ id, warning }, { status: 201 });
  } catch (error: unknown) {
    return campaignErrorResponse(error, 'Failed to create the world');
  }
}
