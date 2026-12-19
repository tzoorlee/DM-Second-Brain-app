import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../src/app/api/monsters/route';
import { createCampaign, createWorld, openVault } from '../src/app/utils/campaigns';
import { italianName, searchable } from '../src/app/utils/monster-names';
import { adaptMonster, blockOf, keepMonster, type MonsterIdea, monstersView, saveMonsters } from '../src/app/utils/monsters';
import { addMonster, cleanMonster, type Monster, parseMonsters } from '../src/app/utils/monsters-format';
import { addMonsterNote } from '../src/app/utils/session-notes';
import { crValue, newNumbers, readBlock } from '../src/app/utils/srd-monsters';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeTempDir, makeTemplateArchive } from './helpers';

const FACTS = '*Large Monstrosity, Neutral Evil*\n\n**AC** 13 **Initiative** +1 (11)\n\n**HP** 75 (10d10 + 20)\n\n**Senses** Passive Perception 15 **Languages** Common **CR** 3 (XP 700; PB +2)\n';
const HOUND = `# Frost Hound\n\n${FACTS}\n## Actions\n\n***Breath (Recharge 5-6).*** Two creatures. *Failure:* 18 (4d8) Cold damage. *Success:* Half damage.\n`;
const OLD = '### Ghast (Ghoul)\n\n*Medium undead, chaotic evil*\n\n**Armor Class** 13 (natural armor)\n\n**Hit Points** 36 (8d8)\n\n**Challenge** 1/4 (50 XP)\n';

describe('a stat block', () => {
  it('is read in both editions', () => {
    expect(readBlock(HOUND)).toMatchObject({ name: 'Frost Hound', type: 'Monstrosity', cr: '3', sound: true, text: expect.stringMatching(/^\*Large/) });
    expect(readBlock(OLD.replace(/\n/g, '\r\n'))).toMatchObject({ name: 'Ghast', type: 'Undead', cr: '1/4', sound: true });
    expect(readBlock(HOUND.replace('Large Monstrosity', 'Medium Swarm of Tiny Beasts'))?.type).toBe('Swarm');
    expect(readBlock('# Monster Statistics\n\nText')).toBeNull();
    expect(readBlock('no heading')).toBeNull();
    expect(['1/8', '1/2', '3'].map(crValue)).toEqual([0.125, 0.5, 3]);
  });

  it('is damaged when it lacks a line or holds another monster’s', () => {
    for (const bad of ['# Winter Wolf\n', HOUND.replace('**HP** 75 (10d10 + 20)', ''), HOUND.replace('*Large Monstrosity, Neutral Evil*', ''), `${HOUND}\n${FACTS}`]) {
      expect(readBlock(bad)).toMatchObject({ type: null, cr: null, sound: false });
    }
  });

  it('is found by its Italian name', () => {
    expect(italianName('Winter Wolf')).toBe('Lupo invernale');
    expect(italianName('Kraken')).toBeNull();
    expect(searchable('Merfolk')).toContain('sirena');
    expect(searchable("Will-o'-Wisp")).toContain('fuoco fatuo');
  });
});

describe('the numbers of an answer', () => {
  const block = readBlock(HOUND)!.text;
  it('are those of the block, or the answer is refused', () => {
    for (const good of ['Il soffio è cenere: danni da fuoco.', '18 (4d8) danni da fuoco, metà se riesce', 'colpisce due creature', 'Fire instead of cold; two creatures; half on a success', 'una volta sola', 'si mette in mezzo alla strada', 'un tremore']) expect(newNumbers(good, block, true), good).toEqual([]);
    expect(newNumbers('2d6 danni', block, true)).toEqual(['2d6']);
    expect(newNumbers('CD 14, entro 9 metri', block, true)).toEqual(['14', '9']);
    expect(newNumbers('danni raddoppiati per sette round', block, true)).toEqual(['raddoppiati', 'sette']);
    expect(newNumbers('thirty feet', block, true)).toEqual(['thirty']);
    expect(newNumbers('ha tre code', block, false)).toEqual([]);
    const wolf = readBlock(HOUND.replace(/Two creatures|Half damage/g, 'A creature'))!.text;
    for (const bad of ['velocità dimezzata', 'distanza raddoppiata', 'può dimezzare i danni', 'mezza velocità', 'un terzo dei danni', '½ danni', 'i danni quadruplicano', 'ventuno danni', 'novanta metri', 'ventiquattro ore', 'duecento danni', 'una dozzina di topi', 'halving its speed', 'doubling the damage', 'ninety feet', 'entro sette metri', 'ventotto piedi']) expect(newNumbers(bad, wolf, true), bad).toHaveLength(1);
    for (const good of ['richiama venti gelidi', 'le sette dei cultisti', 'se sei ferito', 'in mezzo al branco', 'un terreno', 'il quarto di luna']) expect(newNumbers(good, wolf, true), good).toEqual([]);
  });
});

