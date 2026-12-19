import { NextResponse } from 'next/server';
import { createCampaign, getCampaignsInfo } from '../../utils/campaigns';
import { campaignErrorResponse } from './errors';

// The campaigns in CAMPAIGNS_DIR and which one is open. Ids only, never paths.
export async function GET() {
  try {
    return NextResponse.json(getCampaignsInfo());
  } catch (error: unknown) {
    return campaignErrorResponse(error, 'Failed to list campaigns');
  }
}

// Creates a campaign in a world, { name, world, alone? }, and opens it
export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) ?? {};
  } catch {
    // handled below
  }
  if (typeof body.name !== 'string') return NextResponse.json({ error: 'Send the campaign name as { "name": "...", "world": "..." }.' }, { status: 400 });
  if (typeof body.world !== 'string') return NextResponse.json({ error: 'A campaign is set in a world: choose one, or make it first.' }, { status: 400 });
  try {
    return NextResponse.json(await createCampaign(body.name, undefined, { world: body.world, alone: body.alone === true }), { status: 201 });
  } catch (error: unknown) {
    return campaignErrorResponse(error, 'Failed to create the campaign');
  }
}
