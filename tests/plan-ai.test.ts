import fs from 'fs';
import path from 'path';
import type Anthropic from '@anthropic-ai/sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { addClue, emptyPlan } from '../src/app/utils/plan-format';
import { linkedPages, runPlanTool } from '../src/app/utils/plan-tools';
import { approveStep, runChatTurn, StudioEvent, StudioModel, TurnParams } from '../src/app/utils/studio-ai';
import { createItem, openSessionPlan } from '../src/app/utils/studio-items';
import { loadStep } from '../src/app/utils/studio-state';
import { writeStepContent } from '../src/app/utils/studio-steps';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

type Message = Anthropic.Beta.Messages.BetaMessage;

const answer = (content: unknown[], stop_reason: string) =>
  ({ content, stop_reason, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0 } }) as unknown as Message;
const done = answer([{ type: 'text', text: 'ok' }], 'end_turn');
const call = (name: string, input: unknown) => answer([{ type: 'tool_use', id: 't', name, input }], 'tool_use');

// Plays the replies in order and repeats the last one
class FakeModel implements StudioModel {
  name = 'fake';
  calls: TurnParams[] = [];
  checks: { system: string; prompt: string }[] = [];
  constructor(private replies: Message[]) {}
  async streamTurn(params: TurnParams) {
    this.calls.push(structuredClone(params));
    return this.replies.length > 1 ? this.replies.shift()! : this.replies[0];
  }
  async checkCoherence(system: string, prompt: string) {
    this.checks.push({ system, prompt });
    return [];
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
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
async function chat(n: number, model: StudioModel) {
  const events: StudioEvent[] = [];
  await runChatTurn(n, 'Help me', model, e => events.push(e));
  return events;
}
const toolNames = (model: FakeModel) => model.calls[0].tools.map(t => t.name);
const sentText = (model: FakeModel) => JSON.stringify(model.calls[0].messages);

describe('AI partner for session plans', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test', { index: '# INDEXMARK' });
    process.env.VAULT_PATH = root;
    for (const n of [12, 13, 14]) write(`raw/sessions/session-${n}.md`, `# S${n}\n\nRECAP${n} ${'x'.repeat(5000)} END${n}\n`);
    writePage(root, 'characters/npcs/berto.md', { type: 'npc' }, '# Berto Scaglia\n\nKeeper.\n\n## Secrets (DM only)\n- Paid by the baron');
  });

  it('gets read-only tools; other items do not', async () => {
    const model = new FakeModel([done]);
    await chat(openSessionPlan().n, model);
    expect(toolNames(model)).toEqual(['propose_edit', 'report_inconsistency', 'search_wiki', 'read_page', 'read_recap']);
    expect(model.calls[0].contextEditing).toBe(true);
    const prepare = new FakeModel([done]);
    await chat(createItem('prepare', 'North', {}).n, prepare);
    expect(toolNames(prepare)).toEqual(['propose_edit', 'report_inconsistency']);
    expect(prepare.calls[0].contextEditing).toBeFalsy();
  });

  it('sees the brief, the index and the last two recaps in full', async () => {
    const model = new FakeModel([done]);
    await chat(openSessionPlan().n, model);
    const sent = sentText(model);
    for (const part of ['Where we left off', 'INDEXMARK', 'RECAP13', 'END13', 'RECAP14', 'END14']) expect(sent).toContain(part);
    expect(sent).not.toContain('RECAP12');
    expect(JSON.stringify(model.calls[0].system)).toContain('three strong starts');
  });

  it('reads pages and tells the DM which', async () => {
    const model = new FakeModel([call('read_page', { path: 'characters/npcs/berto.md' }), done]);
    const { n } = openSessionPlan();
    const events = await chat(n, model);
    expect(events).toContainEqual({ type: 'read', label: 'Berto Scaglia' });
    expect(JSON.stringify(model.calls[1].messages)).toContain('Paid by the baron');
    expect(events.at(-1)).toMatchObject({ type: 'done' });
    expect(loadStep(n).messages.length).toBe(4);
  });

  it('keeps the tools inside the wiki and the recaps', () => {
    for (const p of ['../raw/world-bible.md', 'log.md', 'nope.md']) expect(runPlanTool('read_page', { path: p })).toMatchObject({ isError: true });
    for (const s of ['99', '../x', '']) expect(runPlanTool('read_recap', { session: s })).toMatchObject({ isError: true });
    expect(runPlanTool('read_recap', { session: '12' })).toMatchObject({ label: 'Session 12 recap', content: expect.stringContaining('END12') });
    expect(runPlanTool('read_recap', { session: 'session-12' })).toMatchObject({ content: expect.stringContaining('END12') });
    expect(runPlanTool('search_wiki', { query: 'baron' })!.content).toContain('characters/npcs/berto.md — Berto Scaglia');
    expect(runPlanTool('write_page', {})).toBeNull();
  });

  it('stops a runaway exchange and says how to go on', async () => {
    const plan = new FakeModel([call('search_wiki', { query: 'x' })]);
    const events = await chat(openSessionPlan().n, plan);
    expect(plan.calls).toHaveLength(16);
    expect(events.some(e => e.type === 'error' && e.message.includes('Send "continue"'))).toBe(true);
    const step = new FakeModel([call('search_wiki', { query: 'x' })]);
    await chat(2, step);
    expect(step.calls).toHaveLength(8);
  });

  it('may propose only the plan sections', async () => {
    const { n } = openSessionPlan();
    await chat(n, new FakeModel([call('propose_edit', { section: 'Tone', new_text: 'x', reason: 'y' }), done]));
    expect(loadStep(n).proposals).toEqual([]);
  });

  it('checks the plan against the pages it links, not against its old text', async () => {
    const { n } = openSessionPlan();
    writeStepContent(n, addClue(emptyPlan(15), 'OLDCLUE'));
    const model = new FakeModel([done]);
    const result = await approveStep(n, addClue(emptyPlan(15), '[[berto|Berto]] lies'), model, false);
    expect(model.checks[0].prompt).toContain('Paid by the baron');
    expect(model.checks[0].prompt).not.toContain('OLDCLUE');
    expect(model.checks[0].system).toContain('This is a session plan.');
    expect(result).toEqual({ written: ['output/session-15-plan.md'] });
  });

  it('says when the check could not read every linked page in full', async () => {
    expect(linkedPages('[[berto]] [[Berto Scaglia]] [[nobody]]')).toMatchObject({ cut: false });
    expect(linkedPages('[[berto]] [[Berto Scaglia]]').text.match(/### wiki/g)).toHaveLength(1);
    writePage(root, 'long.md', { type: 'lore' }, `# Long\n${'y'.repeat(4001)}`);
    expect(linkedPages('[[long]]').cut).toBe(true);
    for (let i = 0; i < 31; i++) writePage(root, `p${i}.md`, { type: 'lore' }, `# P${i}`);
    const links = Array.from({ length: 31 }, (_, i) => `[[p${i}]]`).join(' ');
    expect(linkedPages(links).cut).toBe(true);
    const result = await approveStep(openSessionPlan().n, `${emptyPlan(15)}\n${links}`, new FakeModel([done]), false);
    expect(result).toMatchObject({ notice: 'The check read only part of the linked pages (up to 30, 4,000 characters each).' });
  });
});
