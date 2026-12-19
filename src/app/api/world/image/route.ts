import { NextResponse } from 'next/server';
import { worldOf } from '../../../utils/vault';
import { worldImage } from '../../../utils/world-maps';
import { studioError } from '../../studio/common';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

// The world's picture of a map, to compare with the campaign's. DM only.
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const world = params.get('mode') === 'dm' ? worldOf() : null;
    const image = world && worldImage(world.root, params.get('id') ?? '');
    if (!image) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return new Response(image.bytes, {
      headers: { 'Content-Type': TYPES[image.ext], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' },
    });
  } catch (error) {
    return studioError(error);
  }
}
