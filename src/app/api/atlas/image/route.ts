import { NextResponse } from 'next/server';
import { createMap, MAX_IMAGE_BYTES, parseDrawing, readImage, readVersionImage, setImage } from '../../../utils/atlas';
import { hiddenFromPlayers } from '../../../utils/vault';
import { CampaignError } from '../../../utils/campaign-error';
import { BadRequest, studioError } from '../../studio/common';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

// A map's picture, or the DM's picture of one of its versions. Hidden and missing get the
// same answer.
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const [id, mode, version] = [params.get('id') ?? '', params.get('mode') === 'dm' ? 'dm' : 'player', params.get('version')] as const;
    if (hiddenFromPlayers(mode)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const image =
      version === null
        ? readImage(id, mode, params.get('for') === 'players' ? 'players' : 'dm')
        : /^[1-9][0-9]{0,8}$/.test(version)
          ? readVersionImage(id, Number(version), mode)
          : null;
    if (!image) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return new Response(image.bytes, {
      headers: {
        'Content-Type': TYPES[image.ext],
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    });
  } catch (error) {
    return studioError(error);
  }
}

// The raw picture as the body. Its declared type is required because other websites can't
// send it without asking first.
async function readBody(request: Request): Promise<Uint8Array> {
  if (!Object.values(TYPES).includes(request.headers.get('content-type') ?? '')) throw new CampaignError('Use a PNG, JPEG or WebP image.', 415);
  if (Number(request.headers.get('content-length')) > MAX_IMAGE_BYTES) throw new CampaignError('The image is over 30 MB: export a smaller one.', 413);
  return new Uint8Array(await request.arrayBuffer());
}

// How the picture was drawn, if it comes from a generator
const drawingIn = (params: URLSearchParams) => (params.get('drawing') ? parseDrawing(params.get('drawing')!) : null);

// A new map
export async function POST(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return NextResponse.json({ id: createMap(params.get('name') ?? '', params.get('place') || null, await readBody(request), drawingIn(params)) });
  } catch (error) {
    return studioError(error);
  }
}

// Another picture for a map, or for its players' version
export async function PUT(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const [id, version] = [params.get('id') ?? '', params.get('for')];
    if (version !== 'dm' && version !== 'players' && version !== null) throw new BadRequest('for is dm or players.');
    setImage(id, version ?? 'dm', await readBody(request), drawingIn(params));
    return NextResponse.json({ id });
  } catch (error) {
    return studioError(error);
  }
}
