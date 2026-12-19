import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createRoute } from '../src/app/api/campaigns/route';
import { GET as atlasRoute } from '../src/app/api/atlas/route';
import { GET as searchRoute } from '../src/app/api/search/route';
import { GET as overview } from '../src/app/api/studio/route';
import { POST as worldRoute } from '../src/app/api/world/route';
import { GET as worldImageRoute } from '../src/app/api/world/image/route';
import { atlasView, cityKey, createMap, lockMap, playersCity, playersDungeon, readCity, readImage, readPlay, saveCity, saveDungeon, setImage, setPin, setPlayOf, unlockMap, updateMap } from '../src/app/utils/atlas';
import { createCampaign, createWorld, listWorlds, openVault } from '../src/app/utils/campaigns';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { DungeonPlan, DungeonRoom } from '../src/app/utils/dungeon/plan';
import { startMessage } from '../src/app/utils/ingest-prompts';
import { discardIngest, newIngest } from '../src/app/utils/ingest-state';
import { runTool } from '../src/app/utils/ingest-tools';
import { isSourceIngested } from '../src/app/utils/ingest-sources';
import { buildContext, buildSystem } from '../src/app/utils/studio-ai';
import { getStep, studioSteps, writeStepContent } from '../src/app/utils/studio-steps';
import { followBible, followWorld, settleMap, settlePage, WorldChange, worldChanges, WorldLink } from '../src/app/utils/world-link';
import { getField, listDeviations } from '../src/app/utils/worldbible';
import { isolateEnv, makeTempDir, makeTemplateArchive } from './helpers';

isolateEnv();
let dir: string;
let link: WorldLink;
const fixture = () => makeTemplateArchive();
const inWorld = (...rel: string[]) => path.join(dir, 'valdombra', 'world', ...rel);
const here = (...rel: string[]) => path.join(dir, 'valdombra', 'campaigns', 'le-brume', ...rel);
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const read = (file: string) => fs.readFileSync(file, 'utf-8');
const page = (title: string, body: string, fields = 'pg_known: false\ncanon_status: prepared\nfirst_seen: design\nlast_updated: design') => `---\ntype: npc\n${fields}\n---\n\n# ${title}\n\n${body}\n`;
const PNG = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
const inVault = <T,>(campaign: string | null, what: () => T): T => {
  openVault({ world: 'valdombra', campaign });
  try {
    return what();
  } finally {
    openVault({ world: 'valdombra', campaign: 'le-brume' });
  }
};
const change = (id: string): WorldChange => worldChanges(link).changes.find(c => c.id === id)!;
const hashTree = (root: string) =>
  fs.readdirSync(root, { recursive: true }).map(String).sort().filter(f => fs.statSync(path.join(root, f)).isFile())
    .map(f => f + crypto.createHash('sha1').update(fs.readFileSync(path.join(root, f))).digest('hex')).join();

const NERINA = 'characters/npcs/nerina.md';
const ORVO = 'characters/npcs/orvo.md';

beforeEach(async () => {
  dir = makeTempDir();
  process.env.CAMPAIGNS_DIR = dir;
  await createWorld('Valdombra', fixture);
  put(inWorld('raw/world-bible.md'), '# World Bible\n\n## Campaign\n- **Name**: Valdombra\n- **Output language**: Italiano\n- **Rules edition**: SRD 5.2.1\n\n## Setting\n- **World**: Homebrew\n\n## Tone and Atmosphere\n- Nebbia.\n');
  put(inWorld('raw/worldbuilding/calendar.md'), '# Calendar\n\n## Months\n1. Brumaio: 30 days\n');
  put(inWorld('raw/srd/elf.md'), '# Elf');
  put(inWorld('wiki/index.md'), '# Valdombra — Index\n\n## NPCs\n\n- [[nerina|Nerina]] — ostessa\n- [[orvo|Orvo]] — mugnaio\n\n## Lore\n\n_(none yet)_\n');
  put(inWorld('wiki', NERINA), page('Nerina', 'Ostessa.\n\n## Secrets (DM only)\n- Vende notizie.'));
  // Open by mistake in the world: it still arrives hidden
  put(inWorld('wiki', ORVO), page('Orvo', 'Mugnaio.', 'pg_known: true'));
});

