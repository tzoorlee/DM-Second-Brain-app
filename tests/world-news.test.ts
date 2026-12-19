import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as searchRoute } from '../src/app/api/search/route';
import { POST as worldRoute } from '../src/app/api/world/route';
import { createMap, readImage } from '../src/app/utils/atlas';
import { compareDates, HARPTOS } from '../src/app/utils/calendar-format';
import { createCampaign, createWorld, openVault } from '../src/app/utils/campaigns';
import { applyIngest, approveAll } from '../src/app/utils/ingest-apply';
import { startMessage } from '../src/app/utils/ingest-prompts';
import { getSource, listSources } from '../src/app/utils/ingest-sources';
import { discardIngest, IngestState, newIngest } from '../src/app/utils/ingest-state';
import { runTool } from '../src/app/utils/ingest-tools';
import { factsView, sendFacts, setFact } from '../src/app/utils/world-facts';
import { followWorld, newsOf, openWorld, settlePage, worldChanges } from '../src/app/utils/world-link';
import { answerNews, NewsAnswer, newsToLook, writeNews } from '../src/app/utils/world-news';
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
const KNOWN = 'pg_known: true\ncanon_status: established\nfirst_seen: design\nlast_updated: design';
const PNG = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
const MILL = 'locations/places/mulino.md';
const PORT = 'locations/places/porto.md';
const link = () => openWorld()!.link;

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

interface Brought {
  text: string;
  date?: string;
  map?: string;
}
// `from` brings these facts, and the world's ingest writes these pages
const bring = (from: string, facts: Brought[], pages: Record<string, string>) => {
  open(from);
  for (const f of facts) setFact(null, { text: f.text, date: f.date ?? '812-Ches-3', map: f.map ?? null, answer: 'bring' });
  const id = sendFacts();
  open('world');
  applyIngest(ingest(id, pages));
};
// Opens the campaign and follows, as its dashboard does
const visit = (vault = 'altri') => {
  open(vault);
  const { pages, maps } = followWorld(link());
  return { pages, maps, ...worldChanges(link()) };
};
const states = () => newsOf(link()).facts.map(f => f.state);
const answer = (text: string, value: NewsAnswer, vault = 'altri') => {
  open(vault);
  const view = newsOf(link());
  answerNews(link(), view, view.facts.find(f => f.text === text)!.id, value);
};
const mill = (vault = 'altri') => read(at(vault, 'wiki', MILL));

beforeEach(async () => {
  dir = makeTempDir();
  process.env.CAMPAIGNS_DIR = dir;
  await createWorld('Valdombra', fixture);
  put(at('world', 'raw/world-bible.md'), '# World Bible\n\n## Campaign\n- **Name**: Valdombra\n\n## Setting\n- **World**: Homebrew\n');
  put(at('world', 'wiki/index.md'), '# Valdombra — Index\n\n## Locations\n\n- [[mulino|Mulino]]\n');
  put(at('world', 'wiki', MILL), page('Mulino', 'Macina.'));
  put(at('world', 'wiki', PORT), page('Porto', 'Quieto.'));
  put(at('world', 'wiki/log.md'), '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');
  for (const name of ['Altri', 'Brume', 'Terzi']) await createCampaign(name, fixture, { world: 'valdombra' });
});

const FIRE = 'Il mulino è bruciato.';
const burn = () => bring('brume', [{ text: FIRE }], { [MILL]: page('Mulino', 'Rovine.') });

describe('dates of the world', () => {
  it('are compared by the calendar, or not at all', () => {
    const c = (a: string, b: string) => Math.sign(compareDates(HARPTOS, a, b) ?? NaN);
    expect(c('812-Ches-3', '812-Mirtul-1')).toBe(-1);
    expect(c('813-Hammer-1', '812-Nightal-30')).toBe(1);
    expect(c('812-Midwinter', '812-Hammer-30')).toBe(1);
    expect(c('812-Ches-12', '812-ches-3')).toBe(1);
    expect(c('812-Ches', '812-Ches-3')).toBe(0);
    expect(c('812-The Melting-2', '812-Mirtul-2')).toBe(0);
    for (const odd of ['812-Brumaio-3', 'ieri', '812', '']) expect(compareDates(HARPTOS, odd, '812-Ches-3')).toBeNull();
  });
});

