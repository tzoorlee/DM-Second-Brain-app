import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { briefText, buildBrief } from '../src/app/utils/brief';
import { acceptSuggestion, checkFronts, dismissSuggestion, frontsView, setFrontStopped, setSign } from '../src/app/utils/fronts';
import { approveStep, FrontMove, StudioModel } from '../src/app/utils/studio-ai';
import { listItems } from '../src/app/utils/studio-items';
import { FRONTS_RULE } from '../src/app/utils/studio-prompts';
import { loadStep, saveStep } from '../src/app/utils/studio-state';
import { isolateEnv, makeCampaign, makeTempDir } from './helpers';

const MD = '# Fronts\n\n## Baron\n- **Goal**: harbour\n- [ ] Boats stop\n- [ ] Fishermen vanish\n\n## Guild\n- [ ] Ledger found\n\n## Cult\n- **Stopped**: session-12\n- [ ] Eclipse\n';

let root: string;
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const fronts = () => fs.readFileSync(path.join(root, 'output/fronts.md'), 'utf-8');
const recap = (n: number) => write(`raw/sessions/session-${n}.md`, `# S${n}\n\nRECAP${n}\n`);
const move = (front: string, kind: FrontMove['kind'] = 'off-screen'): FrontMove => ({ front, kind, reason: `because of ${front}`, interlude: kind === 'off-screen' ? 'Le barche restano in porto. I PG non lo sanno.' : '' });

function fake(answer: (call: number) => FrontMove[] | Promise<FrontMove[]>) {
  const prompts: string[] = [];
  const model = {
    name: 'fake',
    checkFronts: async (_system: string, prompt: string) => answer(prompts.push(prompt)),
    checkCoherence: async () => [],
    available: async () => true,
  } as unknown as StudioModel;
  return { model, prompts };
}
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};

