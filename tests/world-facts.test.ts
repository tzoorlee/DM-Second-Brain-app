import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createRoute } from '../src/app/api/campaigns/route';
import { GET as searchRoute } from '../src/app/api/search/route';
import { POST as worldRoute } from '../src/app/api/world/route';
import { POST as factsRoute } from '../src/app/api/world/facts/route';
import { POST as worldsRoute } from '../src/app/api/worlds/route';
import { atlasView, cityKey, createMap, lockMap, playersCity, readImage, saveCity, setImage, setPin, updateMap } from '../src/app/utils/atlas';
import { createCampaign, createWorld, getCampaignsInfo, openVault } from '../src/app/utils/campaigns';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import { applyIngest, approveAll } from '../src/app/utils/ingest-apply';
import { startMessage } from '../src/app/utils/ingest-prompts';
import { canStart, getSource, isSourceIngested, listSources, terminalCommand } from '../src/app/utils/ingest-sources';
import { discardIngest, IngestState, newIngest } from '../src/app/utils/ingest-state';
import { runTool } from '../src/app/utils/ingest-tools';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { factsView, lookForFacts, sendFacts, setFact, takeBackFacts } from '../src/app/utils/world-facts';
import { movePages } from '../src/app/utils/world-batches';
import { followWorld, openWorld, settleMap, worldChanges } from '../src/app/utils/world-link';
import { isolateEnv, makeTempDir, makeTemplateArchive } from './helpers';

isolateEnv();
let dir: string;
const fixture = () => makeTemplateArchive();
const at = (vault: string, ...rel: string[]) => path.join(dir, 'valdombra', vault === 'world' ? 'world' : `campaigns/${vault}`, ...rel);
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const read = (file: string) => fs.readFileSync(file, 'utf-8');
const open = (vault: string) => openVault({ world: 'valdombra', campaign: vault === 'world' ? null : vault });
const page = (title: string, body: string, fields = 'pg_known: false\ncanon_status: established\nfirst_seen: design\nlast_updated: design', type = 'location') =>
  `---\ntype: ${type}\n${fields}\n---\n\n# ${title}\n\n${body}\n`;
const PNG = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
const MILL = 'locations/places/mulino.md';
const link = () => openWorld()!.link;

let prompts: string[];
const model = (facts: { date: string; text: string; pages: string[] }[]) =>
  ({ name: 'fake', available: async () => true, findFacts: async (_: string, prompt: string) => (prompts.push(prompt), facts) }) as unknown as StudioModel;

const BURNT = { date: '812-Brumaio-3', text: 'Il mulino è bruciato.', pages: ['[[mulino|Mulino]]', 'inventata'] };
const play = (vault: string, n: string) => {
  put(at(vault, `raw/sessions/session-${n}.md`), `# Sessione ${n}\nKael ha visto bruciare il mulino.`);
  fs.appendFileSync(at(vault, 'wiki/log.md'), `\n## [812-Brumaio-3 | session-${n}] ingest — Fuoco\n`);
};

// The world's ingest of a source, with these pages written by the agent
const ingest = (id: string, pages: Record<string, string>): IngestState => {
  const s = { ...newIngest(id), phase: 'working' as const } as IngestState;
  for (const [p, text] of Object.entries(pages)) {
    runTool(s, 'read_page', { path: p });
    const out = runTool(s, 'write_page', { path: p, content: text });
    if (out.isError) throw new Error(out.content);
  }
  s.phase = 'review';
  return approveAll(s);
};