describe('a fact another group brought', () => {
  it('accepted, comes with the world’s page, hidden, and its group is asked nothing', async () => {
    burn();
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 1 });
    expect(newsOf(link()).facts).toMatchObject([{ text: FIRE, from: 'Brume', state: 'ask' }]);
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [MILL], changes: [], held: 0 });
    expect(mill()).toContain('Rovine.');
    expect(mill()).toContain('pg_known: false');
    expect(states()).toEqual(['written']);
    expect(newsToLook(newsOf(link()))).toBe(0);
    expect((await (await searchRoute(new Request('http://x/api/search?mode=player'))).json()).entities).toEqual([]);
    expect(visit('brume')).toMatchObject({ changes: [], held: 0 });
    expect(states()).toEqual([]);
  });

  it('ignored, never arrives; a later correction is asked about, against the burnt page', () => {
    burn();
    answer(FIRE, 'ignore');
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 0 });
    expect(mill()).toContain('Macina.');
    put(at('world', 'wiki', MILL), page('Mulino', 'Rovine, corrette.'));
    const { pages, changes } = visit();
    expect(pages).toEqual([]);
    expect(changes).toMatchObject([{ id: MILL, why: 'changed', base: expect.stringContaining('Rovine.') }]);
    expect(mill()).toContain('Macina.');
  });

  it('ignored, can be accepted after all, by an ingest', () => {
    burn();
    answer(FIRE, 'ignore');
    visit();
    expect(() => answer(FIRE, 'postpone')).toThrow(/not postponed/);
    answer(FIRE, 'accept');
    expect(states()).toEqual(['accepted']);
    visit();
    expect(writeNews(link(), newsOf(link()))).toBe('facts-world-01');
  });

  it('postponed, is asked again after the next session', () => {
    burn();
    answer(FIRE, 'postpone');
    expect(visit()).toMatchObject({ pages: [], held: 1 });
    expect(states()).toEqual(['postponed']);
    put(at('altri', 'raw/sessions/session-01.md'), '# 1');
    fs.appendFileSync(at('altri', 'wiki/log.md'), '\n## [812-Ches-9 | session-01] ingest — Uno\n');
    expect(states()).toEqual(['ask']);
    expect(newsOf(link()).present).toBe('812-Ches-9');
  });

  it('waits for its date, and says when it can’t tell', () => {
    burn();
    open('altri');
    expect(newsOf(link()).facts).toMatchObject([{ state: 'ask', undated: true }]);
    const bible = at('altri', 'raw/world-bible.md');
    fs.writeFileSync(bible, read(bible).replace(/^## Campaign$/m, '## Campaign\n- **Start date in the world**: 812-Hammer-1'));
    expect(newsOf(link())).toMatchObject({ present: '812-Hammer-1', facts: [{ state: 'later', undated: false }] });
    expect(() => answer(FIRE, 'accept')).toThrow(/not happened yet/);
    expect(visit()).toMatchObject({ pages: [], held: 1 });
    fs.writeFileSync(bible, read(bible).replace('812-Hammer-1', '813-Hammer-1'));
    expect(states()).toEqual(['ask']);
  });

  it('never reaches a campaign that stands alone, which still gets the DM’s corrections', async () => {
    await createCampaign('Sola', fixture, { world: 'valdombra', alone: true });
    burn();
    expect(visit('sola')).toMatchObject({ pages: [], changes: [], held: 0 });
    expect(newsOf(link()).facts).toEqual([]);
    expect(mill('sola')).toContain('Macina.');
    put(at('world', 'wiki', PORT), page('Porto', 'Affollato.'));
    expect(visit('sola').pages).toEqual([PORT]);
  });
});

