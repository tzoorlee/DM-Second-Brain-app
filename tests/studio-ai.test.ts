import fs from 'fs';
import path from 'path';
import type Anthropic from '@anthropic-ai/sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  approveStep,
  buildContext,
  buildSystem,
  IssueInput,
  runChatTurn,
  StudioEvent,
  StudioModel,
  TurnParams,
} from '../src/app/utils/studio-ai';
import { TRUTHS_COHERENCE } from '../src/app/utils/studio-prompts';
import { createItem, openSessionPlan } from '../src/app/utils/studio-items';
import { loadStep, saveStep } from '../src/app/utils/studio-state';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

type Block = Anthropic.Beta.Messages.BetaContentBlock;

const message = (content: Block[], stop: Anthropic.Beta.Messages.BetaStopReason = 'end_turn') =>
  ({
    id: 'msg', type: 'message', role: 'assistant', model: 'fake', content, stop_reason: stop, stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2, cache_creation_input_tokens: 0 },
  }) as unknown as Anthropic.Beta.Messages.BetaMessage;

const text = (t: string) => ({ type: 'text', text: t, citations: null }) as unknown as Block;
const toolUse = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input }) as unknown as Block;

// Plays back one scripted reply per model call and records what it was sent
class FakeModel implements StudioModel {
  name = 'fake';
  calls: TurnParams[] = [];
  coherencePrompts: string[] = [];
  constructor(
    private replies: ((onText: (t: string) => void) => Anthropic.Beta.Messages.BetaMessage)[],
    private issues: IssueInput[] = [],
  ) {}
  async streamTurn(params: TurnParams, onText: (t: string) => void) {
    this.calls.push(structuredClone(params));
    const reply = this.replies.shift();
    if (!reply) throw new Error('no scripted reply');
    return reply(onText);
  }
  async checkCoherence(_system: string, prompt: string) {
    this.coherencePrompts.push(prompt);
    return this.issues;
  }
  async proposeGeography() {
    return null;
  }
  async proposeCityPlan() {
    return null;
  }
  async proposeInteriorPlan() {
    return null;
  }
  async proposeDungeonPlan() {
    return null;
  }
  async findFacts() {
    return [];
  }
  async proposeNames() {
    return [];
  }
  async proposePeople() {
    return [];
  }
  async proposePerson() {
    return { who: '', looks: '', manner: '', wants: '', names: [] };
  }
  async proposeMonster() {
    return { names: [], looks: '', behaviour: '', trait: '' };
  }
  async findMissing() {
    return [];
  }
  async suggestDrawing() {
    return { generator: 'city', people: null, choices: [], reason: '' };
  }
  async checkFronts() {
    return [];
  }
  async available() {
    return true;
  }
}

let root: string;
const BIBLE = '# World Bible\n\n## Campaign\n- **Name**: Test\n\n## Tone and Atmosphere\n- (tone)\n\n## Naming Conventions\n- (names)\n';

async function chat(n: number, msg: string, model: StudioModel) {
  const events: StudioEvent[] = [];
  await runChatTurn(n, msg, model, e => events.push(e));
  return events;
}

