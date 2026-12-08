import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as check } from '../src/app/api/studio/fronts/check/route';
import { POST } from '../src/app/api/studio/fronts/route';
import { frontsView } from '../src/app/utils/fronts';
import { approveStep, StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir } from './helpers';

let available: boolean;
const post = async (body: unknown) => {
  const res = await POST(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

describe('fronts API', () => {
  isolateEnv();
  beforeEach(async () => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    await approveStep(11, '# Fronts\n\n## Baron\n- [ ] Boats stop\n', null, true);
    fs.mkdirSync(path.join(root, 'raw/sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/sessions/session-01.md'), '# S1');
    available = true;
    setStudioModel({
      name: 'fake',
      available: async () => available,
      checkFronts: async () => [{ front: 'Baron', kind: 'off-screen', reason: 'r', interlude: 'i' }],
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('checks, then takes the answers', async () => {
    const view = await (await check()).json();
    expect(view).toMatchObject({ due: false, suggestions: [{ front: 'Baron' }] });
    const accepted = await post({ action: 'accept', id: view.suggestions[0].id, dateInWorld: '1492' });
    expect(accepted).toMatchObject({ status: 200, body: { item: 101, suggestions: [], reminders: [{ item: 101 }], fronts: [{ state: 'complete' }] } });
    expect((await post({ action: 'mark', front: 'Baron', sign: 'Boats stop', done: false })).body.fronts[0].state).toBe('active');
    expect((await post({ action: 'stop', front: 'Baron', stopped: true })).body.fronts[0].state).toBe('stopped');
  });

  it('answers 503 without credentials, and the check stays due', async () => {
    available = false;
    expect((await check()).status).toBe(503);
    expect(frontsView().due).toBe(true);
  });

  it('refuses bad input', async () => {
    for (const body of [{}, { action: 'x' }, { action: 'mark', front: 'Baron', sign: 'Boats stop' }, { action: 'stop', front: 'Baron' }, { action: 'accept' }, { action: 'dismiss', id: 1 }]) {
      expect((await post(body)).status).toBe(400);
    }
    expect((await post({ action: 'mark', front: 'Baron', sign: '../x', done: true })).status).toBe(404);
    expect((await post({ action: 'dismiss', id: 'x' })).status).toBe(404);
  });
});