describe('pages with corrections and more than one group', () => {
  it('take the world as it was before the facts, until they are answered', () => {
    put(at('world', 'wiki', MILL), page('Mulino', 'Macina grano.'));
    burn();
    expect(visit()).toMatchObject({ pages: [MILL], held: 1 });
    expect(mill()).toContain('Macina grano.');
    answer(FIRE, 'ignore');
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 0 });
    expect(mill()).toContain('Macina grano.');
  });

  it('ask about the correction made before on its own, then about the facts', () => {
    put(at('altri', 'wiki', MILL), page('Mulino', 'Visto.', KNOWN));
    put(at('world', 'wiki', MILL), page('Mulino', 'Macina grano.'));
    burn();
    const [c] = visit().changes;
    expect(c).toMatchObject({ kind: 'page', why: 'changed', world: expect.stringContaining('Macina grano.') });
    settlePage(link(), MILL, c.stamp, 'mine');
    expect(visit()).toMatchObject({ changes: [], held: 1 });
    answer(FIRE, 'ignore');
    expect(visit()).toMatchObject({ changes: [], held: 0 });
  });

  it('one ignored and one accepted on the same page: an ingest writes the accepted one alone', () => {
    burn();
    bring('terzi', [{ text: 'Un ponte accanto.' }], { [MILL]: page('Mulino', 'Rovine, con un ponte.') });
    expect(visit()).toMatchObject({ held: 1 });
    answer(FIRE, 'ignore');
    answer('Un ponte accanto.', 'accept');
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 1 });
    expect(mill()).toContain('Macina.');
    expect(states()).toEqual(['ignored', 'accepted']);
    const id = writeNews(link(), newsOf(link()));
    const file = read(at('altri', 'raw/facts/world-01.md'));
    expect(file).toContain('Un ponte accanto.');
    expect(file).not.toContain('bruciato');
    expect(file).not.toContain('Terzi');
    applyIngest(ingest(id, { [MILL]: page('Mulino', 'Macina, con un ponte.') }));
    expect(visit()).toMatchObject({ changes: [], held: 0 });
    expect(states()).toEqual(['ignored', 'written']);
    // Each group goes past its own fact, with the other's still to answer
    expect(visit('terzi')).toMatchObject({ changes: [], held: 1 });
    answer(FIRE, 'accept', 'terzi');
    visit('terzi');
    expect(mill('terzi')).toContain('Rovine');
  });

  it('two facts of one file with different answers', () => {
    bring('brume', [{ text: FIRE }, { text: 'Il porto è chiuso.', date: '999-Ches-1' }], { [MILL]: page('Mulino', 'Rovine.'), [PORT]: page('Porto', 'Chiuso.') });
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [], held: 2 });
    answer('Il porto è chiuso.', 'ignore');
    expect(visit()).toMatchObject({ pages: [], held: 2 });
    applyIngest(ingest(writeNews(link(), newsOf(link())), { [MILL]: page('Mulino', 'Bruciato.') }));
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 0 });
    expect(read(at('altri', 'wiki', PORT))).toContain('Quieto.');
  });

  it('a stop half way ends in the same place', () => {
    burn();
    answer(FIRE, 'accept');
    const rename = fs.renameSync;
    let left = 1;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith('world.json') && left-- > 0) throw new Error('disk full');
      rename(from, to);
    });
    expect(() => visit()).toThrow('disk full');
    spy.mockRestore();
    expect(visit()).toMatchObject({ changes: [], held: 0 });
    expect(mill()).toContain('Rovine.');
    expect(states()).toEqual(['written']);
  });
});