describe('Studio AI', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'world-bible.md'), BIBLE);
    process.env.VAULT_PATH = root;
  });

  it('streams a text answer and saves the exchange', async () => {
    const model = new FakeModel([
      onText => {
        onText('Hello ');
        onText('DM');
        return message([text('Hello DM')]);
      },
    ]);
    const events = await chat(2, 'Make it grim', model);
    expect(events.filter(e => e.type === 'text').map(e => (e as { text: string }).text).join('')).toBe('Hello DM');
    expect(events.at(-1)).toMatchObject({ type: 'done' });
    const state = loadStep(2);
    expect(state.status).toBe('in-progress');
    expect(state.messages[0]).toEqual({ role: 'user', content: 'Make it grim' });
    expect(state.messages[1].role).toBe('assistant');
    expect(state.usage).toEqual({ input: 10, output: 5, cacheRead: 2 });
  });

  it('sends the context and the draft with the new message only', async () => {
    const model = new FakeModel([() => message([text('ok')]), () => message([text('ok')])]);
    await chat(4, 'first', model);
    await chat(4, 'second', model);
    const last = model.calls[1].messages;
    expect(last[0]).toEqual({ role: 'user', content: 'first' });
    const blocks = last.at(-1)!.content as { type: string; text: string }[];
    expect(blocks.map(b => b.text).join('\n')).toContain('## Naming Conventions');
    expect(blocks.at(-1)!.text).toBe('second');
  });

  it('separates what it says before and after using a tool', async () => {
    const say = (t: string) => (onText: (t: string) => void) => {
      onText(t);
      return message([text(t), toolUse('t1', 'report_inconsistency', {})], 'tool_use');
    };
    const end = (onText: (t: string) => void) => {
      onText('Two');
      onText('!');
      return message([text('Two!')]);
    };
    const events = await chat(2, 'x', new FakeModel([say('One.'), end]));
    expect(events.map(e => (e.type === 'text' ? e.text : '')).join('')).toBe('One.\n\nTwo!');
  });

  it('turns propose_edit for an owned section into a pending proposal', async () => {
    const model = new FakeModel([
      () => message([toolUse('t1', 'propose_edit', { section: 'Tone and Atmosphere', new_text: '- Grim.', reason: 'You asked' })], 'tool_use'),
      () => message([text('Done')]),
    ]);
    const events = await chat(2, 'Make it grim', model);
    expect(events.find(e => e.type === 'proposal')).toMatchObject({ proposal: { section: 'Tone and Atmosphere', newText: '- Grim.', status: 'pending' } });
    const results = model.calls[1].messages.at(-1)!.content as { type: string; tool_use_id: string; is_error?: boolean }[];
    expect(results[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(results[0].is_error).toBeFalsy();
    expect(loadStep(2).proposals).toHaveLength(1);
    expect(loadStep(2).draft).toBeNull();
  });

  it('refuses a proposal for a section the step does not own', async () => {
    const model = new FakeModel([
      () => message([toolUse('t1', 'propose_edit', { section: 'Cosmology', new_text: '- x', reason: 'r' })], 'tool_use'),
      () => message([text('Sorry')]),
    ]);
    const events = await chat(4, 'names', model);
    expect(events.some(e => e.type === 'proposal')).toBe(false);
    const results = model.calls[1].messages.at(-1)!.content as { is_error?: boolean; content: string }[];
    expect(results[0].is_error).toBe(true);
    expect(results[0].content).toContain('Naming Conventions');
  });

  it('records a reported inconsistency', async () => {
    const issue = { file: 'raw/world-bible.md', quote: 'low-magic', problem: 'Archmages everywhere', proposed_fix: 'Make it one archmage', severity: 'error' };
    const model = new FakeModel([() => message([toolUse('t1', 'report_inconsistency', issue)], 'tool_use'), () => message([text('Noted')])]);
    const events = await chat(7, 'A school of archmages', model);
    expect(events.find(e => e.type === 'inconsistency')).toMatchObject({ inconsistency: { problem: 'Archmages everywhere', status: 'open', severity: 'error' } });
    expect(loadStep(7).inconsistencies).toHaveLength(1);
  });

  it('a failure mid-stream reports an error and leaves the step as it was', async () => {
    const model = new FakeModel([
      onText => {
        onText('par');
        throw new Error('network down');
      },
    ]);
    const before = loadStep(2);
    const events = await chat(2, 'hello', model);
    expect(events.at(-1)).toMatchObject({ type: 'error' });
    expect(loadStep(2)).toEqual(before);
  });

  it('a refusal is reported and nothing is saved', async () => {
    const model = new FakeModel([() => message([], 'refusal')]);
    const events = await chat(2, 'hello', model);
    expect(events.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('declined') });
    expect(loadStep(2).messages).toEqual([]);
  });

  it('approval with open issues writes nothing; skipping the check writes', async () => {
    const issue: IssueInput = { file: 'raw/world-bible.md', quote: 'x', problem: 'p', proposed_fix: 'f', severity: 'error' };
    const model = new FakeModel([], [issue]);
    const draft = '## Naming Conventions\n- Hard consonants.\n';
    const first = await approveStep(4, draft, model, false);
    expect('issues' in first && first.issues).toHaveLength(1);
    expect(fs.readFileSync(path.join(root, 'raw', 'world-bible.md'), 'utf-8')).toBe(BIBLE);
    expect(loadStep(4).inconsistencies).toHaveLength(1);
    const second = await approveStep(4, draft, model, true);
    expect(second).toEqual({ written: ['raw/world-bible.md'] });
    expect(loadStep(4).status).toBe('approved');
    expect(fs.readFileSync(path.join(root, 'raw', 'world-bible.md'), 'utf-8')).toContain('- Hard consonants.');
  });

  it('approving step 7 locks its maps, approving step 4 locks nothing', async () => {
    const { saveCity, cityKey, playersCity } = await import('../src/app/utils/atlas');
    const { defaultCity } = await import('../src/app/utils/city/check');
    const plan = { ...defaultCity(7), places: [] };
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
    const input = (studio: number) => ({ id: null, name: 'Ashford', place: null, plan, image: png, playersImage: png, playersKey: cityKey(playersCity(plan)), replace: false, studio });
    saveCity(input(7));
    saveCity(input(4));
    await approveStep(4, '## Naming Conventions\n- Hard consonants.\n', null, true);
    const maps = () => JSON.parse(fs.readFileSync(path.join(root, 'output/maps/atlas.json'), 'utf-8')).maps;
    expect(maps().some((m: { locked?: boolean }) => m.locked)).toBe(false);
    await approveStep(7, '## Factions\n- The guild.\n', null, true);
    expect(maps().map((m: { studio: number; locked?: boolean }) => [m.studio, m.locked ?? false])).toEqual([[7, true], [4, false]]);
  });

  it('an unreadable atlas does not stop approval, and says the maps are not locked', async () => {
    fs.mkdirSync(path.join(root, 'output/maps'), { recursive: true });
    fs.writeFileSync(path.join(root, 'output/maps/atlas.json'), '{ broken');
    const res = await approveStep(7, '## Factions\n- The guild.\n', null, true);
    expect(res).toMatchObject({ written: ['raw/worldbuilding/factions.md'], notice: expect.stringContaining('maps') });
    expect(loadStep(7).status).toBe('approved');
  });

  it('a warning does not stop the save, and stays open for the DM', async () => {
    const issue: IssueInput = { file: 'draft', quote: 'x', problem: 'p', proposed_fix: 'f', severity: 'warning' };
    const draft = '## Naming Conventions\n- Hard consonants.\n';
    const res = await approveStep(4, draft, new FakeModel([], [issue]), false);
    expect(res).toMatchObject({ written: ['raw/world-bible.md'], issues: [{ problem: 'p' }] });
    expect(loadStep(4)).toMatchObject({ status: 'approved', inconsistencies: [{ problem: 'p', status: 'open' }] });
    // Together with an error it does stop
    expect(await approveStep(4, draft, new FakeModel([], [issue, { ...issue, severity: 'error' }]), false)).not.toHaveProperty('written');
  });

  it('tells the AI what the DM decided to keep, in every step, but not what was fixed', async () => {
    const issue: IssueInput = { file: 'draft', quote: 'x', problem: 'XKEPT', proposed_fix: 'f', severity: 'error' };
    const draft = '## Naming Conventions\n- Hard consonants.\n';
    await approveStep(4, draft, new FakeModel([], [issue]), false);
    expect(buildContext(2, 'x')).not.toContain('XKEPT');
    await approveStep(4, draft, null, true);
    expect(buildContext(2, 'x')).toContain('XKEPT');
    // Found, then gone at the next check: fixed
    await approveStep(4, draft, new FakeModel([], [{ ...issue, problem: 'XFIXED' }]), false);
    await approveStep(4, draft, new FakeModel([], []), false);
    expect(loadStep(4).inconsistencies.map(i => i.status)).toEqual(['kept', 'fixed']);
    expect(buildContext(2, 'x')).not.toContain('XFIXED');
  });

  it('sees the basics before they are approved', () => {
    saveStep({ ...loadStep(1), draft: '## Campaign\n- **Name**: Test\n- **Output language**: Italiano\n\n## Setting\n- **World**: Published: Eberron\n' });
    const context = buildContext(2, 'ciao');
    expect(context).toContain('**Output language**: Italiano');
    expect(context).toContain('- (tone)');
    expect(buildSystem(2).map(b => b.text).join('\n')).toContain('Published setting:');
    expect(fs.readFileSync(path.join(root, 'raw', 'world-bible.md'), 'utf-8')).toBe(BIBLE);
  });

  it('the approval check does not compare a step with the old text of its own sections', async () => {
    const model = new FakeModel([], []);
    await approveStep(4, '## Naming Conventions\n- Hard consonants.\n', model, false);
    const prompt = model.coherencePrompts[0];
    expect(prompt).toContain('- Hard consonants.');
    expect(prompt).not.toContain('- (names)');
    expect(prompt).toContain('- (tone)');
  });

  it('the approval check leaves out the file a whole-file step replaces', async () => {
    fs.writeFileSync(path.join(root, 'raw', 'house-rules.md'), '# House Rules\n- Old crit rule.\n');
    const model = new FakeModel([], []);
    await approveStep(5, '# House Rules\n- New crit rule.\n', model, false);
    expect(model.coherencePrompts[0]).not.toContain('Old crit rule');
    expect(model.coherencePrompts[0]).toContain('New crit rule');
  });

  it('a chat turn keeps draft edits saved while it was running', async () => {
    const model = new FakeModel([
      () => {
        saveStep({ ...loadStep(2), draft: '## Tone and Atmosphere\n- Edited meanwhile.\n' });
        return message([text('ok')]);
      },
    ]);
    await chat(2, 'hello', model);
    expect(loadStep(2).draft).toBe('## Tone and Atmosphere\n- Edited meanwhile.\n');
    expect(loadStep(2).messages).toHaveLength(2);
  });

  it('a cut-off answer is reported and not saved', async () => {
    const model = new FakeModel([() => message([toolUse('t1', 'propose_edit', { section: 'Tone' })], 'max_tokens')]);
    const events = await chat(2, 'hello', model);
    expect(events.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('cut off') });
    expect(loadStep(2).messages).toEqual([]);
  });

  it('approval without a model writes directly', async () => {
    expect(await approveStep(4, '## Naming Conventions\n- Soft.\n', null, false)).toEqual({ written: ['raw/world-bible.md'] });
  });

  it('adds wiki pages to the context once the campaign has a session', () => {
    writePage(root, 'characters/npcs/aldric.md', { type: 'npc', status: 'dead', pg_known: true }, '# Aldric Ironwood\n\nCaptain of the guard, killed in session 14.');
    fs.writeFileSync(path.join(root, 'wiki', 'index.md'), '# Index\n- [[aldric|Aldric Ironwood]]\n');
    expect(buildContext(7, 'Aldric')).not.toContain('Aldric Ironwood');
    fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'sessions', 'session-01.md'), '# Session 1');
    const context = buildContext(7, 'Aldric');
    expect(context).toContain('wiki/index.md');
    expect(context).toContain('killed in session 14');
  });

  it('briefs an interlude about per-fact knowledge and lets it edit any section', async () => {
    fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'sessions', 'session-01.md'), '# 1');
    const item = createItem('interlude', 'Ashford burns', { dateInWorld: '1492-Flamerule-03', afterSession: 'session-01' });
    const text = buildSystem(item.n).map(b => b.text).join('\n');
    expect(text).toContain('PCs know');
    expect(text).toContain('any of its "## " sections');
  });

  it('puts written interludes in the context, and leaves the item\'s own file out of its check', () => {
    fs.mkdirSync(path.join(root, 'raw', 'interludes'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'interludes', '2027-01-01-old.md'), '# Old\n- The mill burned.\n');
    expect(buildContext(2, 'x')).toContain('The mill burned.');
    fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw', 'sessions', 'session-01.md'), '# 1');
    const item = createItem('prepare', 'North', {});
    fs.mkdirSync(path.join(root, 'raw', 'worldbuilding'), { recursive: true });
    fs.writeFileSync(path.join(root, item.file), '# North\n- Old idea.\n');
    expect(buildContext(item.n, 'x', true)).not.toContain('Old idea.');
    expect(buildContext(item.n, 'x', false)).toContain('Old idea.');
  });

  it('caches the system prompt at its last block', () => {
    const system = buildSystem(2);
    expect(system.at(-1)).toMatchObject({ cache_control: { type: 'ephemeral' } });
    expect(system.slice(0, -1).every(b => !('cache_control' in b) || !b.cache_control)).toBe(true);
    expect(system.map(b => b.text).join('\n')).toContain('Tone and Atmosphere');
  });

  it('leaves earlier thinking out of the next message, and keeps it within an exchange', async () => {
    const thinking = { type: 'thinking', thinking: 'hm', signature: 's' } as unknown as Block;
    const tool = toolUse('t1', 'propose_edit', { section: 'Tone and Atmosphere', new_text: 'Grim', reason: 'r' });
    const model = new FakeModel([
      () => message([thinking, tool], 'tool_use'),
      () => message([thinking, text('Done')]),
      () => message([thinking]),
      () => message([text('ok')]),
    ]);
    await chat(2, 'one', model);
    expect(JSON.stringify(model.calls[1].messages)).toContain('"thinking"');
    await chat(2, 'two', model);
    await chat(2, 'three', model);
    const sent = model.calls[3].messages;
    expect(JSON.stringify(sent)).not.toContain('"thinking"');
    expect(sent[1]).toEqual({ role: 'assistant', content: [tool] });
    expect(sent.every(m => m.content.length > 0)).toBe(true);
  });

  it('treats the hook and truths as text the players read', async () => {
    const system = buildSystem(10).map(b => b.text).join('\n');
    expect(system).toContain('Current step: 10 of 12');
    expect(system).toContain('The players read');
    const systems: string[] = [];
    const model = new FakeModel([]);
    model.checkCoherence = async s => {
      systems.push(s);
      return [];
    };
    await approveStep(10, '## Campaign Hook\nStop the baron.\n', model, false);
    await approveStep(4, '## Naming Conventions\n- x\n', model, false);
    expect(systems.map(s => s.includes(TRUTHS_COHERENCE))).toEqual([true, false]);
  });

  it('shows the fronts, as plans, only where the DM works with them', () => {
    const write = (rel: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), body);
    };
    write('raw/sessions/session-01.md', '# S1\n');
    expect(buildContext(11, 'x')).not.toContain('output/fronts.md');
    write('output/fronts.md', '# Fronts\n\n## XBARON\n- [ ] a\n');
    const items = [createItem('prepare', 'North', {}), createItem('interlude', 'Fire', { dateInWorld: '1', afterSession: 'session-01' }), openSessionPlan()];
    for (const n of [10, 11, ...items.map(i => i.n)]) {
      expect(buildContext(n, 'x')).toContain('XBARON');
      expect(buildContext(n, 'x')).toContain('Ticked signs happened. The others are plans');
    }
    for (const n of [1, 2, 3, 4, 5, 7, 8, 9]) expect(buildContext(n, 'x')).not.toContain('XBARON');
    expect(buildContext(11, 'x', true)).not.toContain('XBARON');
    expect(buildContext(10, 'x', true)).toContain('XBARON');
  });
});
