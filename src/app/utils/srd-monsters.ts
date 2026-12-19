// The stat blocks of the SRD, in the Markdown of both editions: what the search and the filters
// need of them, and whether they can be trusted. Pure functions.

import { fold } from './names-format';

// In the order of the books; "Swarm" for the swarms, whatever they are made of
export const MONSTER_TYPES = ['Aberration', 'Beast', 'Celestial', 'Construct', 'Dragon', 'Elemental', 'Fey', 'Fiend', 'Giant', 'Humanoid', 'Monstrosity', 'Ooze', 'Plant', 'Swarm', 'Undead'] as const;
export type MonsterType = (typeof MONSTER_TYPES)[number];

export interface Block {
  // Without the note of the 5.1 files: "Ghast (Ghoul)" is "Ghast"
  name: string;
  type: MonsterType | null;
  cr: string | null;
  // Some files are damaged at the source: one monster's lines are in another's file, so a block
  // may have two armor classes, or none. Only with exactly one of each thing is it a monster.
  sound: boolean;
  // What is under its heading
  text: string;
}

// Files of the 5.1 folder that hold no monster
const NOT_MONSTERS = ['monster statistics', 'customizing npcs'];
const SIZE = '(?:Tiny|Small|Medium|Large|Huge|Gargantuan)';
const TYPE = new RegExp(`^\\*(${SIZE}\\b[^*\\n]*)\\*[ \\t]*$`, 'gim');

export function readBlock(file: string): Block | null {
  const source = file.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const heading = /^#{1,6}[ \t]+(\S.*)$/m.exec(source);
  if (!heading) return null;
  const name = heading[1].replace(/\([^()]*\)\s*$/, '').trim();
  if (!name || NOT_MONSTERS.includes(fold(name))) return null;
  const text = source.slice(heading.index + heading[0].length).trim();
  const found = (what: RegExp) => [...text.matchAll(what)].map(m => m[1]);
  const types = found(TYPE);
  const crs = found(/\*\*(?:CR|Challenge)\*\*\s*(\d+(?:\/\d+)?)/g);
  const sound = [types, crs, found(/\*\*(?:AC|Armor Class)\*\*\s*(\d+)/g), found(/\*\*(?:HP|Hit Points)\*\*\s*(\d+)/g)].every(list => list.length === 1);
  const said = fold(types[0] ?? '').split(',')[0];
  const type = sound ? (said.includes('swarm') ? 'Swarm' : (MONSTER_TYPES.find(t => new RegExp(`\\b${t}\\b`, 'i').test(said)) ?? null)) : null;
  return { name, type, cr: sound ? crs[0] : null, sound, text };
}

// "1/4" is 0.25
export const crValue = (cr: string) => {
  const [n, d] = cr.split('/').map(Number);
  return d ? n / d : n;
};

const WORDS: Record<string, string[]> = {
  2: ['two', 'due'], 3: ['three', 'tre'], 4: ['four', 'quattro'], 5: ['five', 'cinque'], 6: ['six', 'sei'], 7: ['seven', 'sette'], 8: ['eight', 'otto'], 9: ['nine', 'nove'], 10: ['ten', 'dieci'],
  11: ['eleven', 'undici'], 12: ['twelve', 'dodici'], 13: ['thirteen', 'tredici'], 14: ['fourteen', 'quattordici'], 15: ['fifteen', 'quindici'], 16: ['sixteen', 'sedici'],
  17: ['seventeen', 'diciassette'], 18: ['eighteen', 'diciotto'], 19: ['nineteen', 'diciannove'], 20: ['twenty', 'venti'], 30: ['thirty', 'trenta'], 40: ['forty', 'quaranta'], 50: ['fifty', 'cinquanta'],
  60: ['sixty', 'sessanta'], 100: ['hundred', 'cento'],
  double: ['double', 'doubles', 'doubled', 'twice', 'doppio', 'doppia', 'doppi', 'doppie', 'raddoppia', 'raddoppiano', 'raddoppiato', 'raddoppiati'],
  triple: ['triple', 'triples', 'tripled', 'thrice', 'triplo', 'tripla', 'triplica', 'triplicano'],
  half: ['half', 'halves', 'halved', 'meta', 'dimezza', 'dimezzano', 'dimezzato', 'dimezzati'],
};
const VALUE = new Map(Object.entries(WORDS).flatMap(([value, words]) => words.map(w => [w, value] as const)));

const digits = (text: string) => text.toLowerCase().match(/\d+d\d+|\d+\/\d+|\d+/g) ?? [];
const words = (text: string) => fold(text).split(/[^a-z]+/).flatMap(w => VALUE.get(w) ?? []);

// The numbers of `text` that the block doesn't have: what would change how strong a monster is.
// `written`: those in letters too.
export function newNumbers(text: string, block: string, written: boolean): string[] {
  const has = new Set([...digits(block), ...words(block)]);
  return [...new Set([...digits(text), ...(written ? words(text) : [])])].filter(n => !has.has(n));
}