describe('the campaign’s ingest of accepted facts', () => {
  const start = () => {
    put(at('altri', 'wiki', MILL), page('Mulino', 'Lo conoscono.\n\n## Secrets (DM only)\n- x', KNOWN));
    burn();
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [], held: 1 });
    return writeNews(link(), newsOf(link()));
  };

  it('changes nothing the players read', () => {
    const id = start();
    expect(listSources().filter(s => s.kind === 'facts')).toMatchObject([{ id, title: 'News from Valdombra (1)' }]);
    const first = startMessage(getSource(id)!, null, false, { when: false });
    expect(first).toContain('never this campaign');
    expect(first).not.toContain('This wiki is a WORLD');
    const s = { ...newIngest(id), phase: 'working' as const };
    const write = (p: string, text: string) => {
      runTool(s, 'read_page', { path: p });
      return runTool(s, 'write_page', { path: p, content: text });
    };
    expect(write(MILL, page('Mulino', 'Bruciato.\n\n## Secrets (DM only)\n- x', KNOWN)).content).toContain('word for word');
    expect(write(MILL, page('Mulino', 'Lo conoscono.', 'pg_known: false')).content).toContain('never hides it');
    expect(write(PORT, page('Porto', 'Chiuso.', KNOWN)).content).toContain('pg_known: false');
    expect(write('events/fuoco.md', page('Fuoco', 'x', KNOWN)).content).toContain('pg_known: false');
    expect(write(MILL, page('Mulino', 'Lo conoscono.\n\n## Secrets (DM only)\n- x\n- Bruciato.', KNOWN)).isError).toBeFalsy();
    expect(write('events/fuoco.md', page('Fuoco', 'x')).isError).toBeFalsy();
  });

  it('applied, closes the fact; discarded, gives it back', () => {
    const id = start();
    expect(writeNews(link(), newsOf(link()))).toBe(id);
    expect(states()).toEqual(['writing']);
    discardIngest(newIngest(id));
    expect(states()).toEqual(['accepted']);
    const again = writeNews(link(), newsOf(link()));
    expect(again).toBe('facts-world-02');
    const s = newIngest(again);
    expect(() => answer(FIRE, 'ignore')).toThrow(/ingest is open/);
    discardIngest(s);
    const last = writeNews(link(), newsOf(link()));
    applyIngest(ingest(last, { [MILL]: page('Mulino', 'Lo conoscono.\n\n## Secrets (DM only)\n- x\n- Bruciato.', KNOWN) }));
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 0 });
    expect(states()).toEqual(['written']);
    // The world is untouched, and its own record too
    expect(read(at('world', 'wiki', MILL))).toContain('Rovine.');
    expect(fs.existsSync(at('altri', '.dm-second-brain/facts.json'))).toBe(false);
  });

  it('ignoring one that waits to be written takes it out of the file', () => {
    start();
    answer(FIRE, 'ignore');
    expect(fs.readdirSync(at('altri', 'raw/facts'))).toEqual([]);
    expect(visit()).toMatchObject({ changes: [], held: 0 });
  });
});

describe('a map that comes with a fact', () => {
  const setup = () => {
    open('world');
    const map = createMap('Mulino', 'mulino', PNG(1));
    visit();
    visit('brume');
    fs.writeFileSync(at('brume', 'output/maps', `${map}.png`), PNG(2));
    expect(factsView().maps).toHaveLength(1);
    bring('brume', [{ text: FIRE, map }], { [MILL]: page('Mulino', 'Rovine.') });
    expect(visit()).toMatchObject({ maps: [], held: 2 });
    return map;
  };
  const drawn = (map: string) => readImage(map, 'dm', 'dm')!.bytes.at(-1);

  it('arrives if accepted', () => {
    const map = setup();
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ maps: ['Mulino'], changes: [], held: 0 });
    expect(drawn(map)).toBe(2);
  });

  it('never, if ignored', () => {
    const map = setup();
    answer(FIRE, 'ignore');
    expect(visit()).toMatchObject({ maps: [], changes: [], held: 0 });
    expect(drawn(map)).toBe(1);
    expect(visit('brume')).toMatchObject({ maps: [], changes: [], held: 0 });
  });
});

