import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { POST as openRoute } from '../src/app/api/campaigns/active/route';
import { GET as search } from '../src/app/api/search/route';
import { GET as entity } from '../src/app/api/entity/route';
import { GET as atlas } from '../src/app/api/atlas/route';
import { GET as image } from '../src/app/api/atlas/image/route';
import { GET as plan } from '../src/app/api/plan/route';
import { GET as session, POST as saveSession } from '../src/app/api/session/route';
import { GET as vault } from '../src/app/api/vault/route';
import { createCampaign, createWorld, getCampaignsInfo, listCampaigns, listWorlds, openVault } from '../src/app/utils/campaigns';
import { startMessage } from '../src/app/utils/ingest-prompts';
import { newIngest } from '../src/app/utils/ingest-state';
import { runTool } from '../src/app/utils/ingest-tools';
import { POST as fix } from '../src/app/api/studio/steps/[n]/fix/route';
import { loadStep, saveStep } from '../src/app/utils/studio-state';
import { buildContext, buildSystem } from '../src/app/utils/studio-ai';
import { canPrepare, createItem, openSessionPlan } from '../src/app/utils/studio-items';
import { getStep, readStepContent, stepNumber, studioSteps, writeStepContent } from '../src/app/utils/studio-steps';
import { getCampaignRoot, getVaultStatus, isWorldOpen, readActive } from '../src/app/utils/vault';
import { isolateEnv, makeCampaign, makeTempDir, makeTemplateArchive, writeActive } from './helpers';

isolateEnv();
let dir: string;
const fixture = () => makeTemplateArchive();
const inWorld = (...rel: string[]) => path.join(dir, 'valdombra', ...rel);
const write = (rel: string, text: string) => {
  const abs = inWorld('world', rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
};

beforeEach(async () => {
  dir = makeTempDir();
  process.env.CAMPAIGNS_DIR = dir;
  await createWorld('Valdombra', fixture);
});

describe('world folders', () => {
  it('creates a world with its own vault and opens it', () => {
    expect(fs.readdirSync(inWorld()).sort()).toEqual(['campaigns', 'dm-second-brain-world.json', 'world']);
    expect(fs.readFileSync(inWorld('world', 'wiki', 'index.md'), 'utf-8')).toMatch(/^# Valdombra — Index\n/);
    expect(getCampaignRoot()).toBe(inWorld('world'));
    expect(isWorldOpen()).toBe(true);
    expect(listCampaigns()).toEqual([]);
    expect(getCampaignsInfo()).toMatchObject({ active: { world: 'valdombra', campaign: null }, activeTitle: 'Valdombra', worldTitle: 'Valdombra' });
  });

  it('lists and opens the campaigns of a world, apart from the others', () => {
    makeCampaign(inWorld('campaigns'), 'le-brume', { index: '# Le Brume — Index\n' });
    makeCampaign(dir, 'le-brume', { index: '# Un altro — Index\n' });
    expect(listWorlds()[0].campaigns.map(c => c.title)).toEqual(['Le Brume']);
    openVault({ world: 'valdombra', campaign: 'le-brume' });
    expect(getCampaignRoot()).toBe(inWorld('campaigns', 'le-brume'));
    expect(isWorldOpen()).toBe(false);
    expect(getCampaignsInfo()).toMatchObject({ activeTitle: 'Le Brume', worldTitle: 'Valdombra' });
    openVault({ world: null, campaign: 'le-brume' });
    expect(getCampaignRoot()).toBe(path.join(dir, 'le-brume'));
    expect(fs.readFileSync(path.join(dir, '.active-campaign.json'), 'utf-8')).toBe('{"id":"le-brume"}\n');
  });

  it('never leaves the folder: only ids are opened', async () => {
    for (const body of [{ world: '../x' }, { world: 'valdombra', campaign: '../../x' }]) {
      expect((await openRoute(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }))).status).toBe(400);
    }
    for (const body of [{ world: 'valdombra', campaign: 3 }, { world: 3 }, [], null]) {
      expect((await openRoute(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }))).status).toBe(400);
    }
    expect(() => openVault({ world: 'nowhere', campaign: null })).toThrow('no world');
    expect(() => openVault({ world: 'valdombra', campaign: 'nobody' })).toThrow('no campaign');
    writeActive(dir, '{"world":"valdombra","campaign":"../../x"}');
    expect(readActive()).toBeNull();
    expect(getVaultStatus()).toMatchObject({ ok: false, problem: 'no-active-campaign' });
  });

  it('refuses a world made by a newer app, even when it was open', () => {
    fs.writeFileSync(inWorld('dm-second-brain-world.json'), '{"worldFormat":2}');
    expect(listWorlds()[0]).toMatchObject({ supported: false, problem: 'unsupported-format' });
    expect(() => openVault({ world: 'valdombra', campaign: null })).toThrow('newer version');
    expect(getVaultStatus()).toMatchObject({ ok: false, problem: 'unsupported-format' });
    expect(getCampaignsInfo()).toMatchObject({ active: null, activeTitle: null });
  });

  it('a failed or repeated creation leaves nothing behind', async () => {
    await expect(createWorld('Nuovo', async () => Buffer.from('no'))).rejects.toThrow('valid archive');
    await expect(createWorld('Valdombra', fixture)).rejects.toThrow('already');
    await expect(createCampaign('Valdombra', fixture)).rejects.toThrow('already');
    await expect(createWorld('  ', fixture)).rejects.toThrow('name');
    expect(fs.readdirSync(dir).sort()).toEqual(['.active-campaign.json', 'valdombra']);
    expect(await createWorld('龍', fixture)).toEqual({ id: 'world' });
  });

  it('VAULT_PATH on the vault of a world is still a world', () => {
    process.env.VAULT_PATH = inWorld('world');
    expect(isWorldOpen()).toBe(true);
    const link = path.join(makeTempDir(), 'altro');
    fs.symlinkSync(inWorld('world'), link);
    process.env.VAULT_PATH = link;
    expect(isWorldOpen()).toBe(true);
    process.env.VAULT_PATH = makeCampaign(makeTempDir(), 'world');
    expect(isWorldOpen()).toBe(false);
  });
});

