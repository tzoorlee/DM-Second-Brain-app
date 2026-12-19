import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../src/app/api/people/route';
import { createCampaign, createWorld, openVault } from '../src/app/utils/campaigns';
import { markUsed, namesView } from '../src/app/utils/names';
import { askPerson, fillPeople, markPersonUsed, type PeopleIdea, peopleView, savePeople } from '../src/app/utils/people';
import { addPeople, cleanPerson, parsePeople, type Person, personKey } from '../src/app/utils/people-format';
import { addPerson } from '../src/app/utils/session-notes';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeTempDir, makeTemplateArchive } from './helpers';

const person = (who: string, more: Partial<Person> = {}): Person => ({ who, looks: 'mani bruciate', manner: 'conta le monete', wants: 'vendere la locanda', ...more });
const FILE = `# People

Una nota mia.

## Genti delle Marche (umani)

### Women

- **locandiera**
  - Looks: mani bruciate
  - Manner: conta le monete
  - Wants: vendere la locanda
  - piace a Fabio
- tessitrice
  * **Looks**: cieca: da un occhio

### Places

- la Vasca Muta
  - Looks: non è una persona

### Men

- solo un mestiere
`;

describe('the file of people', () => {
  it('is read, with whatever the DM writes around', () => {
    expect(parsePeople(FILE)).toEqual([
      { title: 'Genti delle Marche (umani)', kinds: { Women: [person('locandiera'), { who: 'tessitrice', looks: 'cieca: da un occhio', manner: '', wants: '' }] } },
    ]);
    expect(parsePeople('')).toEqual([]);
    expect(parsePeople('  - Looks: nessuno')).toEqual([]);
    expect(parsePeople(FILE.replace(/\n/g, '\r\n'))).toEqual(parsePeople(FILE));
  });

  it('gets new people without losing or moving a line', () => {
    const { text, added } = addPeople(FILE, [
      { title: 'genti delle marche (umani)', kinds: { Women: [person('Locandiera'), person('fornaia')], Men: [person('pastore')] } },
      { title: 'Nani', kinds: { Anyone: [person('fabbro')] } },
    ]);
    expect(added).toBe(3);
    const kept = text.split('\n');
    let at = -1;
    for (const line of FILE.split('\n').filter(Boolean)) expect((at = kept.indexOf(line, at + 1)), line).toBeGreaterThan(-1);
    expect(parsePeople(text).map(g => [g.title, Object.entries(g.kinds).map(([k, list]) => [k, list.map(p => p.who)])])).toEqual([
      ['Genti delle Marche (umani)', [['Women', ['locandiera', 'tessitrice', 'fornaia']], ['Men', ['pastore']]]],
      ['Nani', [['Anyone', ['fabbro']]]],
    ]);
  });

  it('goes as far in as the list of the DM', () => {
    const list = '## Nani\n\n### Men\n\n  - fabbro\n    - Looks: alto\n';
    const { text } = addPeople(list, [{ title: 'Nani', kinds: { Men: [person('oste')] } }]);
    expect(text.startsWith(list)).toBe(true);
    expect(parsePeople(text)[0].kinds.Men?.map(p => p.who)).toEqual(['fabbro', 'oste']);
    expect(addPeople(text, [{ title: 'Nani', kinds: { Men: [person('oste')] } }]).added).toBe(0);
  });

  it('starts from nothing, and keeps what the AI writes on its lines', () => {
    expect(addPeople('', [{ title: 'Nani', kinds: { Men: [person('fabbro')] } }]).text)
      .toBe('# People\n\n## Nani\n\n### Men\n\n- **fabbro**\n  - Looks: mani bruciate\n  - Manner: conta le monete\n  - Wants: vendere la locanda\n');
    expect(cleanPerson(person('- **[[fabbro]]**\n## Secrets'))).toEqual(person('fabbro ## Secrets'));
    expect(cleanPerson(person('fabbro', { wants: ' ' }))).toBeNull();
    expect(cleanPerson(person('x'.repeat(81)))).toBeNull();
    expect(cleanPerson(person('fabbro', { looks: 'x'.repeat(241) }))).toBeNull();
    const spaces = ' '.repeat(100_000);
    const start = performance.now();
    parsePeople(`## A\n### Women\n- a\n${spaces}-${spaces}looks${spaces}x\n  ${'*'.repeat(100_000)}looks`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('a person in the notes', () => {
  it('keeps what they want apart, in the campaign’s language', () => {
    expect(addPerson('Arrivano.', person('locandiera', { manner: 'conta le monete.' }), 'Gilda Morra', 'it'))
      .toBe('Arrivano.\nGilda Morra, locandiera — mani bruciate; conta le monete.\nI PG non lo sanno: Gilda Morra vuole vendere la locanda.\n');
    expect(addPerson('', person('innkeeper', { looks: '', manner: '', wants: 'to sell the inn' }), '')).toBe("Innkeeper\nThe PCs don't know: wants to sell the inn.\n");
    expect(addPerson('', person('innkeeper', { wants: '' }), 'Ann')).toBe('Ann, innkeeper — mani bruciate; conta le monete.\n');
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
const BIBLE = `# World Bible

## Campaign
- **Output language**: Italiano

## Tone and Atmosphere
- Cenere.

## Lore Pillars (immutable truths)
- Il re è morto.

## Naming Conventions
- Nomi corti.

## Basic Geography
- Il monte non è spento.

## Things that do NOT exist in this world
- Draghi.

## Style notes for the agent
- Ogni PNG ha perso qualcosa.
`;

let prompts: string[];
const idea = (title: string, kinds: Partial<PeopleIdea>): PeopleIdea => ({ title, women: [], men: [], anyone: [], ...kinds });
const model = (ideas: PeopleIdea[], asked: Person & { names: string[] } = { ...person('oste'), names: ['Lia'] }) =>
  ({
    name: 'fake', available: async () => true,
    proposePeople: async (_: string, prompt: string) => (prompts.push(prompt), ideas),
    proposePerson: async (_: string, prompt: string) => (prompts.push(prompt), asked),
  }) as unknown as StudioModel;
const STOCK = addPeople('', [{ title: 'Marche', kinds: { Women: [person('locandiera'), person('fornaia')] } }]).text;

describe('the stock of people', () => {
  beforeEach(async () => {
    prompts = [];
    dir = makeTempDir();
    process.env.CAMPAIGNS_DIR = dir;
    await createWorld('Valdombra', async () => makeTemplateArchive());
    put(at('world', 'raw/world-bible.md'), BIBLE);
    put(at('world', 'output/names.md'), '# Names\n\n## Marche\n\n### Women\n- Nilde\n- Rina\n\n## Luoghi\n\n### Places\n- la Vasca\n');
    put(at('world', 'wiki/characters/npcs/gilda.md'), '---\ntype: npc\npg_known: false\n---\n\n# Gilda Morra\n');
    put(at('world', 'wiki/log.md'), '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');
  });

  it('is filled by the AI, which is told no secret', async () => {
    const found = await fillPeople(model([idea('Marche', { women: [person('locandiera'), person('LOCANDIERA'), person('fornaia', { looks: '' })] })]));
    expect(found).toMatchObject({ added: 1, world: null, older: false });
    expect(parsePeople(read(at('world', 'output/people.md')))).toEqual([{ title: 'Marche', kinds: { Women: [person('locandiera')] } }]);
    for (const told of ['Nomi corti.', 'Cenere.', 'Draghi.', 'Ogni PNG ha perso qualcosa.', 'Marche: Women']) expect(prompts[0]).toContain(told);
    expect(prompts[0]).not.toMatch(/Gilda|non è spento|re è morto|Luoghi/);
    put(at('world', 'raw/world-bible.md'), BIBLE.replace('Cenere.', 'Neve.'));
    expect(peopleView().older).toBe(true);
    await expect(fillPeople(model([]))).rejects.toThrow('no new person');
  });

  it('needs the conventions, and stops before the AI when its notes are damaged', async () => {
    put(at('world', '.dm-second-brain/people.json'), '{');
    await expect(fillPeople(model([]))).rejects.toThrow("can't be read");
    put(at('world', 'raw/world-bible.md'), '## Naming Conventions\n- (e.g. short)\n');
    await expect(fillPeople(model([]))).rejects.toThrow('Write the naming conventions first');
    expect(prompts).toEqual([]);
    // The names don't need the people
    expect(namesView().groups).toHaveLength(2);
  });

  it('keeps what was saved while the AI was writing, in the world where it began', async () => {
    await createWorld('Altrove', async () => makeTemplateArchive());
    open('world');
    const { vault } = peopleView();
    const slow = { ...model([]), proposePeople: async () => {
      savePeople(STOCK, '', vault);
      openVault({ world: 'altrove', campaign: null });
      return [idea('Marche', { men: [person('pastore')] })];
    } } as unknown as StudioModel;
    expect(await fillPeople(slow, vault)).toMatchObject({ added: 1, vault });
    expect(parsePeople(read(at('world', 'output/people.md')))[0].kinds).toMatchObject({ Women: [{ who: 'locandiera' }, { who: 'fornaia' }], Men: [{ who: 'pastore' }] });
    expect(peopleView().groups).toEqual([]);
    expect(() => savePeople('x', '', vault)).toThrow('Another campaign was opened meanwhile');
  });

  it('is not saved over a newer one', () => {
    savePeople(STOCK, '');
    expect(() => savePeople('x', '')).toThrow('The people changed meanwhile');
  });

  describe('in a campaign of the world', () => {
    beforeEach(async () => {
      put(at('world', 'output/people.md'), STOCK);
      await createCampaign('Le brume', async () => makeTemplateArchive(), { world: 'valdombra' });
      open('le-brume');
    });

    it('is read there, without those already met, and never written', () => {
      markPersonUsed(personKey(person('locandiera')));
      expect(peopleView()).toEqual({ groups: [{ title: 'Marche', kinds: { Women: [person('fornaia')] } }], world: 'valdombra', text: null, older: false, vault: expect.any(String) });
      expect(read(at('world', 'output/people.md'))).toBe(STOCK);
      expect(fs.existsSync(at('world', '.dm-second-brain/people.json'))).toBe(false);
      expect(() => savePeople('x', STOCK)).toThrow('These people are the world’s');
      expect(() => fillPeople(model([]))).toThrow('These people are the world’s');
      // Another group may still meet her
      open('world');
      expect(peopleView().groups[0].kinds.Women).toHaveLength(2);
    });

    it('asks the AI for someone made to measure, with a name that is free', async () => {
      put(at('le-brume', 'output/session-01-plan.md'), '# Session 1 plan\n\n## Secrets and clues\n- [ ] Il conte è un vampiro');
      markUsed('Teo');
      const asked = { ...person('oste losco'), names: ['Gilda Morra', 'Teo', 'Berto', 'Piero'] };
      const input = { request: 'un oste losco', group: 'Marche', kind: 'Men', before: ['Berto'] };
      expect(await askPerson(model([], asked), input)).toEqual({ person: person('oste losco'), names: ['Piero'] });
      expect(prompts[0]).toContain('un oste losco');
      expect(prompts[0]).toContain('# Habits already taken: give another\nconta le monete');
      expect(prompts[0]).not.toMatch(/Gilda|vampiro|non è spento|re è morto/);
      expect((await askPerson(model([], { ...asked, names: ['Gilda Morra'] }), input)).names).toEqual([]);
      const asks = prompts.length;
      put(at('le-brume', '.dm-second-brain/names.json'), '{');
      await expect(askPerson(model([], asked), input)).rejects.toThrow("can't be read");
      expect(prompts).toHaveLength(asks);
      await expect(askPerson(model([]), { ...input, request: ' ' })).rejects.toThrow('Say who you need');
      fs.rmSync(at('le-brume', '.dm-second-brain/names.json'));
      await expect(askPerson(model([], { ...asked, who: '' }), input)).rejects.toThrow('no new person');
    });

    it('answers the DM only', async () => {
      expect((await GET(new Request('http://x/api/people'))).status).toBe(404);
      expect((await GET(new Request('http://x/api/people?mode=player'))).status).toBe(404);
      expect((await GET(new Request('http://x/api/people?mode=dm'))).status).toBe(200);
      const { vault } = peopleView();
      const post = (body: object, type = 'application/json') => POST(new Request('http://x/api/people', { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify({ vault, ...body }) }));
      const use = { mode: 'dm', action: 'use', person: personKey(person('fornaia')) };
      expect((await post({ ...use, mode: undefined })).status).toBe(404);
      expect((await post(use, 'text/plain')).status).toBe(415);
      expect((await post({ ...use, person: '' })).status).toBe(400);
      expect((await post(use)).status).toBe(200);
      setStudioModel(model([]));
      for (const action of ['use', 'ask', 'fill', 'save']) expect((await post({ ...use, action, request: 'x', text: 'x', base: STOCK, vault: 'other' })).status, action).toBe(409);
      expect(await (await post({ mode: 'dm', action: 'ask', request: 'un oste' })).json()).toEqual({ person: person('oste'), names: ['Lia'] });
      setStudioModel(null);
    });
  });
});