describe('the route', () => {
  const post = async (body: object) => {
    const res = await worldRoute(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };

  it('answers the DM only, and takes what an answer frees', async () => {
    burn();
    open('altri');
    expect((await post({ mode: 'player', fact: 'f-1', answer: 'accept' })).status).toBe(404);
    const first = await post({ mode: 'dm' });
    expect(first.body).toMatchObject({ newsToLook: 1, held: 1 });
    const fact = first.body.news.facts[0].id;
    const campaign = first.body.campaign;
    expect(campaign).toBe('altri');
    // Another tab opened another campaign: the ids of the facts are the same there
    expect((await post({ mode: 'dm', campaign: 'terzi', fact, answer: 'ignore' })).status).toBe(409);
    expect((await post({ mode: 'dm', campaign, fact, answer: 'forse' })).status).toBe(400);
    expect((await post({ mode: 'dm', campaign, fact: 'f-0', answer: 'accept' })).status).toBe(404);
    expect((await post({ mode: 'dm', campaign, write: true })).status).toBe(400);
    expect((await post({ mode: 'dm', campaign, fact, answer: 'accept' })).body).toMatchObject({ newsToLook: 0, held: 0, followed: { pages: [MILL] } });
  });
});

// What the review found
describe('no fact stays half answered', () => {
  const record = () => JSON.parse(read(at('world', '.dm-second-brain/facts.json')));
  const edit = (change: (batches: ReturnType<typeof record>['batches']) => void) => {
    const r = record();
    change(r.batches);
    put(at('world', '.dm-second-brain/facts.json'), JSON.stringify(r));
  };
  // As 0.35.0 wrote it
  const strip = () => edit(all => all.forEach((b: Record<string, unknown>) => {
    delete b.sent;
    delete b.done;
    delete b.index;
    (b.pages as Record<string, unknown>[]).forEach(p => {
      delete p.before;
      delete p.after;
    });
  }));
  const knowPort = () => put(at('altri', 'wiki', PORT), page('Porto', 'Quieto.', KNOWN));
  const world = (p: string, text: string) => put(at('world', 'wiki', p), text);

  it('too late to ignore once part of it arrived', () => {
    knowPort();
    bring('brume', [{ text: FIRE }], { [MILL]: page('Mulino', 'Rovine.'), [PORT]: page('Porto', 'Fumo.') });
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [MILL], held: 1 });
    expect(newsOf(link()).facts).toMatchObject([{ state: 'accepted', arrived: true }]);
    expect(() => answer(FIRE, 'ignore')).toThrow(/already in this campaign/);
  });

  it('records with no text bring no other fact along', () => {
    burn();
    bring('terzi', [{ text: 'Un ponte.' }], { [MILL]: page('Mulino', 'Rovine, con un ponte.') });
    strip();
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [], held: 1 });
    expect(visit('brume')).toMatchObject({ pages: [], held: 1 });
    answer('Un ponte.', 'accept');
    expect(visit()).toMatchObject({ pages: [MILL], held: 0 });
  });

  it('records with no text: with no correction, an ignored or a written fact asks nothing more', () => {
    put(at('terzi', 'wiki', MILL), page('Mulino', 'Lo conoscono.', KNOWN));
    burn();
    strip();
    answer(FIRE, 'ignore');
    expect(visit()).toMatchObject({ pages: [], changes: [], held: 0 });
    answer(FIRE, 'accept', 'terzi');
    expect(visit('terzi')).toMatchObject({ pages: [], changes: [], held: 1 });
    applyIngest(ingest(writeNews(link(), newsOf(link())), { [MILL]: page('Mulino', 'Lo conoscono.\n\n## Secrets (DM only)\n- Bruciato.', KNOWN) }));
    expect(visit('terzi')).toMatchObject({ pages: [], changes: [], held: 0 });
  });

  it('records with no text: a correction is asked about, also where the campaign stands alone', async () => {
    await createCampaign('Sola', fixture, { world: 'valdombra', alone: true });
    burn();
    strip();
    world(MILL, page('Mulino', 'Rovine, corrette.'));
    answer(FIRE, 'ignore');
    for (const vault of ['altri', 'sola']) {
      expect(visit(vault)).toMatchObject({ pages: [], changes: [{ id: MILL, why: 'changed', base: null }], held: 0 });
      expect(mill(vault)).toContain('Macina.');
    }
  });

  it('the file deleted in the world changes nothing; with no record of it, the DM still answers', () => {
    burn();
    fs.rmSync(at('world', 'raw/facts/brume-01.md'));
    open('altri');
    expect(newsOf(link()).facts).toMatchObject([{ text: FIRE, state: 'ask' }]);
    strip();
    expect(newsOf(link()).facts).toMatchObject([{ text: expect.stringContaining('is gone'), state: 'ask', undated: true }]);
  });

  const stopAt = (end: string, run: () => void) => {
    const rename = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith(end)) throw new Error('disk full');
      rename(from, to);
    });
    try {
      expect(run).toThrow('disk full');
    } finally {
      spy.mockRestore();
    }
  };
  const half = (end: string, pages: Record<string, string>) => {
    open('brume');
    setFact(null, { text: FIRE, date: '812-Ches-3', answer: 'bring' });
    const id = sendFacts();
    open('world');
    const s = ingest(id, pages);
    stopAt(end, () => applyIngest(s));
    return s;
  };

  it('what a discarded ingest left, corrected by the DM, is the DM’s text', () => {
    const s = half('porto.md', { [MILL]: page('Mulino', 'Rovine.'), [PORT]: page('Porto', 'Fumo.') });
    expect(visit()).toMatchObject({ pages: [], held: 2 });
    expect(newsOf(link()).facts).toEqual([]);
    world(MILL, page('Mulino', 'Mie parole.'));
    open('world');
    discardIngest(s);
    expect(visit()).toMatchObject({ pages: [MILL], held: 0 });
    expect(mill()).toContain('Mie parole.');
  });

  it('an ingest that stopped is no news, and discarded leaves index and log as they were', () => {
    const [index, log] = ['index.md', 'log.md'].map(f => read(at('world', 'wiki', f)));
    const s = half('state.json', { [MILL]: page('Mulino', 'Rovine.'), 'index.md': '# Valdombra — Index\n\n## Locations\n\n- [[mulino|Mulino]] — bruciato\n' });
    open('altri');
    expect(newsOf(link()).facts).toEqual([]);
    open('world');
    s.phase = 'review';
    discardIngest(s);
    expect(read(at('world', 'wiki/index.md'))).toBe(index);
    expect(read(at('world', 'wiki/log.md')).trim()).toBe(log.trim());
    expect(read(at('world', 'wiki', MILL))).toContain('Macina.');
  });

  it('discarding one applied before undoes nothing', () => {
    burn();
    const log = at('world', 'wiki/log.md');
    fs.writeFileSync(log, read(log).split('\n').filter(l => !l.includes('raw/facts/')).join('\n'));
    open('world');
    discardIngest(newIngest('facts-brume-01'));
    expect(read(at('world', 'wiki', MILL))).toContain('Rovine.');
    expect(fs.existsSync(at('world', 'raw/facts/brume-01.md'))).toBe(true);
    open('altri');
    expect(states()).toEqual(['ask']);
  });

  it('a page whose text before can’t be read is not held for ever', () => {
    world(MILL, '---\n"pg_known": false\ntype: location\n---\n\n# Mulino\n\nMacina ancora.\n');
    burn();
    expect(visit()).toMatchObject({ problems: [], held: 1 });
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [MILL], held: 0 });
  });

  it('a page the facts moved still asks about the correction made before', () => {
    put(at('altri', 'wiki', MILL), page('Mulino', 'Visto.', KNOWN));
    world(MILL, page('Mulino', 'Macina grano.'));
    open('brume');
    setFact(null, { text: FIRE, date: '812-Ches-3', answer: 'bring' });
    const id = sendFacts();
    open('world');
    const s = { ...newIngest(id), phase: 'working' as const } as IngestState;
    runTool(s, 'read_page', { path: MILL });
    runTool(s, 'move_page', { from: MILL, to: 'locations/regions/mulino.md' });
    runTool(s, 'write_page', { path: 'locations/regions/mulino.md', content: page('Mulino', 'Rovine.') });
    s.phase = 'review';
    applyIngest(approveAll(s));
    answer(FIRE, 'ignore');
    expect(visit().changes).toMatchObject([{ why: 'changed', world: expect.stringContaining('Macina grano.') }]);
  });

  it('the index says nothing of a fact that waits', () => {
    world('locations/places/torre.md', page('Torre', 'Alta.'));
    put(at('world', 'wiki/index.md'), '# Valdombra — Index\n\n## Locations\n\n- [[mulino|Mulino]]\n- [[torre|Torre]] — crollata\n');
    bring('brume', [{ text: 'La torre crolla.' }], { 'locations/places/torre.md': page('Torre', 'Crollata.') });
    expect(visit().pages).toEqual(['locations/places/torre.md']);
    const index = read(at('altri', 'wiki/index.md'));
    expect(index).toContain('- [[torre|Torre]]');
    expect(index).not.toContain('crollata');
  });

  it('what the DM corrected in the waiting file stays when others join it', () => {
    open('altri');
    put(at('altri', 'wiki', MILL), page('Mulino', 'x', KNOWN));
    put(at('altri', 'wiki', PORT), page('Porto', 'x', KNOWN));
    burn();
    bring('terzi', [{ text: 'Porto chiuso.' }], { [PORT]: page('Porto', 'Chiuso.') });
    answer(FIRE, 'accept');
    const id = writeNews(link(), newsOf(link()));
    const file = at('altri', 'raw/facts/world-01.md');
    fs.writeFileSync(file, read(file).replace(FIRE, 'Il mulino è annerito.'));
    answer('Porto chiuso.', 'accept');
    expect(writeNews(link(), newsOf(link()))).toBe(id);
    expect(read(file)).toContain('annerito');
    expect(read(file)).toContain('Porto chiuso.');
    answer('Porto chiuso.', 'ignore');
    expect(read(file)).toContain('annerito');
    expect(read(file)).not.toContain('Porto chiuso.');
  });

  it('of two pages with one name, the fact is about its own', () => {
    world('factions/mulino.md', page('I Mulino', 'Famiglia.'));
    visit();
    burn();
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ pages: [MILL], changes: [], held: 0 });
    expect(read(at('altri', 'wiki/factions/mulino.md'))).toContain('Famiglia.');
  });
});

