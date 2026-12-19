import fs from 'fs';
import path from 'path';
import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getStudio } from '../src/app/api/studio/route';
import { GET as getStepRoute, PUT as putStep } from '../src/app/api/studio/steps/[n]/route';
import { POST as approve } from '../src/app/api/studio/steps/[n]/approve/route';
import { POST as fix } from '../src/app/api/studio/steps/[n]/fix/route';
import { POST as chat } from '../src/app/api/studio/chat/route';
import { POST as srd } from '../src/app/api/studio/srd/route';
import { POST as deviations } from '../src/app/api/studio/deviations/route';
import { POST as createItemRoute } from '../src/app/api/studio/items/route';
import type { IssueInput, StudioModel } from '../src/app/utils/studio-ai';
import { markSign } from '../src/app/utils/fronts-format';
import { markClue } from '../src/app/utils/session-plan';
import { setStudioModel } from '../src/app/utils/studio-model';
import { loadStep, saveStep } from '../src/app/utils/studio-state';
import { getField } from '../src/app/utils/worldbible';
import { isolateEnv, makeCampaign, makeTempDir } from './helpers';

const BIBLE = '# World Bible\n\n## Campaign\n- **Name**: Test\n- **Rules edition**: x\n\n## Setting\n- **World**: Published: Forgotten Realms\n- **Deviations from the published canon**:\n  - (none)\n\n## Naming Conventions\n- (names)\n';

let root: string;
let available = true;
let issues: IssueInput[] = [];
const fake: StudioModel = {
  name: 'fake-model',
  async streamTurn(_params, onText) {
    onText('Hi');
    return {
      content: [{ type: 'text', text: 'Hi' }], stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0 },
    } as unknown as Anthropic.Beta.Messages.BetaMessage;
  },
  async checkCoherence() {
    return issues;
  },
  async proposeGeography() {
    return null;
  },
  async proposeCityPlan() {
    return null;
  },
  async proposeInteriorPlan() {
    return null;
  },
  async proposeDungeonPlan() {
    return null;
  },
  async findFacts() {
    return [];
  },
  async proposeNames() {
    return [];
  },
  async proposePeople() {
    return [];
  },
  async proposePerson() {
    return { who: '', looks: '', manner: '', wants: '', names: [] };
  },
  async proposeMonster() {
    return { names: [], looks: '', behaviour: '', trait: '' };
  },
  async findMissing() {
    return [];
  },
  async suggestDrawing() {
    return { generator: 'city', people: null, choices: [], reason: '' };
  },
  async checkFronts() {
    return [];
  },
  async available() {
    return available;
  },
};

const req = (body: unknown) => new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) });
const put = (body: unknown) => new Request('http://localhost/x', { method: 'PUT', body: JSON.stringify(body) });
const ctx = (n: string | number) => ({ params: Promise.resolve({ n: String(n) }) });
const bible = () => fs.readFileSync(path.join(root, 'raw', 'world-bible.md'), 'utf-8');

