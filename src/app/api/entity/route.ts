import { NextResponse } from 'next/server';
import { mapFor } from '../../utils/atlas';
import { errorStatus, hiddenFromPlayers } from '../../utils/vault';
import { getEntity, SearchMode } from '../../utils/search';

// The map to open for the page. The page is still served when the atlas can't be read.
function mapOrNull(relPath: string, mode: SearchMode) {
  try {
    return mapFor(relPath, mode);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const relPath = searchParams.get('path');
    // Anything other than an explicit DM request is treated as player-safe.
    const mode: SearchMode = searchParams.get('mode') === 'dm' ? 'dm' : 'player';
    if (hiddenFromPlayers(mode)) return NextResponse.json({ error: 'Entity not found or access denied' }, { status: 404 });

    if (!relPath) {
      return NextResponse.json({ error: 'Missing path parameter' }, { status: 400 });
    }

    // Hidden and missing pages get the same answer, so a path reveals nothing
    const entity = getEntity(relPath, mode);
    if (!entity) {
      return NextResponse.json({ error: 'Entity not found or access denied' }, { status: 404 });
    }

    return NextResponse.json({ ...entity, map: mapOrNull(relPath, mode) });
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message || 'Failed to retrieve entity' }, { status: errorStatus(error) });
  }
}
