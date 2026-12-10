import { beforeEach, describe, expect, it } from 'vitest';
import * as image from '../src/app/api/atlas/image/route';
import { GET, POST } from '../src/app/api/atlas/route';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const url = (p: string, params: Record<string, string> = {}) => `http://x${p}?${new URLSearchParams(params)}`;
const view = async (params: Record<string, string>) => (await GET(new Request(url('/api/atlas', params)))).json();
const picture = (params: Record<string, string>) => image.GET(new Request(url('/api/atlas/image', params)));
const send = (method: 'POST' | 'PUT', params: Record<string, string>, headers: Record<string, string> = { 'Content-Type': 'image/png' }, body: BodyInit = PNG) =>
  image[method](new Request(url('/api/atlas/image', params), { method, headers, body }));
const post = async (body: unknown, type = 'application/json') => {
  const res = await POST(new Request(url('/api/atlas'), { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const create = async () => (await (await send('POST', { name: 'World' })).json()).id as string;

describe('atlas API', () => {
  isolateEnv();
  beforeEach(() => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda');
  });

  it('creates, shows, pins and deletes a map', async () => {
    const id = await create();
    expect((await post({ action: 'pin', id, page: 'carda', x: 1, y: 2 })).body.maps[0].pins).toHaveLength(1);
    expect((await post({ action: 'update', id, shown: true, name: 'Saline', place: null })).body.maps[0]).toMatchObject({ shown: true, name: 'Saline' });
    expect((await post({ action: 'party', party: { map: id, x: 3, y: 4 } })).body.party).toEqual({ map: id, x: 3, y: 4 });
    expect((await view({ mode: 'player' })).maps).toHaveLength(1);
    expect((await send('PUT', { id, for: 'players' })).status).toBe(200);
    expect((await view({ mode: 'dm' })).maps[0]).toMatchObject({ shown: false, hasPlayersImage: true });
    expect((await post({ action: 'remove-players-image', id })).body.maps[0].hasPlayersImage).toBe(false);
    expect((await post({ action: 'unpin', id, page: 'carda' })).body.maps[0].pins).toEqual([]);
    expect((await post({ action: 'party', party: null })).body.party).toBeNull();
    expect((await post({ action: 'delete', id })).body.maps).toEqual([]);
    expect((await (await send('POST', { name: 'City', place: 'carda' })).json()).id).toMatch(/^[a-f0-9]{8}$/);
  });

  it('locks, unlocks, saves a version and cancels', async () => {
    const id = await create();
    expect((await post({ action: 'lock', id, date: 'd', what: 'Decided' })).body.maps[0]).toMatchObject({ locked: true, history: [{ n: 1 }] });
    expect((await post({ action: 'unlock', id })).body.maps[0].locked).toBeUndefined();
    expect((await post({ action: 'save-version', id, date: 'd', what: '' })).status).toBe(400);
    expect((await post({ action: 'save-version', id, date: 'd', what: 'Changed' })).body.maps[0]).toMatchObject({ locked: true, history: [{ n: 1 }, { n: 2 }] });
    await post({ action: 'unlock', id });
    expect((await post({ action: 'cancel', id })).body.maps[0]).toMatchObject({ locked: true, history: [{ n: 1 }, { n: 2 }] });
    expect((await post({ action: 'cancel', id })).status).toBe(409);
  });

  it('restores a version, and gives its picture to the DM only', async () => {
    const id = await create();
    await post({ action: 'lock', id, date: 'd', what: 'Decided' });
    await post({ action: 'unlock', id });
    await post({ action: 'save-version', id, date: 'd', what: 'Changed' });
    await post({ action: 'update', id, shown: true });
    expect((await post({ action: 'restore', id, n: 1, date: 'd', what: 'Back to v1' })).body.maps[0].history).toHaveLength(3);
    expect((await post({ action: 'restore', id, n: 0, date: 'd', what: 'x' })).status).toBe(400);
    const dm = await picture({ id, mode: 'dm', version: '1' });
    expect(dm.status).toBe(200);
    expect(Buffer.from(await dm.arrayBuffer())).toEqual(PNG);
    expect((await picture({ id, mode: 'player', version: '1' })).status).toBe(404);
    expect((await picture({ id, version: '1' })).status).toBe(404);
    expect((await picture({ id, mode: 'dm', version: 'x' })).status).toBe(404);
    expect((await picture({ id, mode: 'dm', version: '7' })).status).toBe(404);
  });

  it('keeps how a picture was drawn, and refuses nonsense', async () => {
    const drawing = { generator: 'dungeon', name: '', people: null, choices: ['tomb', 'nonsense'], seed: 5 };
    for (const bad of ['{', '{}', JSON.stringify({ ...drawing, seed: 0 })]) {
      expect((await send('POST', { name: 'Crypt', drawing: bad })).status).toBe(400);
    }
    expect((await view({ mode: 'dm' })).maps).toEqual([]);
    const { id } = await (await send('POST', { name: 'Crypt', drawing: JSON.stringify(drawing) })).json();
    expect((await view({ mode: 'dm' })).maps[0].drawing).toEqual({ ...drawing, choices: ['tomb'] });
    expect((await send('PUT', { id, drawing: JSON.stringify({ ...drawing, seed: 6 }) })).status).toBe(200);
    expect((await view({ mode: 'dm' })).maps[0].drawing.seed).toBe(6);
  });

  it('treats a missing or unknown mode as a player', async () => {
    const id = await create();
    const modes: Record<string, string>[] = [{}, { mode: 'DM' }, { mode: 'player' }];
    for (const params of modes) {
      expect(await view(params)).toEqual({ maps: [], party: null });
      expect((await picture({ id, for: 'dm', ...params })).status).toBe(404);
    }
  });

  it('answers the same for a hidden and a missing image', async () => {
    const hidden = await picture({ id: await create() });
    const missing = await picture({ id: 'nope' });
    expect([hidden.status, await hidden.text()]).toEqual([missing.status, await missing.text()]);
  });

  it('sends images without caching, with their type', async () => {
    const res = await picture({ id: await create(), mode: 'dm' });
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      'content-type': 'image/png', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin',
    });
  });

  it('refuses a body that is not declared as an image, or changes not declared as JSON', async () => {
    const id = await create();
    for (const headers of [{ 'Content-Type': 'text/plain' }, {}] as Record<string, string>[]) {
      expect((await send('POST', { name: 'x' }, headers)).status).toBe(415);
      expect((await send('PUT', { id }, headers)).status).toBe(415);
    }
    expect((await post({ action: 'delete', id }, 'text/plain')).status).toBe(415);
    expect((await view({ mode: 'dm' })).maps).toHaveLength(1);
  });

  it('refuses too large a file before reading it', async () => {
    expect((await send('POST', { name: 'x' }, { 'Content-Type': 'image/png', 'Content-Length': '31457281' })).status).toBe(413);
  });

  it('answers 400 for a wrong action or field, 404 for an unknown map', async () => {
    const id = await create();
    const bad = [
      {}, { action: 'x', id }, { action: 'update' }, { action: 'update', id, shown: 'yes' }, { action: 'update', id, name: 1 }, { action: 'update', id, place: 1 },
      { action: 'pin', id, page: 'carda', x: '1', y: 2 }, { action: 'pin', id, page: 'carda', x: 1, y: 200 }, { action: 'unpin', id }, { action: 'party' }, { action: 'party', party: { map: id } },
    ];
    for (const body of bad) expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    expect((await post({ action: 'delete', id: 'nope' })).status).toBe(404);
    expect((await send('PUT', { id, for: 'all' })).status).toBe(400);
    expect((await send('POST', {})).status).toBe(400);
  });
});