describe('Studio API', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'world-bible.md'), BIBLE);
    process.env.VAULT_PATH = root;
    available = true;
    issues = [];
    setStudioModel(fake);
  });
  afterEach(() => setStudioModel(null));

  it('GET /api/studio describes the steps and the AI', async () => {
    const body = await (await getStudio()).json();
    expect(body).toMatchObject({ aiAvailable: true, model: 'fake-model', hasSessions: false, published: true, rulesEdition: 'x' });
    expect(body.steps).toHaveLength(12);
    expect(body.steps.at(-1)).toMatchObject({ n: 9, id: 'summary', position: 12 });
    expect(body.steps[0]).toMatchObject({ n: 1, id: 'basics', status: 'todo' });
    expect(body.ingestCommand).toBe(`cd '${root}' && claude "design ingest of raw/worldbuilding"`);
  });

  it('GET a step returns its draft from the files', async () => {
    const body = await (await getStepRoute(new Request('http://x'), ctx(4))).json();
    expect(body.draft).toBe('## Naming Conventions\n- (names)\n');
  });

  it('PUT saves a draft and accepts a proposal', async () => {
    await putStep(put({ draft: '## Naming Conventions\n- Mine.\n' }), ctx(4));
    saveStep({ ...loadStep(4), proposals: [{ id: 'p1', section: 'Naming Conventions', newText: '- Hard consonants.', reason: 'r', status: 'pending' }] });
    const body = await (await putStep(put({ proposalId: 'p1', proposalStatus: 'accepted' }), ctx(4))).json();
    expect(body.draft).toContain('- Hard consonants.');
    expect(body.proposals[0].status).toBe('accepted');
  });

  it('PUT can clear a conversation', async () => {
    saveStep({ ...loadStep(4), messages: [{ role: 'user', content: 'hi' }], usage: { input: 5, output: 5, cacheRead: 0 } });
    const body = await (await putStep(put({ clearMessages: true }), ctx(4))).json();
    expect(body.messages).toEqual([]);
    expect(body.usage).toEqual({ input: 5, output: 5, cacheRead: 0 });
  });

  it('chat streams NDJSON events', async () => {
    const res = await chat(req({ n: 4, message: 'hello' }));
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const lines = (await res.text()).trim().split('\n').map(l => JSON.parse(l));
    expect(lines[0]).toEqual({ type: 'text', text: 'Hi' });
    expect(lines.at(-1).type).toBe('done');
  });

  it('chat answers 503 without credentials', async () => {
    available = false;
    expect((await chat(req({ n: 4, message: 'hello' }))).status).toBe(503);
  });

  it('approve writes, or returns the issues first', async () => {
    issues = [{ file: 'raw/house-rules.md', quote: 'q', problem: 'p', proposed_fix: 'f', severity: 'error' }];
    const first = await (await approve(req({}), ctx(4))).json();
    expect(first.issues).toHaveLength(1);
    const second = await (await approve(req({ skipCheck: true }), ctx(4))).json();
    expect(second.written).toEqual(['raw/world-bible.md']);
  });

  it('approve without credentials skips the check', async () => {
    available = false;
    issues = [{ file: 'x', quote: 'q', problem: 'p', proposed_fix: 'f', severity: 'error' }];
    expect((await (await approve(req({}), ctx(4))).json()).written).toEqual(['raw/world-bible.md']);
  });

  it('fix sends an inconsistency to the step that owns the file', async () => {
    saveStep({ ...loadStep(7), inconsistencies: [{ id: 'i1', file: 'raw/house-rules.md', quote: 'q', problem: 'p', proposedFix: 'f', severity: 'error', status: 'open' }] });
    const body = await (await fix(req({ inconsistencyId: 'i1' }), ctx(7))).json();
    expect(body).toEqual({ targetStep: 5 });
    expect(loadStep(5).inconsistencies[0]).toMatchObject({ problem: 'p', status: 'open' });
    expect(loadStep(7).inconsistencies[0].status).toBe('fixed');
  });

  it('fix finds the step that owns the truths', async () => {
    await putStep(put({ draft: '## Campaign Truths\n- The sea is dying.\n' }), ctx(10));
    await approve(req({ skipCheck: true }), ctx(10));
    saveStep({ ...loadStep(4), inconsistencies: [{ id: 'i', file: 'raw/world-bible.md', quote: 'The sea is dying.', problem: 'p', proposedFix: 'f', severity: 'error', status: 'open' }] });
    expect(await (await fix(req({ inconsistencyId: 'i' }), ctx(4))).json()).toEqual({ targetStep: 10 });
  });

  it('fix cannot target the wiki', async () => {
    saveStep({ ...loadStep(7), inconsistencies: [{ id: 'i1', file: 'wiki/a.md', quote: 'q', problem: 'p', proposedFix: 'f', severity: 'error', status: 'open' }] });
    expect(await (await fix(req({ inconsistencyId: 'i1' }), ctx(7))).json()).toEqual({ targetStep: null });
  });

  it('srd "none" records the choice and approves step 6', async () => {
    expect((await srd(req({ edition: 'none' }))).status).toBe(200);
    expect(getField(bible(), 'Campaign', 'Rules edition')).toBe('none');
    expect(loadStep(6).status).toBe('approved');
  });

  it('deviations are added to the Setting', async () => {
    await deviations(req({ text: 'Elminster is dead.' }));
    expect(bible()).toContain('  - Elminster is dead.');
  });

  it('creates preparations and interludes once play has started', async () => {
    expect((await createItemRoute(req({ kind: 'prepare', title: 'North' }))).status).toBe(409);
    fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'sessions', 'session-03.md'), '# 3');
    const res = await createItemRoute(req({ kind: 'interlude', title: 'Ashford burns', dateInWorld: '1492-Flamerule-03', afterSession: 'session-03' }));
    expect(res.status).toBe(201);
    const { n } = await res.json();
    const body = await (await getStudio()).json();
    expect(body.latestSession).toBe('session-03');
    expect(body.items[0]).toMatchObject({ n, kind: 'interlude', title: 'Ashford burns', status: 'draft' });
    expect(body.items[0].ingestCommand).toContain('claude "interlude ingest of raw/interludes/');
    expect((await getStepRoute(new Request('http://x'), ctx(n))).status).toBe(200);
    expect((await createItemRoute(req({ kind: 'other', title: 'x' }))).status).toBe(400);
  });

  it('approving an ingested item answers 409', async () => {
    fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'sessions', 'session-01.md'), '# 1');
    const { n } = await (await createItemRoute(req({ kind: 'prepare', title: 'North' }))).json();
    await approve(req({ skipCheck: true }), ctx(n));
    const file = (await (await getStudio()).json()).items[0].file;
    fs.writeFileSync(path.join(root, 'wiki', 'log.md'), `## [design] design — North (${file})\n`);
    expect((await approve(req({ skipCheck: true }), ctx(n))).status).toBe(409);
  });

  it('lists the inherited step first in a campaign made from another world', async () => {
    fs.mkdirSync(path.join(root, '.dm-second-brain', 'studio'), { recursive: true });
    fs.writeFileSync(path.join(root, '.dm-second-brain', 'studio', 'inherited.json'), '{"id":"silverbrook","title":"Silverbrook Campaign"}');
    const body = await (await getStudio()).json();
    expect(body.steps[0]).toMatchObject({ n: 0, id: 'inherited', title: 'Inherited world' });
    expect(body.inheritedFrom).toEqual({ id: 'silverbrook', title: 'Silverbrook Campaign' });
    expect(body.inheritedIngestCommand).toContain('raw/setting/from-silverbrook/');
    expect((await getStepRoute(new Request('http://x'), ctx(0))).status).toBe(200);
  });

  it('rejects a bad step and answers 409 without a campaign', async () => {
    expect((await getStepRoute(new Request('http://x'), ctx('13'))).status).toBe(400);
    delete process.env.VAULT_PATH;
    expect((await getStudio()).status).toBe(409);
  });

  it('opens the next session plan before the first session', async () => {
    const res = await createItemRoute(req({ kind: 'session' }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ n: 101 });
    const overview = await (await getStudio()).json();
    expect(overview.items).toMatchObject([{ n: 101, kind: 'session', session: 1, status: 'draft', ingestCommand: null }]);
  });

  describe('session plan drafts', () => {
    const read = async () => (await getStepRoute(req({}), ctx(101))).json();
    const file = () => fs.readFileSync(path.join(root, 'output', 'session-01-plan.md'), 'utf-8');
    const save = () => approve(req({ skipCheck: true }), ctx(101));
    const withClue = (line: string) => `## Secrets and clues\n${line}\n`;
    beforeEach(async () => {
      await createItemRoute(req({ kind: 'session' }));
      await putStep(put({ draft: withClue('- [ ] a') }), ctx(101));
      await save();
    });

    it('says when changes have not reached the plan file', async () => {
      expect((await read()).unsaved).toBe(false);
      const res = await putStep(put({ draft: withClue('- [ ] a\n- [ ] b') }), ctx(101));
      expect((await res.json()).unsaved).toBe(true);
      expect((await read()).unsaved).toBe(true);
      await save();
      expect((await read()).unsaved).toBe(false);
    });

    it('does not count a tick made at the table as an unsaved change', async () => {
      await putStep(put({ draft: withClue('- [ ] a') }), ctx(101));
      markClue(1, 'a', 'revealed');
      expect((await read()).unsaved).toBe(false);
    });

    it('keeps a discard written in the draft', async () => {
      const { draftBase } = await read();
      await putStep(put({ draft: withClue('- [-] a'), base: draftBase }), ctx(101));
      await save();
      expect(file()).toContain('- [-] a');
    });

    it('keeps a tick made after the Studio page was opened', async () => {
      const { draftBase } = await read();
      markClue(1, 'a', 'revealed');
      await putStep(put({ draft: withClue('- [ ] a\n- [ ] b'), base: draftBase }), ctx(101));
      await save();
      expect(file()).toContain('- [x] a\n- [ ] b');
    });

    it('puts an accepted proposal under the heading the DM typed', async () => {
      await putStep(put({ draft: '## Secrets and Clues\n- old\n' }), ctx(101));
      saveStep({ ...loadStep(101), proposals: [{ id: 'p', section: 'Secrets and clues', newText: '- new', reason: '', status: 'pending' }] });
      const { draft } = await (await putStep(put({ proposalId: 'p', proposalStatus: 'accepted' }), ctx(101))).json();
      expect(draft.match(/## /g)).toHaveLength(1);
      expect(draft).toContain('- new');
    });
  });

  it('keeps a sign ticked while an older fronts draft was open', async () => {
    const file = path.join(root, 'output', 'fronts.md');
    const text = '# Fronts\n\n## Baron\n- [ ] a\n- [ ] b\n';
    await putStep(put({ draft: text }), ctx(11));
    await approve(req({ skipCheck: true }), ctx(11));
    const { draftBase } = await (await getStepRoute(req({}), ctx(11))).json();
    fs.writeFileSync(file, markSign(text, 'Baron', 'a', true, 1)!);
    await putStep(put({ draft: text.replace('## Baron\n', '## Baron\n- **Goal**: g\n'), base: draftBase }), ctx(11));
    await approve(req({ skipCheck: true }), ctx(11));
    expect(fs.readFileSync(file, 'utf-8')).toBe('# Fronts\n\n## Baron\n- **Goal**: g\n- [x] a (session-01)\n- [ ] b\n');
  });

  it('an accepted proposal never unticks a sign or resumes a front', async () => {
    const text = '# Fronts\n\n## Baron\n- **Stopped**: session-02\n- [x] a (session-01)\n- [ ] b\n';
    await putStep(put({ draft: text }), ctx(11));
    await approve(req({ skipCheck: true }), ctx(11));
    saveStep({ ...loadStep(11), proposals: [{ id: 'p', section: 'Baron', newText: '- **Goal**: g\n- [ ] a\n- [x] b\n- [ ] c', reason: '', status: 'pending' }] });
    await putStep(put({ proposalId: 'p', proposalStatus: 'accepted' }), ctx(11));
    await approve(req({ skipCheck: true }), ctx(11));
    expect(fs.readFileSync(path.join(root, 'output', 'fronts.md'), 'utf-8').trim()).toBe(
      '# Fronts\n\n## Baron\n- **Goal**: g\n- **Stopped**: session-02\n- [x] a (session-01)\n- [x] b\n- [ ] c',
    );
  });
});
