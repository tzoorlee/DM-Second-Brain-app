import { NextResponse } from 'next/server';
import { createWorld } from '../../utils/campaigns';
import { campaignErrorResponse, readStringField } from '../campaigns/errors';

// Creates a world from the template and opens it
export async function POST(request: Request) {
  const name = await readStringField(request, 'name');
  if (name === null) return NextResponse.json({ error: 'Send the name of the world as { "name": "..." }.' }, { status: 400 });
  try {
    return NextResponse.json(await createWorld(name), { status: 201 });
  } catch (error: unknown) {
    return campaignErrorResponse(error, 'Failed to create the world');
  }
}