beforeEach(async () => {
  prompts = [];
  dir = makeTempDir();
  process.env.CAMPAIGNS_DIR = dir;
  await createWorld('Valdombra', fixture);
  put(at('world', 'raw/world-bible.md'), '# World Bible\n\n## Campaign\n- **Name**: Valdombra\n\n## Setting\n- **World**: Homebrew\n');
  put(at('world', 'wiki/index.md'), '# Valdombra — Index\n\n## Locations\n\n- [[mulino|Mulino]]\n');
  put(at('world', 'wiki', MILL), page('Mulino', 'Macina.'));
  put(at('world', 'wiki/log.md'), '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');
  await createCampaign('Altri', fixture, { world: 'valdombra' });
  await createCampaign('Brume', fixture, { world: 'valdombra' });
  put(at('brume', 'wiki/characters/pcs/kael.md'), page('Kael Ombra', 'Ladro.', 'pg_known: true', 'pc'));
  play('brume', '01');
});

// Brings the burnt mill to the world, up to its file
const send = async (map: string | null = null) => {
  await lookForFacts(model([BURNT]));
  setFact(factsView().facts[0].id, { answer: 'bring', map });
  return sendFacts();
};

describe('the facts of a campaign', () => {
  it('come from what was ingested, once, with only the world’s pages', async () => {
    put(at('brume', 'raw/sessions/session-02.md'), '# non ingerita');
    expect(factsView()).toMatchObject({ world: 'Valdombra', alone: false, due: [{ id: 'session-01' }], facts: [], waiting: null });
    const view = await lookForFacts(model([BURNT, { date: '', text: '  ', pages: [] }, { date: '', text: 'Kael è fuggito.', pages: [] }]));
    expect(view.facts).toMatchObject([
      { date: '812-Brumaio-3', pages: ['mulino'], state: 'proposed', names: [] },
      { text: 'Kael è fuggito.', names: ['Kael Ombra'] },
    ]);
    expect(prompts[0]).toContain('- Kael Ombra');
    expect(prompts[0]).toContain('visto bruciare');
    expect(view.due).toEqual([]);
    await lookForFacts(model([BURNT]));
    expect(prompts).toHaveLength(1);
    expect(fs.existsSync(at('world', 'raw/facts'))).toBe(false);
  });

  it('are kept when the model fails, and shared by two tabs', async () => {
    const down = { ...model([]), findFacts: async () => { throw new Error('down'); } } as unknown as StudioModel;
    await expect(lookForFacts(down)).rejects.toThrow('down');
    expect(factsView().due).toHaveLength(1);
    const m = model([BURNT]);
    await Promise.all([lookForFacts(m), lookForFacts(m)]);
    expect(factsView().facts).toHaveLength(1);
  });

  it('need a date and an answer to go; not now and only here stay', async () => {
    await lookForFacts(model([BURNT, { ...BURNT, date: '' }]));
    const [a, b] = factsView().facts;
    expect(() => sendFacts()).toThrow(/at least one/);
    expect(() => setFact(b.id, { answer: 'bring' })).toThrow(/date/);
    setFact(b.id, { answer: 'here' });
    setFact(null, { text: 'Un ponte\nnuovo.', date: '812-Brumaio-9', answer: 'bring' });
    setFact(a.id, { answer: 'later' });
    const id = sendFacts();
    expect(id).toBe('facts-brume-01');
    const file = read(at('world', 'raw/facts/brume-01.md'));
    expect(file).toContain('- **Date**: 812-Brumaio-9\n\nUn ponte nuovo.');
    expect(file).not.toContain('mulino');
    expect(factsView().facts.map(f => f.state)).toEqual(['later', 'here', 'sent']);
    expect(() => setFact(factsView().facts[2].id, { text: 'x' })).toThrow(/already in the world/);
    expect(() => sendFacts()).toThrow(/waiting/);
    expect(takeBackFacts().facts.map(f => f.state)).toEqual(['later', 'here', 'proposed']);
    expect(fs.existsSync(at('world', 'raw/facts/brume-01.md'))).toBe(false);
  });

  it('are refused from a campaign that stands alone, from the API too', async () => {
    const { id } = await createCampaign('Una sera', fixture, { world: 'valdombra', alone: true });
    play(id, '01');
    expect(followWorld(link())).toEqual({ pages: [], maps: [] });
    expect(getCampaignsInfo().joinsWorld).toBe(false);
    expect(factsView()).toMatchObject({ alone: true, due: [], facts: [] });
    const post = async (body: object) => (await factsRoute(new Request('http://x', { method: 'POST', body: JSON.stringify({ mode: 'dm', ...body }) }))).status;
    expect(await post({ action: 'set', id: null, text: 'x', date: '1', answer: 'bring' })).toBe(409);
    expect(await post({ action: 'send' })).toBe(409);
    await expect(lookForFacts(model([BURNT]))).rejects.toThrow('stands alone');
    open('brume');
    expect(getCampaignsInfo().joinsWorld).toBe(true);
    expect(await post({ mode: 'player', action: 'view' })).toBe(404);
    expect(await post({ action: 'view' })).toBe(200);
  });
});

