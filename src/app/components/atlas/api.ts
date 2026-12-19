import type { AtlasAction } from '../../api/atlas/route';
import type { CheckView } from '../../utils/atlas-check';
import type { AtlasView, ImageVersion, MapView } from '../../utils/atlas';
import type { Suggestion } from '../../utils/drawing-ai';
import type { CityProposal } from '../../utils/city-ai';
import type { Proposal } from '../../utils/region-ai';
import type { CityPlan } from '../../utils/city/plan';
import type { InteriorProposal } from '../../utils/interior-ai';
import type { InteriorPlan } from '../../utils/interior/plan';
import type { Seen } from '../../utils/dungeon/check';
import type { PageLine } from '../../utils/dungeon/lines';
import type { DungeonPlan, DungeonPlay } from '../../utils/dungeon/plan';
import type { PlayChange } from '../../utils/dungeon/play';
import type { DungeonProposal } from '../../utils/dungeon-ai';
import type { Geography } from '../../utils/region/geography';
import type { Drawing } from '../../utils/watabou';
import type { SecretsMode } from '../secrets-mode';

async function answer<T>(request: Promise<Response>): Promise<T> {
  const res = await request.catch(() => {
    throw new Error('The app server is not responding.');
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

const upload = (method: 'POST' | 'PUT', params: Record<string, string>, file: File) =>
  answer<{ id: string }>(fetch(`/api/atlas/image?${new URLSearchParams(params)}`, { method, headers: { 'Content-Type': file.type }, body: file }));

const post = <T>(url: string, body: unknown) => answer<T>(fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

const drawn = (drawing?: Drawing): Record<string, string> => (drawing ? { drawing: JSON.stringify(drawing) } : {});

export const atlasApi = {
  read: (mode: SecretsMode) => answer<AtlasView>(fetch(`/api/atlas?mode=${mode}`)),
  change: (action: AtlasAction) => post<AtlasView>('/api/atlas', action),
  create: (name: string, place: string | null, file: File, drawing?: Drawing) => upload('POST', { name, place: place ?? '', ...drawn(drawing) }, file),
  replaceImage: (id: string, version: ImageVersion, file: File, drawing?: Drawing) => upload('PUT', { id, for: version, ...drawn(drawing) }, file),
  readRegion: (id: string) => answer<Geography>(fetch(`/api/atlas/region?${new URLSearchParams({ id, mode: 'dm' })}`)),
  playersRegion: (geography: Geography) => post<{ geography: Geography; key: string }>('/api/atlas/region', { action: 'players', geography }),
  saveRegion: (region: { id: string | null; studio?: number; world?: boolean; name: string; place: string | null; geography: Geography; image: string; playersImage: string; playersKey: string }) =>
    post<{ id: string }>('/api/atlas/region', { action: 'save', ...region }),
  proposeRegion: (place: string | null, current: Geography | null, request: string | null, match = false) => post<Proposal>('/api/atlas/region/propose', { place, current, request, match }),
  proposeCity: (place: string, current: CityPlan | null, request: string | null, castle = false, match = false) => post<CityProposal>('/api/atlas/city/propose', { place, current, request, castle, match }),
  readCity: (id: string) => answer<CityPlan>(fetch(`/api/atlas/city?${new URLSearchParams({ id, mode: 'dm' })}`)),
  playersCity: (plan: CityPlan) => post<{ plan: CityPlan; key: string }>('/api/atlas/city', { action: 'players', plan }),
  proposeInterior: (place: string, current: InteriorPlan | null, request: string | null, match = false) => post<InteriorProposal>('/api/atlas/interior/propose', { place, current, request, match }),
  // Make it match the draft: a Studio map fitted to its step's draft
  matchRegionDraft: (step: number, name: string, current: Geography) => post<Proposal>('/api/atlas/region/propose', { place: null, draft: { step, name }, current, request: null, match: true }),
  matchCityDraft: (step: number, name: string, current: CityPlan) => post<CityProposal>('/api/atlas/city/propose', { place: null, draft: { step, name }, current, request: null, match: true }),
  matchInteriorDraft: (step: number, name: string, current: InteriorPlan) => post<InteriorProposal>('/api/atlas/interior/propose', { place: null, draft: { step, name }, current, request: null, match: true }),
  readInterior: (id: string) => answer<InteriorPlan>(fetch(`/api/atlas/interior?${new URLSearchParams({ id, mode: 'dm' })}`)),
  playersInterior: (plan: InteriorPlan) => post<{ plan: InteriorPlan; key: string }>('/api/atlas/interior', { action: 'players', plan }),
  saveInterior: (building: { id: string | null; studio?: number; world?: boolean; name: string; place: string | null; plan: InteriorPlan; image: string; playersImage: string; playersKey: string; replace: boolean }) =>
    post<{ id: string }>('/api/atlas/interior', { action: 'save', ...building }),
  saveCity: (city: { id: string | null; studio?: number; world?: boolean; name: string; place: string | null; plan: CityPlan; image: string; playersImage: string; playersKey: string; replace: boolean }) =>
    post<{ id: string }>('/api/atlas/city', { action: 'save', ...city }),
  proposeDungeon: (place: string, current: DungeonPlan | null, request: string | null, match = false) => post<DungeonProposal>('/api/atlas/dungeon/propose', { place, current, request, match }),
  matchDungeonDraft: (step: number, name: string, current: DungeonPlan) => post<DungeonProposal>('/api/atlas/dungeon/propose', { place: null, draft: { step, name }, current, request: null, match: true }),
  readDungeon: (id: string) => answer<{ plan: DungeonPlan; play: DungeonPlay }>(fetch(`/api/atlas/dungeon?${new URLSearchParams({ id, mode: 'dm' })}`)),
  playersDungeon: (plan: DungeonPlan, id: string | null) => post<{ seen: Seen; key: string }>('/api/atlas/dungeon', { action: 'players', plan, id }),
  saveDungeon: (dungeon: { id: string | null; studio?: number; world?: boolean; name: string; place: string | null; plan: DungeonPlan; image: string; playersImage: string; playersKey: string; replace: boolean }) =>
    post<{ id: string }>('/api/atlas/dungeon', { action: 'save', ...dungeon }),
  dungeonPicture: (id: string, playersImage: string, playersKey: string, show: boolean) => post<{ ok: true }>('/api/atlas/dungeon', { action: 'picture', id, playersImage, playersKey, show }),
  setPlay: (id: string, change: PlayChange) => post<{ play: DungeonPlay; seen: Seen; key: string; outdated: boolean }>('/api/atlas/dungeon/play', { id, change }),
  roomLines: (id: string, room: string) => answer<{ lines: PageLine[]; page: string | null }>(fetch(`/api/atlas/dungeon/lines?${new URLSearchParams({ id, room, mode: 'dm' })}`)),
  readCheck: (id: string) => answer<CheckView>(fetch(`/api/atlas/check?${new URLSearchParams({ id, mode: 'dm' })}`)),
  ignoreFindings: (id: string, keys: string[]) => post<CheckView>('/api/atlas/check', { action: 'ignore', id, keys }),
  lookForMissing: (id: string) => post<CheckView>('/api/atlas/check', { action: 'look', id }),
  suggest: (page: string) => post<Suggestion>('/api/atlas/suggest', { page }),
};

// With a version, the DM's picture of that version of the map
export const imageUrl = (map: MapView, mode: SecretsMode, version?: number) =>
  `/api/atlas/image?${new URLSearchParams({ id: map.id, mode, v: String(map.v), ...(version ? { version: String(version) } : {}) })}`;

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';