const ash: Monster = { name: 'lupo di cenere', from: 'Frost Hound', looks: 'pelo grigio', behaviour: 'segue il calore', trait: 'il soffio è cenere rovente' };
describe('the file of monsters', () => {
  it('is read with whatever the DM writes around, and added to without moving a line', () => {
    const mine = '# Monsters\n\nUna nota.\n\n## **Talpa** ##\n\n* **From**: Frost Hound\n* Behavior: scava\n  - nota: 3 metri\n\n### Altro\n\n## Senza scheda\n\n- Looks: boh\n\n```\n## Finto\n- From: x\n```\n';
    expect(parseMonsters(mine)).toEqual([{ name: 'Talpa', from: 'Frost Hound', looks: '', behaviour: 'scava', trait: '' }]);
    const text = addMonster(mine, ash);
    expect(text.startsWith(mine.trimEnd())).toBe(true);
    expect(parseMonsters(text)[1]).toEqual(ash);
    expect(parseMonsters(addMonster('', ash))).toEqual([ash]);
    expect(addMonster('# Monsters\r\n', ash)).not.toMatch(/[^\r]\n/);
  });

  it('gets only clean lines', () => {
    for (const end of ['</br>', ' ( )', '}', ' []}']) expect(cleanMonster({ ...ash, trait: `${ash.trait}.${end}` })?.trait).toBe(`${ash.trait}.`);
    expect(cleanMonster({ ...ash, trait: 'teme il fuoco (vivo)' })?.trait).toBe('teme il fuoco (vivo)');
    expect(cleanMonster({ ...ash, name: '## [[lupo]] di\ncenere', looks: '- **pelo** grigio', trait: `${ash.trait}}` })).toEqual({ ...ash });
    expect(cleanMonster({ ...ash, trait: ' ' })).toBeNull();
    expect(cleanMonster({ ...ash, looks: 'x'.repeat(401) })).toBeNull();
  });
});