describe('the world’s ingest of facts', () => {
  it('writes history, hidden, with its own log entry', async () => {
    const id = await send();
    expect(getSource(id)).toBeNull();
    open('world');
    expect(listSources()).toMatchObject([{ id, kind: 'facts', title: 'Facts from Brume (1)', status: 'not-ingested' }]);
    expect(canStart(id)).toEqual({ ok: true });
    expect(startMessage(getSource(id)!, null, true)).toContain('## [world] facts — <title> (raw/facts/brume-01.md)');
    const s = { ...newIngest(id), phase: 'working' as const };
    const write = (text: string) => runTool(s, 'write_page', { path: 'events/fuoco.md', content: text }).content;
    expect(write(page('Fuoco', 'x', 'pg_known: true\ncanon_status: established'))).toContain('pg_known: false');
    expect(write(page('Fuoco', 'x', 'pg_known: false\ncanon_status: prepared'))).toContain('established');
    expect(runTool(s, 'append_log', { line: '## [design] design — x (raw/worldbuilding/)' }).isError).toBe(true);
    expect(runTool(s, 'read_source', { file: 'source' }).content).toContain('Il mulino è bruciato.');
  });

  it('discarded, gives the facts back to their campaign', async () => {
    const id = await send();
    open('world');
    const s = newIngest(id);
    open('brume');
    expect(() => takeBackFacts()).toThrow(/discard it there/);
    open('world');
    discardIngest(s);
    expect(listSources()).toEqual([]);
    open('brume');
    expect(factsView()).toMatchObject({ waiting: null, facts: [{ state: 'proposed' }] });
    setFact(factsView().facts[0].id, { answer: 'bring' });
    expect(sendFacts()).toBe('facts-brume-02');
  });

  it('applied, is no news to its campaign and waits in the others', async () => {
    put(at('brume', 'wiki', MILL), page('Mulino', 'Bruciato, lo hanno visto.', 'pg_known: true\ncanon_status: established'));
    const id = await send();
    open('world');
    applyIngest(ingest(id, { [MILL]: page('Mulino', 'Rovine bruciate.') }));
    expect(isSourceIngested(id)).toBe(true);
    expect(listSources()[0].status).toBe('ingested');

    open('brume');
    expect(followWorld(link())).toEqual({ pages: [], maps: [] });
    expect(worldChanges(link())).toEqual({ changes: [], problems: [], held: 0 });
    expect(read(at('brume', 'wiki', MILL))).toContain('lo hanno visto');
    expect(factsView().facts[0].state).toBe('brought');

    open('altri');
    expect(followWorld(link()).pages).toEqual([]);
    expect(worldChanges(link())).toEqual({ changes: [], problems: [], held: 1 });
    expect(read(at('altri', 'wiki', MILL))).toContain('Macina.');
    const news = await (await worldRoute(new Request('http://x', { method: 'POST', body: '{"mode":"dm"}' }))).json();
    expect(news).toMatchObject({ held: 1, toBring: 0, followed: { pages: [] } });
    // Other pages still follow
    put(at('world', 'wiki/lore/nuova.md'), page('Nuova', 'x'));
    expect(followWorld(link()).pages).toEqual(['lore/nuova.md']);

    // The world corrected since: that is news
    put(at('world', 'wiki', MILL), page('Mulino', 'Rovine, corrette.'));
    open('brume');
    followWorld(link());
    expect(worldChanges(link()).changes).toMatchObject([{ id: MILL, why: 'changed' }]);

    // One made later starts from the world as it is
    await createCampaign('Dopo', fixture, { world: 'valdombra' });
    expect(read(at('dopo', 'wiki', MILL))).toContain('Rovine, corrette.');
    expect(worldChanges(link())).toEqual({ changes: [], problems: [], held: 0 });
    expect((await (await searchRoute(new Request('http://x/api/search?mode=player'))).json()).entities).toEqual([]);
  });

  it('a failure half way lets no other campaign follow', async () => {
    const id = await send();
    open('world');
    const s = ingest(id, { [MILL]: page('Mulino', 'Rovine.') });
    const rename = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith('log.md')) throw new Error('disk full');
      rename(from, to);
    });
    expect(() => applyIngest(s)).toThrow('disk full');
    spy.mockRestore();
    open('altri');
    expect(followWorld(link()).pages).toEqual([]);
    expect(read(at('altri', 'wiki', MILL))).toContain('Macina.');
  });
});

