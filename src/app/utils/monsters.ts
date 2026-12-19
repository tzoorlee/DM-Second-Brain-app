import fs from 'fs';
import path from 'path';
import { CampaignError } from './campaign-error';
import { languageOf, MAX_REQUEST, MAX_TEXT, placeNow, readIn, rulesIn, taken, type Place } from './names';
import { cleanName, fold, nameKey } from './names-format';
import { addMonster, cleanMonster, parseMonsters, type Monster } from './monsters-format';
import { type Block, newNumbers, readBlock } from './srd-monsters';
import type { StudioModel } from './studio-ai';
import { MONSTER_SYSTEM } from './studio-prompts';
import { writeFileAtomic } from './studio-steps';

// The monsters of the SRD the open vault holds, and those the DM made their own. Adapted at the
// table they stay in the campaign; in the World Studio they are the world's, and its campaigns
// read them. DM only: no ingest and no other AI conversation reads the file.

export const MONSTERS_FILE = 'output/monsters.md';
// Where each edition keeps them, one file each
const FOLDERS = ['raw/srd/11_Monsters/Monsters_Each', 'raw/srd/13_Animals/Animals_Each', 'raw/srd/Monsters'];

// One of the DM's. inWorld: it comes from the world of the open campaign.
export type OwnMonster = Monster & { inWorld: boolean };

export interface MonstersView {
  srd: Omit<Block, 'text'>[];
  own: OwnMonster[];
  // The world of the open campaign, if it is in one
  world: string | null;
  // The file of the open vault
  text: string;
  // What the licence of the SRD asks to say
  attribution: string;
  // The open vault, sent back with every change
  vault: string;
}

function blocks(root: string): Block[] {
  const found = new Map<string, Block>();
  for (const folder of FOLDERS) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith('.md')) continue;
      const block = readBlock(fs.readFileSync(path.join(dir, file), 'utf-8'));
      if (block && !found.has(fold(block.name))) found.set(fold(block.name), block);
    }
  }
  return [...found.values()];
}

const attribution = (root: string) => readIn(root, 'raw/srd/ATTRIBUTION.md').split('\n').find(l => l.startsWith('This work includes')) ?? '';

const ownIn = (place: Place): OwnMonster[] => [
  ...parseMonsters(readIn(place.campaign, MONSTERS_FILE)).map(m => ({ ...m, inWorld: false })),
  ...(place.world === null ? [] : parseMonsters(readIn(place.owner, MONSTERS_FILE)).map(m => ({ ...m, inWorld: true }))),
];

export const monstersView = () => viewOf(placeNow());

const viewOf = (place: Place): MonstersView => ({
  srd: blocks(place.campaign).map(({ name, type, cr, sound }) => ({ name, type, cr, sound })),
  own: ownIn(place),
  world: place.world,
  text: readIn(place.campaign, MONSTERS_FILE),
  attribution: attribution(place.campaign),
  vault: place.id,
});

function findBlock(place: Place, name: string): Block {
  const block = blocks(place.campaign).find(b => fold(b.name) === fold(name));
  if (!block) throw new CampaignError(`There is no monster "${name.slice(0, 80)}" in this SRD.`, 404);
  return block;
}
export const blockOf = (name: string, vault?: string): Block => findBlock(placeNow(vault), name);

function soundBlock(place: Place, name: string): Block {
  const block = findBlock(place, name);
  if (!block.sound) throw new CampaignError('This stat block is damaged in the SRD file: it can’t be adapted.', 409);
  return block;
}

// `base` is the file as the DM opened it: monsters added meanwhile are never lost
export function saveMonsters(text: string, base: string, vault?: string): MonstersView {
  const place = placeNow(vault);
  if (text.length > MAX_TEXT) throw new CampaignError('The list of monsters is too long.', 400);
  if (readIn(place.campaign, MONSTERS_FILE) !== base) throw new CampaignError('The monsters changed meanwhile: reload the page.', 409);
  writeFileAtomic(path.join(place.campaign, MONSTERS_FILE), text);
  return viewOf(place);
}

export function keepMonster(monster: Monster, vault?: string): MonstersView {
  const place = placeNow(vault);
  const clean = cleanMonster(monster);
  if (!clean) throw new CampaignError('Send the monster to keep.', 400);
  const block = soundBlock(place, clean.from);
  if (ownIn(place).some(m => fold(m.name) === fold(clean.name))) throw new CampaignError('There is already a monster with this name.', 409);
  const text = addMonster(readIn(place.campaign, MONSTERS_FILE), { ...clean, from: block.name });
  if (text.length > MAX_TEXT) throw new CampaignError('The list of monsters is too long.', 400);
  // After a code fence left open nothing is read
  if (!parseMonsters(text).some(m => m.name === clean.name)) throw new CampaignError(`${MONSTERS_FILE} has a code fence (\`\`\`) left open: close it, then keep the monster.`, 409);
  writeFileAtomic(path.join(place.campaign, MONSTERS_FILE), text);
  return viewOf(place);
}

// What the model answers
export interface MonsterIdea {
  names: string[];
  looks: string;
  behaviour: string;
  trait: string;
}

const READ = ['Naming Conventions', 'Tone and Atmosphere', 'Things that do NOT exist in this world', 'Style notes for the agent'];

// The monster as it is in this world; not saved until the DM keeps it. `before`: those it just gave.
export async function adaptMonster(model: StudioModel, input: { name: string; request: string; before: string[] }, vault?: string): Promise<Monster> {
  const place = placeNow(vault);
  const root = place.owner;
  const block = soundBlock(place, input.name);
  // Read before the AI is paid: a damaged file stops here
  const gone = taken(place);
  for (const m of ownIn(place)) gone.add(nameKey(m.name));
  gone.add(nameKey(block.name));
  // Each begins with its name
  for (const b of input.before) gone.add(nameKey(b.split(':')[0]));
  const request = input.request.trim().slice(0, MAX_REQUEST);
  const before = input.before.slice(-20).map(b => b.slice(0, 1000));
  const prompt = [
    `# Output language\n${languageOf(root)}`,
    ...READ.map(h => [h, rulesIn(root, h)]).filter(([, text]) => text).map(([h, text]) => `# ${h}\n${text}`),
    `# Stat block: ${block.name}\n${block.text}`,
    before.length > 0 && `# Already given for it: give something else\n${before.join('\n')}`,
    request && `# The DM asks for\n${request}`,
    'Looks, behaviour and trait come from this monster and this world: none is one of the examples in the style notes, nor a variation of one.',
  ].filter(Boolean).join('\n\n');

  let wrong = '';
  for (let tries = 0; tries < 2; tries++) {
    const idea = await model.proposeMonster(MONSTER_SYSTEM, wrong ? `${prompt}\n\n# Your last answer was refused\n${wrong}` : prompt);
    const name = idea.names.map(cleanName).find(n => nameKey(n) && !gone.has(nameKey(n)));
    const monster = name ? cleanMonster({ name, from: block.name, looks: idea.looks, behaviour: idea.behaviour, trait: idea.trait }) : null;
    // How many horns it has changes nothing; a number in digits, or one in the trait, does
    const numbers = [...newNumbers(`${idea.looks} ${idea.behaviour}`, block.text, false), ...newNumbers(idea.trait, block.text, true)];
    if (monster && !numbers.length) return monster;
    wrong = monster ? `It has numbers that the stat block does not have: ${numbers.join(', ')}. Say it with no numbers.` : 'Something was missing or too long, or every name is already taken: give other names.';
  }
  throw new CampaignError('The AI gave no monster that keeps the numbers of the SRD: try again.', 502);
}
