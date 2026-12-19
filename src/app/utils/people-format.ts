// output/people.md, the stock of people ready to play: the groups and kinds of output/names.md,
// and under each person, who has no name, what they look like, how they act and what they want.
// The kinds and the labels are a file format, in English. Pure functions; whatever else the DM
// writes in the file is kept as it is.

import { addItems, cleanTitle, fold, MAX_NAME, oneLine, readLines } from './names-format';

export const PERSON_KINDS = ['Women', 'Men', 'Anyone'] as const;
export type PersonKind = (typeof PERSON_KINDS)[number];
export const isPersonKind = (value: unknown): value is PersonKind => PERSON_KINDS.includes(value as PersonKind);

export interface Person {
  who: string;
  looks: string;
  manner: string;
  wants: string;
}
export type PeopleGroup = { title: string; kinds: Partial<Record<PersonKind, Person[]>> };

const LABELS = { looks: 'Looks', manner: 'Manner', wants: 'Wants' } as const;
type Label = keyof typeof LABELS;
const MAX_LINE = 240;

// A corrected person is another one, so it is offered again
export const personKey = (p: Person) => [p.who, p.looks, p.manner, p.wants].map(fold).join('|');

export const plain = (s: string) => oneLine(s.replace(/\[\[|\]\]|[*_`]/g, ''));
// One line from the AI, made safe for the file. Now and then it ends with a brace of its JSON, a tag or empty brackets.
export const cleanLine = (s: string) => plain(s).replace(/^(?:[-*#>]+\s+)+/, '').replace(/(?:\s*(?:\}|<\/?[a-z]+\s*\/?>|\(\s*\)|\[\s*\]))+$/i, '');
// A person from the AI. null when something is missing.
export function cleanPerson(idea: Person): Person | null {
  const line = cleanLine;
  const person = { who: line(idea.who), looks: line(idea.looks), manner: line(idea.manner), wants: line(idea.wants) };
  if (!Object.values(person).every(Boolean) || person.who.length > MAX_NAME) return null;
  return Object.values(person).some(s => s.length > MAX_LINE) ? null : person;
}

// Under a person: "  - Looks: …"
function labelled(line: string): [Label, string] | null {
  const found = /^\s+(?:[-*+]\s+)?[*_]*(looks|manner|wants)[*_]*\s*:(.*)$/i.exec(line);
  return found && [found[1].toLowerCase() as Label, plain(found[2])];
}

// Someone with none of the three labels is not a person to play yet: left out
export function parsePeople(text: string): PeopleGroup[] {
  const lines = text.split(/\r?\n/);
  const groups: PeopleGroup[] = [];
  let person: Person | null = null;
  readLines(lines).forEach(({ group, kind, name }, i) => {
    if (!group || !isPersonKind(kind)) {
      person = null;
      return;
    }
    if (name) {
      person = { who: plain(name), looks: '', manner: '', wants: '' };
      let found = groups.find(g => g.title === group);
      if (!found) groups.push((found = { title: group, kinds: {} }));
      (found.kinds[kind] ??= []).push(person);
      return;
    }
    const said = labelled(lines[i]);
    if (person && said && !person[said[0]]) person[said[0]] = said[1];
  });
  return groups
    .map(g => ({ title: g.title, kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, list]) => [k, list.filter(p => p.who && (p.looks || p.manner || p.wants))]).filter(([, list]) => list.length)) }))
    .filter(g => Object.keys(g.kinds).length);
}

// Adds people at the end of their kind, leaving out those the file already has
export function addPeople(text: string, groups: PeopleGroup[]): { text: string; added: number } {
  const has = new Set(parsePeople(text).flatMap(g => Object.values(g.kinds).flat().map(personKey)));
  let added = 0;
  const fresh = groups.filter(g => cleanTitle(g.title)).map(g => ({
    title: g.title,
    kinds: Object.fromEntries(PERSON_KINDS.map(kind => [kind, (g.kinds[kind] ?? []).flatMap(idea => {
      const p = cleanPerson(idea);
      if (!p || has.has(personKey(p))) return [];
      has.add(personKey(p));
      added++;
      return [[`- **${p.who}**`, ...(Object.keys(LABELS) as Label[]).map(l => `  - ${LABELS[l]}: ${p[l]}`)]];
    })])),
  }));
  return { text: addItems(text, '# People', fresh), added };
}