const ready = () => put(inWorld('wiki/log.md'), '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');
const make = async (name = 'Le brume') => {
  ready();
  const { id } = await createCampaign(name, fixture, { world: 'valdombra' });
  link = { world: inWorld(), campaign: path.join(dir, 'valdombra', 'campaigns', id), title: 'Valdombra' };
};

describe('a new campaign in a world', () => {
  it('waits for the design of its world, and needs one', async () => {
    const post = async (body: object) => (await createRoute(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }))).status;
    expect(listWorlds()[0].ready).toBe(false);
    expect(await post({ name: 'X' })).toBe(400);
    expect(await post({ name: 'X', world: 'valdombra' })).toBe(409);
    expect(await post({ name: 'X', world: '../x' })).toBe(404);
    expect(fs.readdirSync(path.join(dir, 'valdombra', 'campaigns'))).toEqual([]);
  });

  it('gets the world, and its players know none of it', async () => {
    ready();
    const before = hashTree(inWorld());
    await make();
    expect(hashTree(inWorld())).toBe(before);
    expect(read(here('wiki', NERINA))).toContain('Vende notizie.');
    expect(read(here('wiki', ORVO))).toContain('pg_known: false');
    expect(read(here('wiki/index.md'))).toMatch(/^# Le brume — Index\n[\s\S]*\[\[orvo\|/);
    expect(read(here('raw/setting/world/worldbuilding/calendar.md'))).toContain('Brumaio');
    expect(read(here('raw/srd/elf.md'))).toBe('# Elf');
    expect(isSourceIngested('design-initial')).toBe(false);
    const bible = read(here('raw/world-bible.md'));
    expect([getField(bible, 'Campaign', 'Name'), getField(bible, 'Campaign', 'Output language'), getField(bible, 'Campaign', 'Rules edition')]).toEqual(['Le brume', 'Italiano', 'SRD 5.2.1']);
    expect(bible).toContain('- Nebbia.');
    expect((await (await searchRoute(new Request('http://x/api/search?mode=player'))).json()).entities).toEqual([]);
    expect(worldChanges(link)).toEqual({ changes: [], problems: [], held: 0 });
    expect(followWorld(link)).toEqual({ pages: [], maps: [] });
  });

  it('has its own steps, with the world to build on', async () => {
    await make();
    expect(studioSteps().map(s => s.n)).toEqual([1, 5, 8, 10, 11, 9]);
    expect(getStep(1).headings).toEqual(['Campaign']);
    expect(await (await overview()).json()).toMatchObject({ inWorld: true, world: false, canAddWhen: true, dateNames: ['Brumaio'] });
    expect(JSON.stringify(buildSystem(8))).toContain("This Studio can't change the world");
    expect(buildContext(8, 'Nerina')).toContain('Vende notizie.');
    writeStepContent(1, '## Campaign\n- **Name**: Le brume\n- **Output language**: English\n- **Starting level**: 3\n');
    expect(getField(read(here('raw/world-bible.md')), 'Campaign', 'Output language')).toBe('Italiano');
    await make('Dopo');
    expect(studioSteps().map(s => s.n)).toEqual([1, 13, 5, 8, 10, 11, 9]);
  });

  it('keeps the months of the world in its own calendar', async () => {
    await make();
    const ingest = { ...newIngest('design-initial'), phase: 'working' as const };
    const write = (months: string) => runTool(ingest, 'write_page', { path: 'world/calendar.md', content: page('Calendar', months) });
    expect(JSON.stringify(write('## Months\n1. Hammer: 30 days'))).toContain('must hold this section');
  });

  it('tells its first ingest what came from the world', () => {
    const source = { id: 'design-initial', kind: 'design-initial' as const, title: '', files: ['raw/worldbuilding/starting-point.md'], status: 'not-ingested' as const };
    expect(startMessage(source, null, false, { when: false })).not.toContain('when.md');
    expect(startMessage(source, null, false, { when: true })).toContain('unless raw/worldbuilding/when.md says so');
    expect(startMessage(source)).not.toContain('set in a world that exists');
    expect(startMessage({ ...source, id: 'design-2026-01-01-x', kind: 'design' }, null, false, { when: true })).not.toContain('when.md');
  });
});

