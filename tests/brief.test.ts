import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET } from '../src/app/api/studio/brief/route';
import { briefText, buildBrief } from '../src/app/utils/brief';
import { addClue, emptyPlan, setClueMark } from '../src/app/utils/plan-format';
import { openSessionPlan } from '../src/app/utils/studio-items';
import { loadStep, saveStep } from '../src/app/utils/studio-state';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

let root: string;
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const titles = (pages: { title: string }[]) => pages.map(p => p.title).sort();

describe('Where we left off', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    write('raw/sessions/session-13.md', '# The Tower\n\nOld.\n');
    write('raw/sessions/session-14.md', '# The Harbour\n\nIlda vanished.\n');
  });

  it('gives the last recap and the session being planned', () => {
    const brief = buildBrief();
    expect(brief.session).toBe(15);
    expect(brief.lastRecap).toEqual({ session: 14, title: 'The Harbour', text: 'Ilda vanished.' });
    expect(brief.startingPoint).toBeNull();
  });

  it('starts from the starting point before session 1', () => {
    fs.rmSync(path.join(root, 'raw/sessions'), { recursive: true });
    write('raw/worldbuilding/starting-point.md', '# Start\n\nAn inn.\n');
    expect(buildBrief()).toMatchObject({ session: 1, lastRecap: null, startingPoint: '# Start\n\nAn inn.' });
  });

  it('lists the PCs in play with their state and ties', () => {
    for (const status of ['alive', 'missing', 'dead', 'retired']) {
      writePage(root, `characters/pcs/${status}.md`, { type: 'pc', status }, `# ${status}\n\n## Current State\n- Seeks the ${status} crown\n\n## Relationships\n- Berto\n`);
    }
    const { pcs } = buildBrief();
    expect(titles(pcs)).toEqual(['alive', 'missing']);
    expect(pcs.find(p => p.title === 'alive')).toEqual({ title: 'alive', path: 'characters/pcs/alive.md', state: '- Seeks the alive crown', relationships: '- Berto' });
  });

  it('shows a PC page with translated headings, without its secrets', () => {
    writePage(root, 'characters/pcs/nerea.md', { type: 'pc', status: 'alive' }, '# Nerea\n\n## Stato attuale\n- Cerca Ilda\n\n## Secrets (DM only)\n- XSECRET');
    const [nerea] = buildBrief().pcs;
    expect(nerea.state).toContain('Cerca Ilda');
    expect(nerea.state).not.toContain('XSECRET');
    expect(nerea.state).not.toContain('# Nerea');
  });

  it('flags quests that have not moved for 3 sessions', () => {
    const quest = (name: string, status: string, last_updated: string) =>
      writePage(root, `quests/active/${name}.md`, { type: 'quest', status, last_updated }, `# ${name}`);
    quest('old', 'active', 'session-11');
    quest('recent', 'active', 'session-12');
    quest('design', 'pending', 'design');
    quest('done', 'completed', 'session-02');
    expect(buildBrief().quests.map(q => [q.title, q.lastSession, q.stalled]).sort()).toEqual([
      ['design', null, false], ['old', 11, true], ['recent', 12, false],
    ]);
  });

  it('lists secrets not fully revealed', () => {
    for (const status of ['hidden', 'partly-revealed', 'revealed']) writePage(root, `secrets/${status}.md`, { type: 'secret', status }, `# ${status}`);
    writePage(root, 'secrets/none.md', { type: 'secret' }, '# none');
    expect(titles(buildBrief().secrets)).toEqual(['hidden', 'none', 'partly-revealed']);
  });

  it('lists prepared pages that were never played', () => {
    for (const type of ['npc', 'location', 'secret', 'quest', 'pc', 'event', 'city-history']) {
      writePage(root, `x/${type}.md`, { type, canon_status: 'prepared' }, `# ${type}\n\n## Profile\n- About ${type}`);
    }
    writePage(root, 'x/played.md', { type: 'npc', canon_status: 'established' }, '# played');
    const { neverPlayed } = buildBrief();
    expect(titles(neverPlayed)).toEqual(['location', 'npc']);
    expect(neverPlayed.find(p => p.type === 'npc')).toEqual({ title: 'npc', path: 'x/npc.md', type: 'npc', summary: 'About npc' });
  });

  it('lists leftover clues, except those already in the draft', () => {
    write('output/session-14-plan.md', addClue(addClue(emptyPlan(14), 'a'), 'b'));
    expect(buildBrief().leftovers).toEqual([{ session: 14, text: 'a' }, { session: 14, text: 'b' }]);
    expect(buildBrief(addClue(emptyPlan(15), 'a')).leftovers).toEqual([{ session: 14, text: 'b' }]);
  });

  it('warns about sources not ingested yet', () => {
    write('raw/interludes/README.md', 'x');
    write('raw/interludes/2026-10-20-fire.md', '---\ndate_in_world: x\nafter_session: session-13\n---\n\n# Fire');
    write('raw/interludes/2026-10-21-fog.md', '# Fog');
    write('raw/worldbuilding/2026-10-21-Bad Name.md', '# Bad');
    write('wiki/log.md', '# Log\n\n## [x | session-13] ingest — The Tower\n');
    const { warnings } = buildBrief();
    expect(warnings.map(w => w.ingestId)).toEqual(['session-14', 'interlude-2026-10-20-fire', undefined, undefined]);
    expect(warnings[2].text).toContain('2026-10-21-fog.md');
    expect(warnings[2].text).toContain('add date_in_world');
    expect(warnings[3].text).toContain('Bad Name.md');
    fs.rmSync(path.join(root, 'raw/worldbuilding'), { recursive: true });
    write('wiki/log.md', '# Log\n\n## [x | session-13] a\n## [x | session-14] b\n## [x] interlude (raw/interludes/2026-10-20-fire.md)\n## [x] interlude (raw/interludes/2026-10-21-fog.md)\n');
    expect(buildBrief().warnings).toEqual([]);
  });

  it('renders as text for the AI', () => {
    write('output/session-14-plan.md', addClue(emptyPlan(14), 'the seal was fake'));
    writePage(root, 'quests/active/old.md', { type: 'quest', status: 'active', last_updated: 'session-2' }, '# Find Ilda');
    const text = briefText(buildBrief());
    // Nothing after the clue: the AI would copy it into the plan
    expect(text).toContain('- the seal was fake\n');
    expect(text).toMatch(/Find Ilda.*stalled/);
  });

  it('does not offer the AI a clue that a later plan already words differently', () => {
    write('output/session-13-plan.md', addClue(emptyPlan(13), 'Captain Orsik secretly sold the harbour keys'));
    write('output/session-14-plan.md', setClueMark(addClue(emptyPlan(14), 'Orsik secretly sold the harbour keys'), 'Orsik secretly sold the harbour keys', 'revealed')!);
    expect(buildBrief().leftovers).toHaveLength(1);
    expect(briefText(buildBrief())).not.toContain('Captain Orsik');
  });

  it('is served with the open draft taken into account', async () => {
    write('output/session-14-plan.md', addClue(emptyPlan(14), 'a'));
    expect((await (await GET()).json()).leftovers).toHaveLength(1);
    const { n } = openSessionPlan();
    saveStep({ ...loadStep(n), draft: addClue(emptyPlan(15), 'a') });
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).leftovers).toEqual([]);
  });

  it('keeps the ties of a translated PC page however long its history grows', () => {
    writePage(root, 'characters/pcs/nerea.md', { type: 'pc' }, `# Nerea\n\n## Stato attuale\n- Cerca Ilda\n\n## Cronologia\n${'- Evento\n'.repeat(500)}\n## Legami\n- Berto\n\n## Secrets (DM only)\n- X`);
    expect(buildBrief().pcs).toEqual([{ title: 'Nerea', path: 'characters/pcs/nerea.md', state: '- Cerca Ilda', relationships: '- Berto' }]);
  });
});
