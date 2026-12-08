import type { AtlasAction } from '../../api/atlas/route';
import type { AtlasView, ImageVersion, MapView } from '../../utils/atlas';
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

export const atlasApi = {
  read: (mode: SecretsMode) => answer<AtlasView>(fetch(`/api/atlas?mode=${mode}`)),
  change: (action: AtlasAction) =>
    answer<AtlasView>(fetch('/api/atlas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) })),
  create: (name: string, place: string | null, file: File) => upload('POST', { name, place: place ?? '' }, file),
  replaceImage: (id: string, version: ImageVersion, file: File) => upload('PUT', { id, for: version }, file),
};

export const imageUrl = (map: MapView, mode: SecretsMode) => `/api/atlas/image?${new URLSearchParams({ id: map.id, mode, v: String(map.v) })}`;

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';