describe('when the world changes', () => {
  const inPlay = (file: string, text: string) => put(here('wiki', file), text);
  const changeNerina = (body = 'Ostessa a Piedisale.') => put(inWorld('wiki', NERINA), page('Nerina', body));

  it('a page never changed here and unknown to the players follows', async () => {
    await make();
    inPlay(NERINA, read(here('wiki', NERINA)).replace('last_updated: design', 'last_updated: session-02'));
    changeNerina();
    put(inWorld('wiki/characters/npcs/nuova.md'), page('Nuova', 'Arriva.', 'pg_known: true'));
    put(inWorld('wiki/index.md'), read(inWorld('wiki/index.md')).replace('_(none yet)_', '- [[nuova|Nuova]] — arriva'));
    expect(followWorld(link).pages.sort()).toEqual([NERINA, 'characters/npcs/nuova.md']);
    expect(read(here('wiki', NERINA))).toMatch(/last_updated: session-02[\s\S]*Piedisale/);
    expect(read(here('wiki/characters/npcs/nuova.md'))).toContain('pg_known: false');
    expect(read(here('wiki/index.md'))).toContain('## Lore\n\n- [[nuova|Nuova]] — arriva\n');
    expect(read(here('wiki/log.md'))).toContain('from the world "Valdombra"');
    expect(followWorld(link).pages).toEqual([]);
  });

  it('a page the players know waits for the DM, and stays known', async () => {
    await make();
    inPlay(NERINA, read(here('wiki', NERINA)).replace('pg_known: false', 'pg_known: true'));
    changeNerina();
    expect(followWorld(link).pages).toEqual([]);
    expect(change(NERINA)).toMatchObject({ why: 'known', known: true });
    settlePage(link, NERINA, change(NERINA).stamp, 'world');
    expect(read(here('wiki', NERINA))).toBe(page('Nerina', 'Ostessa a Piedisale.').replace('pg_known: false', 'pg_known: true'));
    expect(worldChanges(link).changes).toEqual([]);
  });

  it('a page changed here is never replaced by itself; keeping it holds until the next change', async () => {
    await make();
    inPlay(NERINA, page('Nerina', 'Morta in gioco.'));
    expect(worldChanges(link).changes).toEqual([]);
    changeNerina();
    followWorld(link);
    const first = change(NERINA);
    expect(first).toMatchObject({ why: 'changed' });
    settlePage(link, NERINA, first.stamp, 'mine');
    expect(read(here('wiki', NERINA))).toContain('Morta in gioco.');
    expect(worldChanges(link).changes).toEqual([]);
    changeNerina('Ostessa, di nuovo a Portoscuro.');
    followWorld(link);
    expect(() => settlePage(link, NERINA, first.stamp, 'world')).toThrow(/meanwhile/);
    expect(change(NERINA)).toMatchObject({ base: expect.stringContaining('Piedisale') });
    for (const bad of ['', '# No frontmatter', page('Nerina', 'x', 'pg_known: "false"')]) expect(() => settlePage(link, NERINA, change(NERINA).stamp, { text: bad })).toThrow();
    settlePage(link, NERINA, change(NERINA).stamp, { text: page('Nerina', 'A mano.') });
    expect(read(here('wiki', NERINA))).toContain('A mano.');
    expect(worldChanges(link).changes).toEqual([]);
  });

  it('a page removed here comes back only if asked; one gone from the world stays', async () => {
    await make();
    fs.rmSync(here('wiki', NERINA));
    fs.rmSync(inWorld('wiki', ORVO));
    expect(followWorld(link).pages).toEqual([]);
    expect(fs.existsSync(here('wiki', ORVO))).toBe(true);
    changeNerina();
    followWorld(link);
    expect(fs.existsSync(here('wiki', NERINA))).toBe(false);
    settlePage(link, NERINA, change(NERINA).stamp, 'world');
    expect(read(here('wiki', NERINA))).toContain('pg_known: false');
  });

  it('a page that can’t be read here is not replaced, nor opened to the players', async () => {
    await make();
    inPlay(NERINA, '---\ntype: [npc\npg_known: true\n---\n# Nerina\n');
    changeNerina();
    followWorld(link);
    expect(change(NERINA)).toMatchObject({ why: 'changed', known: false });
    settlePage(link, NERINA, change(NERINA).stamp, 'world');
    expect(read(here('wiki', NERINA))).toContain('pg_known: false');
  });

  it('a page whose top could open it to the players never arrives', async () => {
    const odd = {
      quoted: '---\ntype: npc\n"pg_known": false\n---\n\n# X\n',
      dashes: '---\ntype: npc\n----\n\n# X\n\nTesto.\n\n---\n\nAltro.\n',
      broken: '---\ntype: [npc\n---\n\n# X\n',
    };
    for (const [name, text] of Object.entries(odd)) put(inWorld(`wiki/lore/${name}.md`), text);
    put(inWorld('wiki/lore/lines.md'), '---\ntype: npc\npg_known:\n  # hidden\n  false\n---\n\n# Lines\n');
    put(inWorld('wiki/lore/bare.md'), '\uFEFF# Bare\n\nTesto.\n');
    put(inWorld('wiki/lore/spaced.md'), '--- \n\ntype: npc\n\npg_known: true\n---\n\n# Spaced\n');
    await make();
    for (const name of Object.keys(odd)) expect(fs.existsSync(here(`wiki/lore/${name}.md`))).toBe(false);
    expect(worldChanges(link).problems).toHaveLength(3);
    expect((await (await searchRoute(new Request('http://x/api/search?mode=player'))).json()).entities).toEqual([]);
    // Never changed here, so they follow
    for (const name of ['lines', 'bare', 'spaced']) put(inWorld(`wiki/lore/${name}.md`), `${read(inWorld(`wiki/lore/${name}.md`))}\nDi più.\n`);
    expect(followWorld(link).pages.sort()).toEqual(['lore/bare.md', 'lore/lines.md', 'lore/spaced.md']);
    expect(followWorld(link).pages).toEqual([]);
    expect((await (await searchRoute(new Request('http://x/api/search?mode=player'))).json()).entities).toEqual([]);
  });

  it('half a world empties nothing', async () => {
    await make();
    const before = hashTree(here());
    const bible = read(inWorld('raw/world-bible.md'));
    fs.rmSync(inWorld('raw/world-bible.md'));
    expect(() => followWorld(link)).toThrow(/stays as it is/);
    put(inWorld('raw/world-bible.md'), bible);
    fs.renameSync(inWorld(), `${inWorld()}-old`);
    expect(() => followWorld(link)).toThrow(/stays as it is/);
    expect(hashTree(here())).toBe(before);
  });

  it('a page moved is the same page, wherever it was moved', async () => {
    await make();
    const moved = 'characters/allies/nerina.md';
    inPlay(NERINA, read(here('wiki', NERINA)).replace('pg_known: false', 'pg_known: true'));
    fs.mkdirSync(inWorld('wiki/characters/allies'));
    fs.renameSync(inWorld('wiki', NERINA), inWorld('wiki', moved));
    fs.mkdirSync(here('wiki/lore'), { recursive: true });
    fs.renameSync(here('wiki', ORVO), here('wiki/lore/orvo.md'));
    expect(followWorld(link)).toEqual({ pages: [], maps: [] });
    expect(worldChanges(link).changes).toEqual([]);
    put(inWorld('wiki', moved), page('Nerina', 'Cambiata.'));
    put(inWorld('wiki', ORVO), page('Orvo', 'Cambiato.'));
    expect(followWorld(link).pages).toEqual(['lore/orvo.md']);
    settlePage(link, moved, change(moved).stamp, 'world');
    expect(read(here('wiki', NERINA))).toMatch(/pg_known: true[\s\S]*Cambiata/);
    expect([here('wiki', moved), here('wiki', ORVO)].some(f => fs.existsSync(f))).toBe(false);
    expect(worldChanges(link).changes).toEqual([]);
  });

  it('the index keeps lines that only mention a page, and the notes around them', async () => {
    await make();
    put(here('wiki/index.md'), '# Le brume\n\n## Quests\n\n- [[scomparsa|La scomparsa]] — cercare [[nerina|Nerina]] e [[nuova|Nuova]]\n\n## NPCs\n\n_(quelli di Portoscuro)_\n\n- [[nerina|Nerina]] — vecchia\n');
    inPlay(NERINA, page('Nerina', 'Mia.'));
    changeNerina();
    put(inWorld('wiki/characters/npcs/nuova.md'), page('Nuova', 'Arriva.'));
    put(inWorld('wiki/index.md'), '# V\n\n## NPCs\n\n- [[nerina|Nerina]] — nuova riga\n- [[nuova|Nuova]] — arriva\n');
    followWorld(link);
    settlePage(link, NERINA, change(NERINA).stamp, 'world');
    expect(read(here('wiki/index.md'))).toBe('# Le brume\n\n## Quests\n\n- [[scomparsa|La scomparsa]] — cercare [[nerina|Nerina]] e [[nuova|Nuova]]\n\n## NPCs\n\n_(quelli di Portoscuro)_\n\n- [[nerina|Nerina]] — nuova riga\n- [[nuova|Nuova]] — arriva\n');
  });

  it('an atlas that can’t be read doesn’t stop the pages', async () => {
    await make();
    put(inWorld('output/maps/atlas.json'), '{');
    put(inWorld('wiki/characters/npcs/nuova.md'), page('Nuova', 'Arriva.'));
    expect(followWorld(link).pages).toEqual(['characters/npcs/nuova.md']);
    expect(read(here('wiki/log.md'))).toContain('nuova.md');
    expect(worldChanges(link).problems[0]).toContain("can't be read");
  });

  it('SRD files come and go with the world’s, the campaign’s own stay', async () => {
    await make();
    put(here('raw/srd/mine.md'), 'mia');
    fs.rmSync(inWorld('raw/srd/elf.md'));
    put(inWorld('raw/srd/orc.md'), '# Orc');
    followWorld(link);
    expect(['mine.md', 'orc.md', 'elf.md'].map(f => fs.existsSync(here('raw/srd', f)))).toEqual([true, true, false]);
  });

  it('a template page the world never changed arrives hidden too', async () => {
    const text = page('Calendar', 'Mesi.', 'pg_known: true');
    ready();
    put(inWorld('wiki/world/calendar.md'), text);
    const tmp = path.join(makeTempDir(), 'new');
    put(path.join(tmp, 'wiki/world/calendar.md'), text);
    followWorld({ world: inWorld(), campaign: tmp, title: 'Valdombra' }, true);
    expect(read(path.join(tmp, 'wiki/world/calendar.md'))).toContain('pg_known: false');
  });

  it('the world bible keeps a deviation of more than one line', () => {
    const bible = '## Setting\n- **Deviations from the published canon**:\n  - prima\n    e seguito\n  - seconda\n';
    expect(listDeviations(followBible(bible, '## Setting\n- **World**: Homebrew\n', []))).toEqual(['prima\n    e seguito', 'seconda']);
  });

  it('the world bible follows, with the campaign’s own deviations after the world’s', () => {
    const bible = (tone: string, deviations: string[]) => `# World Bible\n\n## Campaign\n- **Name**: X\n- **Output language**: Italiano\n\n## Setting\n- **World**: Homebrew\n- **Deviations from the published canon**:\n${deviations.map(d => `  - ${d}\n`).join('')}\n## Campaign Hook\nFermate la nebbia.\n\n## Tone and Atmosphere\n- ${tone}\n`;
    const next = followBible(bible('Vecchio', ['A', 'mia']), bible('Nuovo', ['B']).replace(/## Campaign Hook\n.*\n\n/, ''), ['A']);
    expect(listDeviations(next)).toEqual(['B', 'mia']);
    expect(next).toContain('- Nuovo');
    expect(next).toContain('Fermate la nebbia.');
    expect(followBible(next, bible('Nuovo', ['B']).replace(/## Campaign Hook\n.*\n\n/, ''), ['B'])).toBe(next);
  });

  it('answers the DM only, and takes nothing while an ingest is open', async () => {
    await make();
    const post = async (body: object) => {
      const res = await worldRoute(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }));
      return { status: res.status, body: await res.json() };
    };
    changeNerina();
    for (const body of [{}, { mode: 'player' }]) expect(await post(body)).toEqual({ status: 404, body: { error: 'Not found' } });
    put(here('raw/sessions/session-01.md'), '# 1');
    const ingest = newIngest('session-01');
    expect((await post({ mode: 'dm' })).body).toMatchObject({ waiting: true, followed: { pages: [] } });
    expect((await post({ mode: 'dm', kind: 'page', id: NERINA, stamp: 'x', choice: 'mine' })).status).toBe(409);
    expect(read(here('wiki', NERINA))).not.toContain('Piedisale');
    discardIngest(ingest);
    expect((await post({ mode: 'dm' })).body).toMatchObject({ world: 'Valdombra', waiting: false, followed: { pages: [NERINA] }, changes: [] });
    expect((await post({ mode: 'dm', kind: 'page', id: '../../x', stamp: 'x', choice: 'world' })).status).toBe(409);
    openVault({ world: 'valdombra', campaign: null });
    expect((await post({ mode: 'dm' })).body.world).toBeNull();
  });
});

describe('maps from the world', () => {
  const base = defaultCity(7);
  const city: CityPlan = { ...base, districts: base.districts.map(d => ({ ...d, name: 'Il Molo', known: true })), places: [] };
  const room = (id: string, x: number): DungeonRoom => ({ id, kind: 'chamber', name: 'Sala', x, y: 50, size: 'medium', secret: false, entrance: id === 'r1', page: null, guess: false, reason: '' });
  const crypt = (rooms: DungeonRoom[]): DungeonPlan => ({
    version: 1, seed: 9, style: 'built', theme: 'crypt', size: 'small',
    levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms }] }],
    ways: rooms.slice(1).map((r, i) => ({ id: `w${i}`, from: 'r1', to: r.id, kind: 'corridor' as const, secret: false })),
  });

  it('arrive hidden, with no name known, and one locked has one version', async () => {
    const [open, locked] = inVault0(() => {
      const a = createMap('Valle', null, PNG(1));
      updateMap(a, { shown: true });
      const b = createMap('Molo', 'nerina', PNG(2));
      lockMap(b, { date: '', what: 'segreto di un altro gruppo' });
      return [a, b];
    });
    await make();
    const maps = atlasView('dm').maps;
    expect(maps.map(m => [m.id, m.shown, m.hasPlayersImage, m.locked ?? false, m.history?.map(v => v.what)])).toEqual([
      [open, false, false, false, undefined],
      [locked, false, false, true, ['From the world Valdombra']],
    ]);
    expect((await (await atlasRoute(new Request('http://x/api/atlas?mode=player'))).json()).maps).toEqual([]);
    expect(readImage(open, 'player', 'dm')).toBeNull();
    expect(worldChanges(link).changes).toEqual([]);
  });

  it('follow the world until the campaign touches them; taking one adds a version', async () => {
    const id = inVault0(() => createMap('Valle', null, PNG(1)));
    await make();
    inVault(null, () => setImage(id, 'dm', PNG(2)));
    expect(followWorld(link).maps).toEqual(['Valle']);
    expect([...readImage(id, 'dm', 'dm')!.bytes]).toEqual([...PNG(2)]);
    updateMap(id, { shown: true });
    inVault(null, () => setImage(id, 'dm', PNG(3)));
    expect(followWorld(link).maps).toEqual([]);
    expect([...readImage(id, 'player', 'dm')!.bytes]).toEqual([...PNG(2)]);
    const asked = change(id);
    expect(asked).toMatchObject({ kind: 'map', why: 'changed' });
    settleMap(link, id, asked.stamp, 'world');
    expect(readImage(id, 'player', 'dm')).toBeNull();
    expect(atlasView('dm').maps[0]).toMatchObject({ shown: false, locked: true, history: [{ n: 1 }, { n: 2, what: 'From the world Valdombra' }] });
    expect(worldChanges(link).changes).toEqual([]);
    inVault(null, () => setImage(id, 'dm', PNG(4)));
    settleMap(link, id, change(id).stamp, 'mine');
    expect([...readImage(id, 'dm', 'dm')!.bytes]).toEqual([...PNG(3)]);
    expect(worldChanges(link).changes).toEqual([]);
  });

  it('one being changed in the world arrives as it was last locked', async () => {
    const id = inVault0(() => {
      const a = createMap('Valle', null, PNG(1));
      lockMap(a, { date: '', what: 'x' });
      unlockMap(a);
      setImage(a, 'dm', PNG(9));
      return a;
    });
    await make();
    expect([...readImage(id, 'dm', 'dm')!.bytes]).toEqual([...PNG(1)]);
    setPin(id, 'nerina', 10, 10);
    expect(worldChanges(link).changes).toEqual([]);
  });

  it('a picture comes with its version for players', async () => {
    const id = inVault0(() => {
      const made = createMap('Valle', null, PNG(1));
      setImage(made, 'players', PNG(5));
      return made;
    });
    await make();
    expect(atlasView('player').maps).toEqual([]);
    updateMap(id, { shown: true });
    expect([...readImage(id, 'player', 'dm')!.bytes]).toEqual([...PNG(5)]);
    // Shown once, it is asked about even when hidden again
    updateMap(id, { shown: false });
    inVault(null, () => setImage(id, 'players', PNG(6)));
    expect(followWorld(link).maps).toEqual([]);
    expect(change(id)).toMatchObject({ why: 'changed' });
  });

  it('a failure half way keeps the campaign’s drawing in the history', async () => {
    const id = inVault0(() => createMap('Valle', null, PNG(1)));
    await make();
    setImage(id, 'dm', PNG(7));
    inVault(null, () => setImage(id, 'dm', PNG(2)));
    const rename = fs.renameSync;
    let saves = 0;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith('atlas.json') && ++saves === 2) throw new Error('disk full');
      rename(from, to);
    });
    const { stamp } = change(id);
    expect(() => settleMap(link, id, stamp, 'world')).toThrow('disk full');
    spy.mockRestore();
    const [old] = atlasView('dm').maps[0].history!;
    expect(old.what).toContain('Before taking');
    expect([...fs.readFileSync(here(`output/maps/${id}@1.png`))]).toEqual([...PNG(7)]);
    settleMap(link, id, change(id).stamp, 'world');
    expect(atlasView('dm').maps[0].history).toHaveLength(2);
  });

  it('forget the names the world marked known', async () => {
    const id = inVault0(() => saveCity({ id: null, name: 'Porto', place: null, plan: city, image: PNG(1), playersImage: PNG(2), playersKey: cityKey(playersCity(city)), replace: false }));
    await make();
    expect(readCity(id).districts[0]).toMatchObject({ name: 'Il Molo', known: false });
    expect(atlasView('dm').maps[0].city).toMatchObject({ outdated: true });
    expect(atlasView('player').maps).toEqual([]);
  });

  it('what the party explored stays here, and a new room is not explored', async () => {
    const save = (id: string | null, plan: DungeonPlan) => saveDungeon({ id, name: 'Saline', place: null, plan, image: PNG(1), playersImage: PNG(2), playersKey: playersDungeon(plan, id).key, replace: false });
    const id = inVault0(() => {
      const made = save(null, crypt([room('r1', 10), room('r2', 45)]));
      setPlayOf(made, { what: 'explored', id: 'r1', on: true });
      return made;
    });
    await make();
    expect(readPlay(id).explored).toEqual([]);
    setPlayOf(id, { what: 'explored', id: 'r2', on: true });
    inVault(null, () => save(id, crypt([room('r1', 10), room('r3', 80)])));
    expect(followWorld(link).maps).toEqual([]);
    settleMap(link, id, change(id).stamp, 'world');
    // r2 is gone from the plan, and comes back in the world as another room
    expect(readPlay(id).explored).toEqual([]);
    inVault(null, () => save(id, crypt([room('r1', 10), room('r2', 60)])));
    settleMap(link, id, change(id).stamp, 'world');
    expect(readPlay(id).explored).toEqual([]);
    expect(atlasView('player').maps).toEqual([]);
  });

  it('the world’s picture is for the DM', async () => {
    const id = inVault0(() => createMap('Valle', null, PNG(1)));
    await make();
    expect((await worldImageRoute(new Request(`http://x/?id=${id}`))).status).toBe(404);
    expect((await worldImageRoute(new Request(`http://x/?id=${id}&mode=dm`))).status).toBe(200);
  });
});

// The world is open before any campaign is made
function inVault0<T>(what: () => T): T {
  openVault({ world: 'valdombra', campaign: null });
  return what();
}
