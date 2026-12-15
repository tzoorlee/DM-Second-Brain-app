import { NextResponse } from 'next/server';
import { dungeonRoomLines } from '../../../../utils/atlas';
import { studioError } from '../../../studio/common';

// What the dungeon's page says about a room, secrets included: for the DM only
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.get('mode') !== 'dm') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(dungeonRoomLines(params.get('id') ?? '', params.get('room') ?? ''));
  } catch (error) {
    return studioError(error);
  }
}
