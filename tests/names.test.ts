import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET as sessionRoute } from '../src/app/api/session/route';
import { GET, POST } from '../src/app/api/names/route';
import { createCampaign, createWorld, openVault } from '../src/app/utils/campaigns';
import { campaignLanguage } from '../src/app/utils/campaign-language';
import { askNames, fillNames, markUsed, NamesIdea, namesView, saveNames } from '../src/app/utils/names';
import { addNames, cleanName, nameKey, parseNames } from '../src/app/utils/names-format';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { addFloor, addRoom } from '../src/app/components/atlas/interior-edit';
import { some } from '../src/app/components/names-api';
import { atlasView } from '../src/app/utils/atlas';
import { generate } from '../src/app/utils/generate/choice';
import { defaultInterior, roomName } from '../src/app/utils/interior/check';
import { ROOM_KINDS } from '../src/app/utils/interior/plan';
import { addName } from '../src/app/utils/session-notes';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeTempDir, makeTemplateArchive } from './helpers';

const FILE = `# Names

My own note, kept.

## Vetralba e il contado

### Women
- Nilde Sardi, detta «Crosta»
- Gilda Morra

### Soprannomi miei
- Mezzavasca

## Nani (clan) [nord]

### Anyone

- Ardesia
`;

describe('the file of names', () => {
  it('is read, with whatever the DM writes around', () => {
    expect(parseNames(FILE)).toEqual([
      { title: 'Vetralba e il contado', kinds: { Women: ['Nilde Sardi, detta «Crosta»', 'Gilda Morra'] } },
      { title: 'Nani (clan) [nord]', kinds: { Anyone: ['Ardesia'] } },
    ]);
    expect(parseNames('')).toEqual([]);
    expect(parseNames('- lost\n### Women\n- nowhere')).toEqual([]);
  });

  it('gets new names without losing or moving a line', () => {
    const { text, added } = addNames(FILE, [
      { title: 'vetralba e il contado', kinds: { Women: ['gilda morra', 'Rina dei Pozzi'], Men: ['Berto'] } },
      { title: 'Nani (clan) [nord]', kinds: { Anyone: ['Basalto'] } },
      { title: 'Elfi', kinds: { Places: ['Sylvanthe'] } },
    ]);
    expect(added).toBe(4);
    const kept = text.split('\n');
    let at = -1;
    for (const line of FILE.split('\n').filter(Boolean)) expect((at = kept.indexOf(line, at + 1)), line).toBeGreaterThan(-1);
    expect(parseNames(text)).toEqual([
      { title: 'Vetralba e il contado', kinds: { Women: ['Nilde Sardi, detta «Crosta»', 'Gilda Morra', 'Rina dei Pozzi'], Men: ['Berto'] } },
      { title: 'Nani (clan) [nord]', kinds: { Anyone: ['Ardesia', 'Basalto'] } },
      { title: 'Elfi', kinds: { Places: ['Sylvanthe'] } },
    ]);
  });

  it('starts from nothing, fills an empty kind, and keeps Windows line ends', () => {
    expect(addNames('', [{ title: 'Elfi', kinds: { Women: ['Ysolde'] } }]).text).toBe('# Names\n\n## Elfi\n\n### Women\n\n- Ysolde\n');
    expect(addNames('# Names\n\n## Elfi\n\n### Women\n', [{ title: 'Elfi', kinds: { Women: ['Ysolde'] } }]).text).toBe('# Names\n\n## Elfi\n\n### Women\n\n- Ysolde\n');
    expect(addNames('## Elfi\r\n### Women\r\n- A\r\n', [{ title: 'Elfi', kinds: { Women: ['B'] } }]).text).toBe('## Elfi\r\n### Women\r\n- A\r\n- B\r\n');
  });

  it('takes for names only the items of the list', () => {
    const text = '\uFEFF## Elfi ##\n### Women ###\n- Ysolde\n  - sorella di Berto\n* * *\n```\n- codice\n```\n1. Aelwyn\n+ Lia\n';
    expect(parseNames(text)).toEqual([{ title: 'Elfi', kinds: { Women: ['Ysolde', 'Aelwyn', 'Lia'] } }]);
    const title = 'La valle '.repeat(12).trim();
    const added = addNames(`## ${title}\n### Women\n- A\n`, [{ title, kinds: { Women: ['B'] } }]).text;
    expect(parseNames(added)).toEqual([{ title, kinds: { Women: ['A', 'B'] } }]);
    const spaces = ' '.repeat(100_000);
    const start = performance.now();
    addNames(`## A\n### Women\n- a${spaces}b\n##${spaces}b${spaces}\n${spaces}x`, [{ title: 'A', kinds: { Women: ['c'] } }]);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('knows the same name again, and cleans what the AI writes', () => {
    expect(nameKey('NILDE  Sardi, detta «Crosta»')).toBe(nameKey('Nilde Sardi'));
    expect(nameKey('Gilda Morra «la Lunga»')).toBe(nameKey('[[Gilda Morra]]'));
    expect(nameKey('**Pia**')).toBe(nameKey('Pia'));
    expect(nameKey('Nilde, detta «Crosta»')).not.toBe(nameKey('Nilde, detta la Zoppa'));
    expect(nameKey('l’Òste')).toBe(nameKey("L'oste"));
    expect(cleanName('- [[Nilde]]\n## Secrets')).toBe('Nilde ## Secrets');
    expect(cleanName('x'.repeat(81))).toBe('');
  });
});

isolateEnv();
let dir: string;
const at = (vault: string, ...rel: string[]) => path.join(dir, 'valdombra', vault === 'world' ? 'world' : `campaigns/${vault}`, ...rel);
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const read = (file: string) => fs.readFileSync(file, 'utf-8');
const open = (vault: string) => openVault({ world: 'valdombra', campaign: vault === 'world' ? null : vault });
const bible = (rules: string) => `# World Bible\n\n## Campaign\n- **Output language**: Italiano\n\n## Naming Conventions\n${rules}\n\n## Basic Geography\n- Una valle.\n`;
const RULES = '### Vetralba\n- Nomi corti.';

let prompts: string[];
const idea = (title: string, kinds: Partial<NamesIdea>): NamesIdea => ({ title, women: [], men: [], anyone: [], places: [], districts: [], shops: [], ...kinds });
const model = (ideas: NamesIdea[]) =>
  ({ name: 'fake', available: async () => true, proposeNames: async (_: string, prompt: string) => (prompts.push(prompt), ideas) }) as unknown as StudioModel;

describe('the stock', () => {
  beforeEach(async () => {
    prompts = [];
    dir = makeTempDir();
    process.env.CAMPAIGNS_DIR = dir;
    await createWorld('Valdombra', async () => makeTemplateArchive());
    put(at('world', 'raw/world-bible.md'), bible(RULES));
    put(at('world', 'wiki/characters/npcs/gilda.md'), '---\ntype: npc\npg_known: false\n---\n\n# Gilda Morra\n\nUna spia.\n');
    put(at('world', 'wiki/log.md'), '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');
  });

  it('is filled by the AI in the world, and saved at once', async () => {
    const found = await fillNames(model([idea('Vetralba', { women: ['Nilde', 'GILDA MORRA', 'nilde'], places: ['la Vasca Muta'] })]));
    expect(found).toMatchObject({ added: 2, world: null });
    expect(parseNames(read(at('world', 'output/names.md')))).toEqual([{ title: 'Vetralba', kinds: { Women: ['Nilde'], Places: ['la Vasca Muta'] } }]);
    expect(prompts[0]).toContain('Nomi corti.');
    // A hidden page's title is not told, nor why a name was left out
    expect(prompts[0]).not.toContain('Gilda');
    expect(namesView()).toMatchObject({ world: null, older: false });
    put(at('world', 'raw/world-bible.md'), bible('### Vetralba\n- Nomi lunghi.'));
    expect(namesView().older).toBe(true);
  });

  it('needs the rules first: the template’s examples are not rules', async () => {
    put(at('world', 'raw/world-bible.md'), bible('- (e.g. dwarven names use hard consonants)'));
    await expect(fillNames(model([]))).rejects.toThrow('Write the naming conventions first');
    expect(prompts).toEqual([]);
  });

  it('keeps what was saved while the AI was writing', async () => {
    const slow = { ...model([]), proposeNames: async () => (put(at('world', 'output/names.md'), '# Names\n\n## Elfi\n\n### Women\n- Ysolde\n'), [idea('Elfi', { women: ['Aelwyn'] })]) } as unknown as StudioModel;
    await fillNames(slow);
    expect(parseNames(read(at('world', 'output/names.md')))[0].kinds.Women).toEqual(['Ysolde', 'Aelwyn']);
  });

  it('stays of the world where the request began, when another is opened meanwhile', async () => {
    await createWorld('Altrove', async () => makeTemplateArchive());
    open('world');
    const { vault } = namesView();
    const elsewhere = () => openVault({ world: 'altrove', campaign: null });
    const turning = { ...model([]), proposeNames: async () => (elsewhere(), [idea('V', { women: ['Gilda Morra', 'Lia'] })]) } as unknown as StudioModel;
    const filled = await fillNames(turning, vault);
    expect(filled).toMatchObject({ added: 1, vault, groups: [{ title: 'V', kinds: { Women: ['Lia'] } }] });
    expect(read(at('world', 'output/names.md'))).toContain('- Lia');
    expect(namesView()).toMatchObject({ text: '', groups: [] });
    expect(() => saveNames('# Names\n', '', vault)).toThrow('Another campaign was opened meanwhile');
    open('world');
    await expect(askNames(turning, { request: 'x', group: '', kind: '', before: [] }, vault)).resolves.toEqual(['Lia']);
  });

  it('leaves out a page with no heading, and takes a name however the DM wrote it', () => {
    put(at('world', 'wiki/characters/npcs/nilde-sardi.md'), 'Una fornaia.\n');
    const long = `Aldo ${'x'.repeat(90)}`;
    saveNames(`## V\n### Women\n- Nilde Sardi\n- [[Lia]]\n- ${long}\n- Rina\n`, '');
    expect(namesView().groups[0].kinds.Women).toEqual(['[[Lia]]', long, 'Rina']);
    for (const name of ['[[Lia]]', long]) markUsed(name);
    expect(namesView().groups[0].kinds.Women).toEqual(['Rina']);
  });

  it('asks nothing of the AI when its notes are damaged', async () => {
    put(at('world', '.dm-second-brain/names.json'), '{');
    await expect(fillNames(model([idea('V', { women: ['Lia'] })]))).rejects.toThrow("can't be read");
    expect(prompts).toEqual([]);
  });

  it('is not saved over a newer one', () => {
    saveNames('# Names\n', '');
    expect(() => saveNames('# Other\n', '')).toThrow('The names changed meanwhile');
    expect(read(at('world', 'output/names.md'))).toBe('# Names\n');
  });

  describe('in a campaign of the world', () => {
    beforeEach(async () => {
      put(at('world', 'output/names.md'), '# Names\n\n## Vetralba\n\n### Women\n- Nilde\n- Rina\n- Gilda Morra\n\n### Districts\n- le Vasche\n- il Salto\n');
      await createCampaign('Le brume', async () => makeTemplateArchive(), { world: 'valdombra' });
      open('le-brume');
    });

    it('is read there, without what is taken, and never written', async () => {
      expect(namesView()).toEqual({ groups: [{ title: 'Vetralba', kinds: { Women: ['Nilde', 'Rina'], Districts: ['le Vasche', 'il Salto'] } }], world: 'valdombra', text: null, older: false, vault: expect.any(String) });
      const before = read(at('world', 'output/names.md'));
      markUsed('Nilde');
      put(at('le-brume', 'output/maps/abc-city.json'), JSON.stringify({ districts: [{ name: 'Le Vasche' }], gates: [] }));
      put(at('le-brume', 'output/maps/bad-city.json'), '{');
      expect(namesView().groups[0].kinds).toEqual({ Women: ['Rina'], Districts: ['il Salto'] });
      expect(read(at('world', 'output/names.md'))).toBe(before);
      expect(fs.existsSync(at('world', '.dm-second-brain/names.json'))).toBe(false);
      expect(() => saveNames('x', before)).toThrow('These names are the world’s');
      expect(() => fillNames(model([]))).toThrow('These names are the world’s');
      // Another group may still meet her
      open('world');
      expect(namesView().groups[0].kinds.Women).toContain('Nilde');
    });

    it('asks the AI for names made to measure, telling it no title and no plan', async () => {
      put(at('le-brume', 'output/session-01-plan.md'), '# Session 1 plan\n\n## Secrets and clues\n- [ ] Il conte è un vampiro');
      const names = await askNames(model([idea('Vetralba', { men: ['Gilda Morra', 'Tonio', 'Berto', 'tonio', 'Piero', 'Teo'] })]), { request: 'un oste losco', group: 'Vetralba', kind: 'Men', before: ['Berto'] });
      expect(names).toEqual(['Tonio', 'Piero', 'Teo']);
      expect(prompts[0]).toContain('un oste losco');
      expect(prompts[0]).not.toMatch(/Gilda|vampiro/);
      await expect(askNames(model([]), { request: ' ', group: '', kind: '', before: [] })).rejects.toThrow('Say who or what');
      await expect(askNames(model([idea('x', { men: ['Gilda Morra'] })]), { request: 'x', group: '', kind: '', before: [] })).rejects.toThrow('no new name');
    });

    it('gives the session and the editors the campaign’s language', async () => {
      expect(await (await sessionRoute()).json()).toEqual({ nextSessionNum: 1, language: 'it', vault: namesView().vault, title: 'Sessione 01 — Senza titolo' });
      expect(atlasView('dm').language).toBe('it');
      expect(atlasView('player')).not.toHaveProperty('language');
      put(at('le-brume', 'raw/world-bible.md'), '## Campaign\n- **Output language**: English\n');
      expect(await (await sessionRoute()).json()).toEqual({ nextSessionNum: 1, language: 'en', vault: namesView().vault, title: 'Session 01 — Untitled' });
    });

    it('answers the DM only', async () => {
      expect((await GET(new Request('http://x/api/names'))).status).toBe(404);
      expect((await GET(new Request('http://x/api/names?mode=player'))).status).toBe(404);
      expect((await GET(new Request('http://x/api/names?mode=dm'))).status).toBe(200);
      const { vault } = namesView();
      const post = (body: object, type = 'application/json') => POST(new Request('http://x/api/names', { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify({ vault, ...body }) }));
      expect((await post({ action: 'use', name: 'Nilde' })).status).toBe(404);
      expect((await post({ mode: 'dm', action: 'use', name: 'Nilde' }, 'text/plain')).status).toBe(415);
      expect((await post({ mode: 'dm', action: 'use', name: '' })).status).toBe(400);
      expect((await post({ mode: 'dm', action: 'use', name: 'Nilde' })).status).toBe(200);
      setStudioModel(model([idea('V', { women: ['Lia'] })]));
      // The page was showing another campaign
      for (const action of ['use', 'ask']) expect((await post({ mode: 'dm', action, name: 'Rina', request: 'x', vault: 'other' })).status, action).toBe(409);
      expect(await (await post({ mode: 'dm', action: 'ask', request: 'una fornaia' })).json()).toEqual({ names: ['Lia'] });
      setStudioModel(null);
    });
  });

  it('follows the campaign’s language, not the app’s', () => {
    expect(campaignLanguage()).toBe('it');
    for (const [said, language] of [['Italian', 'it'], ['italiano', 'it'], ['English', 'en'], ['', 'en'], ['Español', 'en']]) {
      put(at('world', 'raw/world-bible.md'), `## Campaign\n- **Output language**: ${said}\n`);
      expect(campaignLanguage(), said).toBe(language);
    }
  });
});

describe('names of rooms', () => {
  const names = (plan: { floors: { rooms: { name: string }[] }[] }) => plan.floors.flatMap(f => f.rooms.map(r => r.name));
  const tavern = { what: 'building', kind: 'tavern', craft: null, size: 'large' } as const;

  it('are in the campaign’s language, with the same map for the same seed', () => {
    const [en, it] = (['en', 'it'] as const).map(language => {
      const made = generate(tavern, 7, language);
      return made.map === 'building' ? made.plan : defaultInterior('house', 1);
    });
    expect(names(en)).toContain('Common room');
    expect(names(it)).toContain('Sala comune');
    const bare = (plan: typeof en) => JSON.stringify(plan, (key, value) => (key === 'name' ? undefined : value));
    expect(bare(it)).toBe(bare(en));
    expect(generate(tavern, 7)).toEqual({ map: 'building', plan: en });
    const house = defaultInterior('house', 1, 'it');
    expect(addRoom(house, house.floors[0].id, 'kitchen', 'it').floors[0].rooms.at(-1)!.name).toBe('Cucina');
    expect(names(addFloor(house, 'cellar', 'it'))).toContain('Cantina');
    for (const kind of ROOM_KINDS) expect(roomName(kind, 'it')).toBeTruthy();
  });
});

it('a name used goes on its own line of the notes', () => {
  expect(addName('', 'Nilde')).toBe('Nilde — \n');
  expect(addName('Entrano.', 'Nilde Sardi, detta «Crosta»')).toBe('Entrano.\nNilde Sardi, detta «Crosta» — \n');
});

it('some takes different ones, as many as there are', () => {
  expect(some(['a', 'b'], 3).sort()).toEqual(['a', 'b']);
  expect(new Set(some(['a', 'b', 'c', 'd'], 3)).size).toBe(3);
});