it('a monster in the notes keeps apart what the PCs don’t know, and has no numbers', () => {
  expect(addMonsterNote('Di notte.', 'Ghoul', null, 'it')).toBe('Di notte.\nGhoul (SRD).\n');
  expect(addMonsterNote('', 'Frost Hound', ash, 'it')).toBe('lupo di cenere (Frost Hound) — pelo grigio.\nI PG non lo sanno: lupo di cenere: segue il calore; il soffio è cenere rovente.\n');
  expect(addMonsterNote('', 'Frost Hound', { ...ash, looks: '', behaviour: '', trait: '' })).toBe('lupo di cenere (Frost Hound).\n');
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

let prompts: string[];
const idea = (more: Partial<MonsterIdea> = {}): MonsterIdea => ({ names: ['Gilda Morra', 'Frost Hound', 'lupo di cenere'], looks: 'pelo grigio', behaviour: 'segue il calore', trait: 'il soffio è cenere rovente', ...more });
const model = (...answers: MonsterIdea[]) =>
  ({ name: 'fake', available: async () => true, proposeMonster: async (_: string, prompt: string) => (prompts.push(prompt), answers.length > 1 ? answers.shift()! : answers[0]) }) as unknown as StudioModel;
const input = { name: 'frost hound', request: '', before: [] as string[] };

describe('the monsters of a world', () => {
  beforeEach(async () => {
    prompts = [];
    dir = makeTempDir();
    process.env.CAMPAIGNS_DIR = dir;
    await createWorld('Valdombra', async () => makeTemplateArchive());
    put(at('world', 'raw/world-bible.md'), '## Campaign\n- **Output language**: Italiano\n\n## Tone and Atmosphere\n- Cenere.\n\n## Lore Pillars (immutable truths)\n- Il re è morto.\n\n## Naming Conventions\n- Nomi corti.\n\n## Basic Geography\n- Il monte non è spento.\n\n## Things that do NOT exist in this world\n- Draghi.\n');
    put(at('world', 'raw/srd/11_Monsters/Monsters_Each/Frost_Hound.md'), HOUND);
    put(at('world', 'raw/srd/11_Monsters/Monsters_Each/Winter_Wolf.md'), '# Winter Wolf\n');
    put(at('world', 'raw/srd/13_Animals/Animals_Each/Ghast.md'), OLD);
    put(at('world', 'raw/srd/ATTRIBUTION.md'), '# Attribution\n\nThis work includes material.\n');
    put(at('world', 'wiki/characters/npcs/gilda.md'), '---\ntype: npc\npg_known: false\n---\n\n# Gilda Morra\n');
    put(at('world', 'wiki/log.md'), '# Log\n\n## [design] design — Valdombra (raw/worldbuilding/)\n');
  });

  it('are found, the damaged ones said so', () => {
    expect(monstersView()).toMatchObject({
      srd: [{ name: 'Frost Hound', type: 'Monstrosity', cr: '3', sound: true }, { name: 'Winter Wolf', sound: false }, { name: 'Ghast', cr: '1/4' }],
      own: [], world: null, text: '', attribution: 'This work includes material.',
    });
    expect(blockOf('FROST hound').text).toContain('Recharge 5-6');
    expect(() => blockOf('../../../world-bible')).toThrow('There is no monster');
  });

  it('are adapted by the AI, which is told no secret, and saved only when kept', async () => {
    const monster = await adaptMonster(model(idea()), { ...input, request: 'vive nella cenere', before: ['cane di brace'] });
    expect(monster).toEqual(ash);
    for (const told of ['Nomi corti.', 'Cenere.', 'Draghi.', 'Recharge 5-6', 'vive nella cenere', 'cane di brace']) expect(prompts[0]).toContain(told);
    expect(prompts[0]).not.toMatch(/Gilda|non è spento|re è morto/);
    expect(fs.existsSync(at('world', 'output/monsters.md'))).toBe(false);
    expect(keepMonster(monster).own).toEqual([{ ...ash, inWorld: false }]);
    expect(() => keepMonster({ ...monster, name: 'Lupo di Cenere' })).toThrow('already a monster');
    await expect(adaptMonster(model(idea()), input)).rejects.toThrow('keeps the numbers');
    await expect(adaptMonster(model(idea({ names: ['cane di brace'] })), { ...input, before: ['cane di brace: pelo; corre; morde'] })).rejects.toThrow('keeps the numbers');
    saveMonsters('```\naperto\n', read(at('world', 'output/monsters.md')));
    expect(() => keepMonster(monster)).toThrow('left open');
    expect(read(at('world', 'output/monsters.md'))).toBe('```\naperto\n');
  });

  it('keep the numbers of the SRD: an answer with its own is asked again once', async () => {
    const wrong = idea({ trait: 'il soffio fa 6d6 danni' });
    expect(await adaptMonster(model(wrong, idea()), input)).toEqual(ash);
    expect(prompts[1]).toContain('6d6');
    prompts = [];
    await expect(adaptMonster(model(wrong), input)).rejects.toThrow('keeps the numbers');
    expect(prompts).toHaveLength(2);
    prompts = [];
    await expect(adaptMonster(model(idea()), { ...input, name: 'Winter Wolf' })).rejects.toThrow('damaged');
    expect(() => keepMonster({ ...ash, from: 'Winter Wolf' })).toThrow('damaged');
    expect(prompts).toEqual([]);
  });

  it('are not saved over newer ones', () => {
    saveMonsters('# Mine\n', '');
    expect(() => saveMonsters('x', '')).toThrow('The monsters changed meanwhile');
  });

  describe('in a campaign of the world', () => {
    beforeEach(async () => {
      put(at('world', 'output/monsters.md'), addMonster('', { ...ash, name: 'talpa cieca' }));
      await createCampaign('Le brume', async () => makeTemplateArchive(), { world: 'valdombra' });
      open('le-brume');
    });

    it('are the world’s and its own, and the world is never written', async () => {
      const before = read(at('world', 'output/monsters.md'));
      expect(monstersView().srd).toHaveLength(3);
      keepMonster(await adaptMonster(model(idea()), input));
      expect(monstersView()).toMatchObject({ own: [{ name: 'lupo di cenere', inWorld: false }, { name: 'talpa cieca', inWorld: true }], world: 'valdombra' });
      expect(() => keepMonster({ ...ash, name: 'Talpa cieca' })).toThrow('already a monster');
      expect(read(at('world', 'output/monsters.md'))).toBe(before);
      open('world');
      expect(monstersView().own.map(m => m.name)).toEqual(['talpa cieca']);
    });

    it('answer the DM only, and never for another campaign', async () => {
      const get = (q: string) => GET(new Request(`http://x/api/monsters${q}`));
      expect((await get('')).status).toBe(404);
      expect((await get('?mode=player&name=Ghast')).status).toBe(404);
      const { vault } = await (await get('?mode=dm')).json();
      expect((await get(`?mode=dm&name=Ghast&vault=${vault}`)).status).toBe(200);
      expect((await get('?mode=dm&name=Ghast&vault=other')).status).toBe(409);
      const post = (body: object, type = 'application/json') => POST(new Request('http://x/api/monsters', { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify({ vault, ...body }) }));
      const keep = { mode: 'dm', action: 'keep', monster: ash };
      expect((await post({ ...keep, mode: undefined })).status).toBe(404);
      expect((await post(keep, 'text/plain')).status).toBe(415);
      expect((await post({ ...keep, monster: null })).status).toBe(400);
      setStudioModel(model(idea()));
      for (const action of ['keep', 'adapt', 'save']) expect((await post({ ...keep, action, name: 'Ghast', text: 'x', base: '', vault: 'other' })).status, action).toBe(409);
      expect(await (await post({ mode: 'dm', action: 'adapt', name: 'Frost Hound' })).json()).toEqual(ash);
      setStudioModel(null);
      expect((await post(keep)).status).toBe(200);
    });
  });
});