describe('a map with a fact', () => {
  it('becomes a version of the world’s, and waits in the others', async () => {
    open('world');
    const map = createMap('Mulino', 'mulino', PNG(1));
    open('altri');
    followWorld(link());
    open('brume');
    followWorld(link());
    expect(factsView().maps).toEqual([]);
    // A lock alone is nothing new
    lockMap(map, { date: '', what: 'x' });
    expect(factsView().maps).toEqual([]);
    const own = createMap('Covo', null, PNG(7));
    put(at('brume', 'wiki/locations/places/covo.md'), page('Covo', 'x'));
    setPin(map, 'covo', 10, 10);
    updateMap(map, { shown: true });
    fs.writeFileSync(at('brume', 'output/maps', `${map}.png`), PNG(2));
    expect(factsView().maps.map(m => m.id).sort()).toEqual([map, own].sort());
    const id = await send(map);
    open('world');
    const { notes } = applyIngest(ingest(id, { [MILL]: page('Mulino', 'Rovine.') }));
    expect(notes).toEqual(['The map "Mulino" is now the world\'s, as a new version.']);
    expect([...readImage(map, 'dm', 'dm')!.bytes]).toEqual([...PNG(2)]);
    expect(atlasView('dm').maps[0]).toMatchObject({ shown: false, pins: [], history: [{ n: 1 }, { n: 2, what: 'From the campaign brume' }] });

    open('brume');
    expect(followWorld(link()).maps).toEqual([]);
    expect(worldChanges(link())).toEqual({ changes: [], problems: [], held: 0 });
    expect(factsView().maps.map(m => m.id)).toEqual([own]);
    open('altri');
    expect(followWorld(link()).maps).toEqual([]);
    expect(worldChanges(link()).held).toBe(2);
    expect([...readImage(map, 'dm', 'dm')!.bytes]).toEqual([...PNG(1)]);
    expect(() => settleMap(link(), map, 'x', 'world')).toThrow(/meanwhile/);
  });

  it('whose place the world doesn’t have is left out, and said', async () => {
    put(at('brume', 'wiki/locations/places/covo.md'), page('Covo', 'x'));
    const map = createMap('Covo', 'covo', PNG(3));
    const id = await send(map);
    open('world');
    expect(applyIngest(ingest(id, {})).notes[0]).toContain('no page in the world');
    expect(atlasView('dm').maps).toEqual([]);
    setImage(createMap('Altra', null, PNG(1)), 'dm', PNG(2));
  });
});

