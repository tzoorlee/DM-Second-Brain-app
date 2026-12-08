import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET } from '../src/app/api/plan/route';
import { POST } from '../src/app/api/plan/clue/route';
import { addClue, emptyPlan, parsePlan } from '../src/app/utils/plan-format';
import { readPlan } from '../src/app/utils/session-plan';
import { isolateEnv, makeCampaign, makeTempDir } from './helpers';

let root: string;
const PLAN = addClue(emptyPlan(1), 'the seal was fake');
const get = (query: string) => GET(new Request(`http://localhost/api/plan${query}`));
const post = (body: unknown) => POST(new Request('http://localhost/api/plan/clue', { method: 'POST', body: JSON.stringify(body) }));

describe('Plan API', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'output'));
    fs.writeFileSync(path.join(root, 'output', 'session-01-plan.md'), PLAN);
  });

  it('serves the plan only in DM mode', async () => {
    for (const query of ['', '?mode=player', '?mode=DM', '?mode=']) {
      const res = await get(query);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain('seal');
    }
    expect(await (await get('?mode=dm')).json()).toEqual({ session: 1, plan: PLAN });
  });

  it('answers with no plan when the next session has none', async () => {
    fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'sessions', 'session-01.md'), '# 1');
    expect(await (await get('?mode=dm')).json()).toEqual({ session: 2, plan: null });
  });

  it('marks a clue on disk', async () => {
    const res = await post({ session: 1, text: 'the seal was fake', mark: 'revealed' });
    expect(await res.json()).toEqual({ ok: true });
    expect(parsePlan(readPlan(1)!).clues).toEqual([{ text: 'the seal was fake', mark: 'revealed' }]);
  });

  it('refuses unknown clues and bad input', async () => {
    expect((await post({ session: 1, text: 'nope', mark: 'open' })).status).toBe(404);
    expect((await post({ session: 7, text: 'the seal was fake', mark: 'open' })).status).toBe(404);
    for (const bad of [{ session: '../1' }, { session: 1.5 }, { session: '1' }, { session: -1 }, { mark: 'x' }, { text: 3 }]) {
      expect((await post({ session: 1, text: 'the seal was fake', mark: 'open', ...bad })).status).toBe(400);
    }
    expect(readPlan(1)).toBe(PLAN);
  });
});