describe('fronts', () => {
  isolateEnv();
  beforeEach(async () => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    write('raw/world-bible.md', '# B\n\nBIBLEMARK\n');
    write('raw/interludes/2026-01-01-x.md', 'INTERLUDEMARK');
    recap(12);
    recap(13);
    await approveStep(11, MD, null, true);
  });

  it('is due only for recaps saved after the fronts', () => {
    expect(frontsView()).toMatchObject({ due: false, suggestions: [], reminders: [], skipped: 0 });
    recap(14);
    expect(frontsView().due).toBe(true);
  });

  it('starts from now for a file written by hand', () => {
    fs.rmSync(path.join(root, '.dm-second-brain'), { recursive: true });
    expect(frontsView().due).toBe(false);
    recap(14);
    expect(frontsView().due).toBe(true);
  });

  it('is not due without fronts or with none active', () => {
    recap(14);
    write('output/fronts.md', '# Fronts\n\n## Cult\n- **Stopped**: yes\n- [ ] a\n');
    expect(frontsView().due).toBe(false);
    fs.rmSync(path.join(root, 'output/fronts.md'));
    expect(frontsView()).toMatchObject({ due: false, fronts: [] });
  });

  it('reads the new recaps once, and keeps the answer', async () => {
    recap(14);
    const { model, prompts } = fake(() => [move('Baron')]);
    const [a, b] = await Promise.all([checkFronts(model), checkFronts(model)]);
    expect(a).toEqual(b);
    await checkFronts(model);
    expect(prompts).toHaveLength(1);
    for (const part of ['Boats stop', 'BIBLEMARK', 'RECAP14', 'INTERLUDEMARK']) expect(prompts[0]).toContain(part);
    expect(prompts[0]).not.toContain('RECAP13');
    expect(frontsView()).toMatchObject({ due: false, suggestions: [{ front: 'Baron', sign: 'Boats stop', kind: 'off-screen', reason: 'because of Baron' }] });
    expect(briefText(buildBrief())).not.toContain('because of Baron');
    expect(buildBrief().fronts.suggestions).toHaveLength(1);
  });

  it('reads at most the last five recaps and says how many it left out', async () => {
    for (let n = 14; n <= 20; n++) recap(n);
    const { model, prompts } = fake(() => []);
    expect(await checkFronts(model)).toMatchObject({ due: false, skipped: 2, suggestions: [] });
    expect(prompts[0]).toContain('RECAP16');
    expect(prompts[0]).not.toContain('RECAP15');
  });

  it('a failed check can be tried again', async () => {
    recap(14);
    const { model } = fake(call => {
      if (call === 1) throw new Error('down');
      return [move('Guild')];
    });
    await expect(checkFronts(model)).rejects.toThrow('down');
    expect(frontsView().due).toBe(true);
    expect((await checkFronts(model)).suggestions).toHaveLength(1);
  });

  it('ignores moves it cannot use', async () => {
    recap(14);
    const { model } = fake(() => [move('Nobody'), move('Cult'), move('Baron', 'in-play'), move('Baron', 'stopped')]);
    expect((await checkFronts(model)).suggestions).toMatchObject([{ front: 'Baron', kind: 'in-play' }]);
  });

  it('drops a suggestion when its front changes during the check or after it', async () => {
    recap(14);
    const { model } = fake(() => {
      setSign('Baron', 'Boats stop', true);
      return [move('Baron'), move('Guild')];
    });
    const { suggestions } = await checkFronts(model);
    expect(suggestions.map(s => s.front)).toEqual(['Guild']);
    write('output/fronts.md', fronts().replace('Ledger found', 'Ledger burnt'));
    expect(frontsView().suggestions).toEqual([]);
    expect(status(() => acceptSuggestion(suggestions[0].id, '1492'))).toBe(404);
    expect(listItems()).toEqual([]);
  });

  it('never writes into another campaign opened during the check', async () => {
    recap(14);
    const other = makeCampaign(makeTempDir(), 'other');
    const { model } = fake(() => {
      process.env.VAULT_PATH = other;
      return [move('Baron')];
    });
    await expect(checkFronts(model)).rejects.toThrow('campaign');
    expect(fs.existsSync(path.join(other, '.dm-second-brain'))).toBe(false);
    process.env.VAULT_PATH = root;
    expect(frontsView().due).toBe(true);
  });

  it('accepts what the recap already tells, without an interlude', async () => {
    recap(14);
    const { suggestions } = await checkFronts(fake(() => [move('Baron', 'in-play'), move('Guild', 'stopped')]).model);
    expect(suggestions.map(s => s.sign)).toEqual(['Boats stop', null]);
    for (const s of suggestions) expect(acceptSuggestion(s.id)).toEqual({ item: null });
    expect(fronts()).toBe(MD.replace('[ ] Boats stop', '[x] Boats stop (session-14)').replace('## Guild\n', '## Guild\n- **Stopped**: session-14\n'));
    expect(listItems()).toEqual([]);
    expect(frontsView()).toMatchObject({ suggestions: [], reminders: [] });
  });

  it('turns an off-screen sign into an interlude draft, and reminds until it is approved', async () => {
    recap(14);
    const [{ id }] = (await checkFronts(fake(() => [move('Baron')]).model)).suggestions;
    expect(status(() => acceptSuggestion(id, ' '))).toBe(400);
    expect(fronts()).toBe(MD);
    expect(listItems()).toEqual([]);

    const { item } = acceptSuggestion(id, '1492-Flamerule-03');
    expect(fronts()).toContain('- [x] Boats stop (session-14)');
    const draft = loadStep(item!).draft!;
    expect(draft).toBe('---\ndate_in_world: "1492-Flamerule-03"\nafter_session: session-14\n---\n\n# Boats stop\n\nLe barche restano in porto. I PG non lo sanno.\n');
    expect(status(() => acceptSuggestion(id, '1492'))).toBe(404);
    const reminders = [{ front: 'Baron', sign: 'Boats stop', item }];
    expect(frontsView().reminders).toEqual(reminders);

    setSign('Baron', 'Boats stop', false);
    expect(frontsView().reminders).toEqual([]);
    expect(loadStep(item!).draft).toBe(draft);
    setSign('Baron', 'Boats stop', true);
    expect(frontsView().reminders).toEqual(reminders);
    await approveStep(item!, draft, null, true);
    expect(frontsView().reminders).toEqual([]);
  });

  it('keeps a long sign out of the file name', async () => {
    const sign = 'The fishermen of the old harbour '.repeat(12).trim();
    write('output/fronts.md', `# Fronts\n\n## Baron\n- [ ] ${sign}\n`);
    recap(14);
    const [{ id }] = (await checkFronts(fake(() => [move('Baron')]).model)).suggestions;
    const { item } = acceptSuggestion(id, '1492');
    expect(path.basename(listItems().find(i => i.n === item)!.file).length).toBeLessThan(100);
    expect(frontsView().reminders).toHaveLength(1);
  });

  it.each([
    ['the title the AI gave', 'Boats stop; nets rot on the quay.', 'Le barche ferme.', 'Le barche ferme'],
    ['a short sign when there is no title', 'Boats stop.', undefined, 'Boats stop'],
    ['the first part of a long sign', 'In tutto il borgo i riflessi arrivano in ritardo; gli specchi coperti della Torre si incrinano da soli.', '', 'In tutto il borgo i riflessi arrivano in ritardo'],
    ['whole words of a long sign', 'The fishermen of the old harbour leave their boats and walk north without a word', '', 'The fishermen of the old harbour leave their boats and walk…'],
    ['the sign when the title cannot name a file', 'Boats stop', '海', 'Boats stop'],
    ['a plain title when neither can', '船が止まる', '', 'Interlude after session-14'],
  ])('titles the interlude with %s', async (_what, sign, title, expected) => {
    write('output/fronts.md', `# Fronts\n\n## Baron\n- [ ] ${sign}\n`);
    recap(14);
    const [{ id }] = (await checkFronts(fake(() => [{ ...move('Baron'), title } as FrontMove]).model)).suggestions;
    const { item } = acceptSuggestion(id, '1492');
    expect(listItems().find(i => i.n === item)!.title).toBe(expected);
    expect(loadStep(item!).draft).toContain(`\n# ${expected}\n`);
    expect(frontsView().reminders).toMatchObject([{ sign }]);
  });

  it('"not yet" drops a suggestion; unanswered ones wait for the next check', async () => {
    recap(14);
    const { model } = fake(call => (call === 1 ? [move('Baron'), move('Guild')] : [move('Baron', 'in-play')]));
    const { suggestions } = await checkFronts(model);
    dismissSuggestion(suggestions[0].id);
    expect(frontsView().suggestions.map(s => s.front)).toEqual(['Guild']);
    recap(15);
    const next = (await checkFronts(model)).suggestions;
    expect(next.map(s => [s.front, s.kind]).sort()).toEqual([['Baron', 'in-play'], ['Guild', 'off-screen']]);
  });

  it('answers 404 for a front or sign that is not there', () => {
    expect(status(() => setSign('Baron', 'Nothing', true))).toBe(404);
    expect(status(() => setFrontStopped('Nobody', true))).toBe(404);
    expect(status(() => dismissSuggestion('x'))).toBe(404);
    setFrontStopped('Baron', true);
    expect(frontsView().fronts[0]).toMatchObject({ state: 'stopped', stoppedSession: 13 });
  });

  it('does not compare new fronts with sessions played while none was active', async () => {
    await approveStep(11, MD.replace(/\[ \]/g, '[x]'), null, true);
    write('output/fronts.md', MD.replace(/\[ \]/g, '[x]'));
    recap(14);
    await approveStep(11, '# Fronts\n\n## New arc\n- [ ] a\n', null, true);
    expect(frontsView().due).toBe(false);
    recap(15);
    expect(frontsView().due).toBe(true);
  });

  it('the same when the step was first approved empty, or the file is edited by hand', async () => {
    write('output/fronts.md', '# Fronts\n');
    recap(14);
    await approveStep(11, MD, null, true);
    expect(frontsView().due).toBe(false);
    setFrontStopped('Baron', true);
    setFrontStopped('Guild', true);
    recap(15);
    expect(frontsView().due).toBe(false);
    setFrontStopped('Baron', false);
    expect(frontsView().due).toBe(false);
  });

  it('keeps a due check due when the fronts are edited', async () => {
    recap(14);
    await approveStep(11, MD.replace('harbour', 'sea'), null, true);
    expect(frontsView().due).toBe(true);
  });

  it('tells the check of the fronts step that signs are plans', async () => {
    const systems: string[] = [];
    const { model } = fake(() => []);
    model.checkCoherence = async s => {
      systems.push(s);
      return [];
    };
    await approveStep(11, MD, model, false);
    expect(systems[0]).toContain(FRONTS_RULE);
  });

  it('checks a draft with the fronts stopped meanwhile, so their old signs raise nothing', async () => {
    // The draft started before the DM stopped the front in + Session
    saveStep({ ...loadStep(11), draft: MD, draftBase: MD });
    setFrontStopped('Baron', true);
    let checked = '';
    const { model } = fake(() => []);
    model.checkCoherence = async (_system, prompt) => {
      checked = prompt.split('APPROVED FILES')[0];
      return [];
    };
    await approveStep(11, `${MD}\n## New\n- [ ] a\n`, model, false);
    expect(checked).toContain('harbour\n- **Stopped**: session-13');
    expect(fronts()).toContain('harbour\n- **Stopped**: session-13');
  });
});