// What the review found
describe('what must wait in the other campaigns', () => {
  const failing = (end: string, run: () => void) => {
    const rename = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith(end)) throw new Error('disk full');
      rename(from, to);
    });
    try {
      run();
    } finally {
      spy.mockRestore();
    }
  };
  const NEW = 'lore/fuoco.md';
  const both = { [MILL]: page('Mulino', 'Rovine.'), [NEW]: page('Fuoco', 'x') };
  const others = () => {
    open('altri');
    return followWorld(link()).pages;
  };

  it('waits after an apply that failed half way, done again or discarded', async () => {
    const id = await send();
    open('world');
    const s = ingest(id, both);
    failing('fuoco.md', () => expect(() => applyIngest(s)).toThrow('disk full'));
    const half = structuredClone(s);
    applyIngest(s, [MILL]);
    expect(others()).toEqual([]);
    expect(worldChanges(link()).held).toBe(2);

    // As if discarded instead: what was written waits, what wasn't is nobody's
    open('world');
    fs.rmSync(at('world', 'wiki', NEW));
    half.phase = 'review';
    discardIngest(half);
    const { batches } = JSON.parse(read(at('world', '.dm-second-brain/facts.json')));
    expect(batches[0].pages.map((p: { path: string }) => p.path)).toEqual([MILL]);
    expect(others()).toEqual([]);
  });

  it('has no terminal command, which would record nothing', async () => {
    const id = await send();
    expect(terminalCommand(id)).toBeNull();
  });

  it('waits under another name too', async () => {
    const id = await send();
    open('world');
    applyIngest(ingest(id, { [MILL]: page('Mulino', 'Rovine.') }));
    fs.renameSync(at('world', 'wiki', MILL), at('world', 'wiki/locations/places/rovine.md'));
    expect(others()).toEqual([]);
    open('world');
    fs.renameSync(at('world', 'wiki/locations/places/rovine.md'), at('world', 'wiki', MILL));
    movePages([{ from: MILL, to: 'locations/places/resti.md' }]);
    fs.rmSync(at('world', 'wiki', MILL));
    put(at('world', 'wiki/locations/places/resti.md'), page('Resti', 'Spostato e riscritto.'));
    expect(others()).toEqual([]);
  });

  it('a map stopped half way waits, or is still the world’s', async () => {
    open('world');
    const map = createMap('Mulino', 'mulino', PNG(1));
    open('altri');
    followWorld(link());
    open('brume');
    followWorld(link());
    fs.writeFileSync(at('brume', 'output/maps', `${map}.png`), PNG(2));
    const id = await send(map);
    open('world');
    const s = ingest(id, {});
    failing('atlas.json', () => expect(applyIngest(s).notes[0]).toContain('not brought'));
    expect([...fs.readFileSync(at('world', 'output/maps', `${map}.png`))]).toEqual([...PNG(1)]);
    open('altri');
    expect(followWorld(link()).maps).toEqual([]);
    expect([...readImage(map, 'dm', 'dm')!.bytes]).toEqual([...PNG(1)]);
  });

  it('a correction the DM made before is still asked', async () => {
    put(at('brume', 'wiki', MILL), page('Mulino', 'Visto in gioco.', 'pg_known: true\ncanon_status: established'));
    put(at('world', 'wiki', MILL), page('Mulino', 'Macina, corretto.'));
    followWorld(link());
    expect(worldChanges(link()).changes).toHaveLength(1);
    const id = await send();
    open('world');
    applyIngest(ingest(id, { [MILL]: page('Mulino', 'Corretto e bruciato.') }));
    open('brume');
    followWorld(link());
    expect(worldChanges(link()).changes).toMatchObject([{ id: MILL }]);
  });
});

