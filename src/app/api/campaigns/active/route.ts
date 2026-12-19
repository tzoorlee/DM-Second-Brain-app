import { NextResponse } from 'next/server';
import { openVault } from '../../../utils/campaigns';
import type { ActiveVault } from '../../../utils/vault';
import { campaignErrorResponse } from '../errors';

// { id } is a campaign with no world; { world, campaign } a campaign of a world; { world } the world
function asked(body: Record<string, unknown> | null): ActiveVault | null {
  if (typeof body?.world === 'string') {
    const campaign = body.campaign ?? null;
    return campaign === null || typeof campaign === 'string' ? { world: body.world, campaign } : null;
  }
  return typeof body?.id === 'string' ? { world: null, campaign: body.id } : null;
}

// Opens another campaign, or a world, for the whole app
export async function POST(request: Request) {
  const active = asked(await request.json().catch(() => null));
  if (!active) return NextResponse.json({ error: 'Send the campaign id as { "id": "..." }, or { "world": "...", "campaign": "..." }.' }, { status: 400 });
  try {
    openVault(active);
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    return campaignErrorResponse(error, 'Failed to open the campaign');
  }
}