describe('a map with more than one change', () => {
  const draw = (vault: string, map: string, n: number) => fs.writeFileSync(at(vault, 'output/maps', `${map}.png`), PNG(n));
  const setup = () => {
    open('world');
    const map = createMap('Mulino', 'mulino', PNG(1));
    for (const vault of ['altri', 'brume', 'terzi']) visit(vault);
    return map;
  };

  it('accepted once and ignored once, is shown to the DM', () => {
    const map = setup();
    draw('brume', map, 2);
    draw('terzi', map, 3);
    bring('brume', [{ text: FIRE, map }], { [MILL]: page('Mulino', 'Rovine.') });
    bring('terzi', [{ text: 'Un ponte.', map }], { [PORT]: page('Porto', 'Ponte.') });
    answer(FIRE, 'accept');
    expect(visit()).toMatchObject({ maps: [], changes: [] });
    expect(states()).toEqual(['written', 'ask']);
    answer('Un ponte.', 'ignore');
    expect(visit()).toMatchObject({ maps: [], changes: [{ kind: 'map', id: map }], held: 0 });
  });

  it('ignored, with the DM’s own drawing under it, is shown too', () => {
    const map = setup();
    draw('world', map, 5);
    draw('brume', map, 2);
    bring('brume', [{ text: FIRE, map }], { [MILL]: page('Mulino', 'Rovine.') });
    answer(FIRE, 'ignore');
    expect(visit()).toMatchObject({ maps: [], changes: [{ kind: 'map', id: map }], held: 0 });
  });
});