describe('the facts file', () => {
  it('never takes a number used before', async () => {
    const id = await send();
    open('world');
    applyIngest(ingest(id, { [MILL]: page('Mulino', 'Rovine.') }));
    fs.rmSync(at('world', 'raw/facts/brume-01.md'));
    open('brume');
    expect(factsView().facts[0].state).toBe('brought');
    setFact(null, { text: 'Altro.', date: '812-Brumaio-5', answer: 'bring' });
    expect(sendFacts()).toBe('facts-brume-02');
    expect(factsView().facts[1].state).toBe('sent');
  });

  it('stays when it was corrected in the world', async () => {
    const id = await send();
    open('world');
    const s = newIngest(id);
    const file = at('world', 'raw/facts/brume-01.md');
    fs.writeFileSync(file, read(file).replace('bruciato', 'crollato'));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    discardIngest(s);
    expect(read(file)).toContain('crollato');
    expect(canStart(id)).toEqual({ ok: true });
  });
});

describe('the DM’s own map in the world', () => {
  it('is not replaced by an old drawing, and keeps its name and pins', async () => {
    open('world');
    const map = createMap('Mulino', 'mulino', PNG(1));
    open('brume');
    followWorld(link());
    setPin(map, 'mulino', 5, 5);
    open('world');
    updateMap(map, { name: 'Mulino vecchio' });
    setPin(map, 'mulino', 50, 50);
    fs.writeFileSync(at('world', 'output/maps', `${map}.png`), PNG(9));
    open('brume');
    expect(factsView().maps).toEqual([]);
    fs.writeFileSync(at('brume', 'output/maps', `${map}.png`), PNG(2));
    expect(factsView().maps).toEqual([{ id: map, name: 'Mulino', newer: true }]);
    const id = await send(map);
    open('world');
    applyIngest(ingest(id, {}));
    expect(atlasView('dm').maps[0]).toMatchObject({ name: 'Mulino vecchio', pins: [{ page: 'mulino' }] });
  });

  it('a plan arrives without the notes on the campaign, its unknown places still hidden', async () => {
    const base = defaultCity(7);
    const city: CityPlan = { ...base, places: [{ page: 'covo', x: 50, y: 50, landmark: 'none', guess: false, reason: 'Qui dorme Kael' }] };
    put(at('brume', 'wiki/locations/places/covo.md'), page('Covo', 'x'));
    const map = saveCity({ id: null, name: 'Porto', place: null, plan: city, image: PNG(1), playersImage: PNG(2), playersKey: cityKey(playersCity(city)), replace: false });
    const id = await send(map);
    open('world');
    applyIngest(ingest(id, {}));
    const plan = read(at('world', `output/maps/${map}-city.json`));
    expect(plan).not.toContain('Kael');
    expect(JSON.parse(plan).places).toMatchObject([{ page: 'covo' }]);
    open('brume');
    followWorld(link());
    expect(factsView().maps).toEqual([]);
  });

  it('an unreadable atlas or state is said, and the rest still works', async () => {
    const news = async () => (await worldRoute(new Request('http://x', { method: 'POST', body: '{"mode":"dm"}' }))).json();
    put(at('brume', 'output/maps/atlas.json'), '{');
    expect((await news()).problems.join()).toContain('atlas.json');
    put(at('brume', '.dm-second-brain/world-facts.json'), '{');
    expect((await news()).problems.join()).toContain('world-facts.json');
  });
});

describe('the choices at the start', () => {
  const post = async (route: typeof createRoute, body: object) => {
    const res = await route(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };

  it('a world takes its rules, or says they didn’t arrive', async () => {
    expect((await post(worldsRoute, { name: 'X', rules: '3.5' })).status).toBe(400);
    const archive = await fixture();
    const net = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => (String(url).includes('srd') ? new Response('no', { status: 500 }) : new Response(new Uint8Array(archive))));
    const none = await post(worldsRoute, { name: 'Senza', rules: 'none' });
    expect(none).toMatchObject({ status: 201, body: { id: 'senza' } });
    expect(none.body.warning).toBeUndefined();
    expect(read(path.join(dir, 'senza/world/raw/world-bible.md'))).toContain('**Rules edition**: none');
    const down = await post(worldsRoute, { name: 'Con', rules: '5.1' });
    expect(down.status).toBe(201);
    expect(down.body.warning).toContain('World Studio');
    net.mockRestore();
  });
});
