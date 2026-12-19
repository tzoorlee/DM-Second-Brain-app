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

// Files that hold no monster of their own: two of 5.1 with rules, and in 5.2.1 a garbled copy of
// the Red Dragon Wyrmling
const NOT_MONSTERS = ['monster statistics', 'customizing npcs', 'red dragons'];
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

// Numbers in letters, English and Italian: "twenty-one" is read as "twenty" and "one"
const VALUE = new Map<string, string>();
const IT_UNITS = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove'];
'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w, i) => VALUE.set(w, String(i + 2)));
'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => VALUE.set(w, String((i + 2) * 10)));
IT_UNITS.slice(2).forEach((w, i) => VALUE.set(w, String(i + 2)).set(`${w}cento`, String((i + 2) * 100)));
'dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove'.split(' ').forEach((w, i) => VALUE.set(w, String(i + 10)));
'venti trenta quaranta cinquanta sessanta settanta ottanta novanta'.split(' ').forEach((ten, i) =>
  IT_UNITS.forEach((unit, u) => VALUE.set((/^[uo]/.test(unit) ? ten.slice(0, -1) : ten) + unit, String((i + 2) * 10 + u))));
for (const [w, n] of [['hundred', '100'], ['cento', '100'], ['thousand', '1000'], ['mille', '1000'], ['dozen', '12'], ['dozens', '12'], ['dozzina', '12'], ['dozzine', '12']]) VALUE.set(w, n);

// What multiplies or divides
const PARTS: [RegExp, string][] = [
  [/^(?:raddoppi\p{L}*|doppi[oae]?|doubl\p{L}*|twice)$/u, 'x2'],
  [/^(?:tripl\p{L}*|thrice)$/u, 'x3'],
  [/^quadrupl\p{L}*$/u, 'x4'],
  [/^(?:dimezz\p{L}*|meta|mezz[oaie]|half|halv\p{L}*)$/u, '/2'],
];
const FRACTIONS = /\b(?:un terzo|due terzi|un quarto|tre quarti|(?:a|one) third|two thirds|(?:a|one) quarter|three quarters)\b/g;
// "in the middle", which is no number
const MIDDLE = /\b(?:in|nel|per) mezzo\b/g;
// Words that are also winds, sects and "you are": numbers only before something that is counted
const AMBIGUOUS = /^(?:venti|sette|sei)$/;
const COUNTED = /^(?:metr|pied|dann|round|turn|or[ae]$|minut|giorn|volt|creatur|bersagl|personagg|attacc|punt|pf$|dad|cas|livell|lup|feet|foot)/;

// Each number of a text: its value, and how it is written
function numbersIn(text: string, written: boolean): { value: string; as: string }[] {
  const found = (text.toLowerCase().match(/\d+d\d+|\d+\/\d+|\d+|[½⅓⅔¼¾]/g) ?? []).map(n => ({ value: n === '½' ? '/2' : n, as: n }));
  if (!written) return found;
  const plain = fold(text).replace(MIDDLE, ' ');
  for (const m of plain.match(FRACTIONS) ?? []) found.push({ value: m, as: m });
  const words = plain.split(/[^a-z]+/).filter(Boolean);
  words.forEach((w, i) => {
    if (AMBIGUOUS.test(w) && !COUNTED.test(words[i + 1] ?? '')) return;
    const value = VALUE.get(w) ?? PARTS.find(([what]) => what.test(w))?.[1];
    if (value) found.push({ value, as: w });
  });
  return found;
}

// The numbers of `text` that the block doesn't have, as they are written: what would change how
// strong a monster is. `written`: those in letters too.
export function newNumbers(text: string, block: string, written: boolean): string[] {
  const has = new Set(numbersIn(block, true).map(n => n.value));
  return [...new Set(numbersIn(text, written).filter(n => !has.has(n.value)).map(n => n.as))];
}