describe('a world has no players', () => {
  it('answers players with nothing, and the DM as usual', async () => {
    write('wiki/locations/mulino.md', '---\ntype: location\npg_known: true\n---\n\n# Mulino\n');
    const get = (mode: string) => [
      () => search(new Request(`http://x/api/search?mode=${mode}`)),
      () => entity(new Request(`http://x/api/entity?path=locations/mulino.md&mode=${mode}`)),
      () => atlas(new Request(`http://x/api/atlas?mode=${mode}`)),
    ];
    for (const mode of ['player', 'anything', '']) {
      for (const call of get(mode)) expect((await call()).status).toBe(404);
      expect((await image(new Request(`http://x/api/atlas/image?id=m1&mode=${mode}`))).status).toBe(404);
    }
    for (const call of get('dm')) expect((await call()).status).toBe(200);
    expect(await (await vault()).json()).toMatchObject({ ok: true, world: true });
  });

  it('has no sessions and no plans', async () => {
    expect((await plan(new Request('http://x/api/plan?mode=dm'))).status).toBe(404);
    expect((await session()).status).toBe(409);
    expect((await saveSession(new Request('http://x', { method: 'POST', body: '{"content":"x"}' }))).status).toBe(409);
    expect(fs.existsSync(inWorld('world', 'raw', 'sessions', 'session-01.md'))).toBe(false);
    expect(() => openSessionPlan()).toThrow('no sessions');
  });
});

