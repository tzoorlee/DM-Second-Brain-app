import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST } from '../src/app/api/atlas/suggest/route';
import { createMap } from '../src/app/utils/atlas';
import type { DrawingIdea, StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

let prompts: string[];
let idea: DrawingIdea;
let online: boolean;

const post = async (page: unknown, type = 'application/json') => {
  const res = await POST(new Request('http://x/api/atlas/suggest', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ page }) }));
  return { status: res.status, body: await res.json() };
};

describe('map suggestions', () => {
  isolateEnv();
  beforeEach(() => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda\n\nSalt market.\n\n## Secrets (DM only)\n- A sunken gate');
    createMap('Hidden atlas name', null, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    fs.writeFileSync(path.join(root, 'outside.md'), '# Outside');
    prompts = [];
    online = true;
    idea = { generator: 'village', people: 400, choices: ['coast', 'river', 'walls', 'sand'], reason: 'By the sea.' };
    setStudioModel({
      name: 'fake',
      available: async () => online,
      suggestDrawing: async (system: string, prompt: string) => {
        prompts.push(system + prompt);
        return idea;
      },
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('reads the page with its secrets, and not the atlas', async () => {
    expect(await post('locations/cities/carda.md')).toEqual({
      status: 200, body: { generator: 'village', people: 400, choices: ['coast', 'sand'], reason: 'By the sea.' },
    });
    expect(prompts[0]).toContain('Salt market.');
    expect(prompts[0]).toContain('A sunken gate');
    expect(prompts[0]).not.toContain('Hidden atlas name');
  });

  it('corrects an answer that makes no sense', async () => {
    for (const people of [0, 1.5, 1e9]) {
      idea = { generator: 'spaceship', people, choices: ['walls', 'lasers'], reason: '' };
      expect((await post('locations/cities/carda.md')).body).toEqual({ generator: 'city', people: null, choices: ['walls'], reason: '' });
    }
  });

  it('asks nothing for a page that is not in the wiki, or without the AI', async () => {
    for (const page of ['../outside.md', 'nope.md', undefined]) expect((await post(page)).status).toBe(404);
    expect((await post('locations/cities/carda.md', 'text/plain')).status).toBe(415);
    online = false;
    expect((await post('locations/cities/carda.md')).status).toBe(503);
    expect(prompts).toEqual([]);
  });
});