describe('the Studio of a world', () => {
  const ingested = () => write('wiki/log.md', '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');

  it('has the steps of the world only, and refuses the others', () => {
    expect(studioSteps().map(s => s.n)).toEqual([1, 2, 3, 4, 12, 6, 7, 9]);
    expect([1, 12, 9].map(stepNumber)).toEqual([1, 5, 8]);
    for (const n of [5, 8, 10, 11]) expect(() => getStep(n)).toThrow(`no step ${n}`);
  });

  it('tells the AI it is a world', () => {
    const system = (n: number) => buildSystem(n).map(b => b.text).join('\n');
    expect(system(1)).toContain('You are working on a WORLD');
    expect(system(1)).toContain('Current step: 1 of 8');
    expect(system(1)).not.toContain('level do the characters');
    expect(system(7)).not.toContain('party meet');
    makeCampaign(dir, 'solo');
    openVault({ world: null, campaign: 'solo' });
    expect(system(1)).not.toContain('WORLD, not');
  });

  it('writes places and dungeons, then closes the step once they are in the wiki', () => {
    expect(writeStepContent(7, '## Places\nThe mill.\n\n## Dungeons\nThe crypt.\n')).toEqual(['raw/worldbuilding/places.md', 'raw/worldbuilding/dungeons.md']);
    expect(readStepContent(7)).toContain('## Dungeons\nThe crypt.');
    expect(canPrepare()).toBe(false);
    expect(() => createItem('prepare', 'Il nord', {})).toThrow('Ingest the design');
    ingested();
    expect(() => writeStepContent(7, '## Places\nx\n')).toThrow('+ Prepare');
    expect(createItem('prepare', 'Il nord', {}).n).toBe(101);
    expect(() => createItem('interlude', 'x', { dateInWorld: '812', afterSession: 'session-01' })).toThrow('no interludes');
  });

  it('sends + Prepare the wiki of the world, and a contradiction only to a step it has', async () => {
    write('wiki/locations/mulino.md', '---\ntype: location\npg_known: false\n---\n\n# Mulino\nGira senza acqua.\n');
    ingested();
    const { n } = createItem('prepare', 'Il nord', {});
    expect(buildContext(n, 'mulino')).toContain('Gira senza acqua.');
    const target = async (file: string) => {
      const state = loadStep(3);
      saveStep({ ...state, inconsistencies: [{ id: 'i', file, quote: 'q', problem: 'p', proposedFix: 'f', severity: 'error', status: 'open' }] });
      const res = await fix(new Request('http://x', { method: 'POST', body: '{"inconsistencyId":"i"}' }), { params: Promise.resolve({ n: '3' }) });
      return [res.status, (await res.json()).targetStep, loadStep(3).inconsistencies[0].status];
    };
    expect(await target('raw/world-bible.md')).toEqual([200, 1, 'fixed']);
    expect(await target('raw/worldbuilding/calendar.md')).toEqual([200, 12, 'fixed']);
    expect(await target(createItem('prepare', 'Il sud', {}).file)).toEqual([200, n + 1, 'fixed']);
    for (const none of ['raw/house-rules.md', 'raw/worldbuilding/places.md', 'raw/worldbuilding/starting-point.md', 'output/fronts.md']) {
      expect(await target(none)).toEqual([200, null, 'open']);
    }
  });

  it('writes the calendar, and its months in the wiki only after the ingest', () => {
    const draft = '## Year\n- **Era**: x\n\n## Months\n1. Brumaio: 30 days\n';
    write('wiki/world/calendar.md', '---\ntype: world\n---\n# C\n\n## Months (Calendar of Harptos)\n1. Hammer\n');
    expect(writeStepContent(12, draft)).toEqual(['raw/worldbuilding/calendar.md']);
    expect(readStepContent(12).trim()).toBe(draft.trim());
    ingested();
    expect(writeStepContent(12, draft)).toEqual(['raw/worldbuilding/calendar.md', 'wiki/world/calendar.md']);
    expect(fs.readFileSync(inWorld('world', 'wiki', 'world', 'calendar.md'), 'utf-8')).toBe('---\ntype: world\n---\n# C\n\n## Months\n1. Brumaio: 30 days\n');
    expect(writeStepContent(12, draft)).toEqual(['raw/worldbuilding/calendar.md']);
  });
});

describe('the ingest of a world', () => {
  const page = (type: string, known: string) => `---\ntype: ${type}\ncanon_status: prepared\nfirst_seen: design\npg_known: ${known}\n---\n\n# X\n`;

  it('keeps every page from the players, and people at the table out', () => {
    write('raw/worldbuilding/places.md', '# Places\n');
    const s = { ...newIngest('design-initial'), phase: 'working' as const };
    const stage = (type: string, known: string) => runTool(s, 'write_page', { path: 'lore/x.md', content: page(type, known) });
    expect(stage('lore', 'true').content).toContain('pg_known: false');
    expect(stage('quest', 'false').content).toContain('not a campaign');
    expect(stage('pc', 'false').content).toContain('not a campaign');
    expect(stage('lore', 'false').content).toBe('Staged lore/x.md.');
    write('raw/worldbuilding/calendar.md', '# Calendar\n\n## Months\n1. Brumaio: 30 days\n- Lanterne: festival\n');
    const calendar = (months: string) => runTool(s, 'write_page', { path: 'world/calendar.md', content: `${page('world', 'false')}\n${months}\n## Feste\nx\n` });
    expect(calendar('## Mesi\n1. Brumaio\n').content).toContain('## Months\n1. Brumaio: 30 days\n- Lanterne: festival');
    expect(calendar('## Months\n1. Brumaio: 30 days\n- Lanterne: festival\n').content).toBe('Staged world/calendar.md.');
    const source = { id: 'design-initial', kind: 'design-initial' as const, title: '', files: ['raw/worldbuilding/places.md'], status: 'not-ingested' as const };
    expect(startMessage(source, null, true)).toContain('This wiki is a WORLD');
    expect(startMessage(source, null, true)).not.toContain('starting area');
    expect(startMessage(source)).toContain('starting area');
  });
});
