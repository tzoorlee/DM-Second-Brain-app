import type { CityPlan } from './city/plan';
import { plainName } from './dungeon/check';
import { bare, names, roomLines } from './dungeon/lines';
import { DungeonPlan, DungeonPlay, roomsOf } from './dungeon/plan';
import type { InteriorPlan } from './interior/plan';
import { splitDmSecrets } from './secrets';

// Map and page: where a drawn map and the pages of its place say different things. For the DM
// only; nothing here changes a map. No Node imports.

// A page of the place, or of a place inside it
export interface PageText {
  title: string;
  body: string;
  // Players know the page. One they don't is secret all through.
  known: boolean;
}

// A name on the map
export interface MapItem {
  id: string;
  name: string;
  // Kept from players by the map
  secret: boolean;
  // Players see it, or its name
  seen: boolean;
  // The AI put it there without the page saying so
  guess: boolean;
  // One change to it can show it, or hide it
  fix: boolean;
}

// told: the page tells players of it, the map hides it. shown: players see it, only the secrets
// name it. absent: the page never names it. missing: the page names it, the map lacks it.
export type FindingKind = 'told' | 'shown' | 'absent' | 'missing';

export interface Finding {
  // The same as long as the page doesn't change on that point
  key: string;
  kind: FindingKind;
  // What it is on the map; null for what is missing
  item: string | null;
  name: string;
  // What the page says of it
  quote: string | null;
  // Why it matters, from the AI
  why?: string;
  guess: boolean;
  fix: boolean;
}

// A room with its own page is shown or hidden with that page
export const interiorItems = (plan: InteriorPlan): MapItem[] =>
  plan.floors.flatMap(f => f.rooms.filter(r => r.page === null).map(r => {
    const secret = f.secret || r.secret;
    return { id: r.id, name: r.name, secret, seen: !secret, guess: r.guess, fix: !f.secret };
  }));

// Players see a room once the party explores it: only a secret one can be at odds with the page,
// as long as the party hasn't found it
export function dungeonItems(plan: DungeonPlan, play: DungeonPlay): MapItem[] {
  const known = new Set([...play.explored, ...play.known, ...play.found]);
  return roomsOf(plan).filter(r => r.page === null).map(r => {
    const hidden = plan.levels.find(l => l.id === r.level)!.secret;
    const secret = hidden || r.secret;
    return { id: r.id, name: r.name, secret: secret && !known.has(r.id), seen: false, guess: r.guess, fix: !hidden };
  });
}

// Everybody sees a district or a gate, with its name only when the DM said so
export const cityItems = (plan: CityPlan): MapItem[] =>
  [...(plan.size === 'castle' ? [] : plan.districts), ...plan.gates].map(d => ({ id: d.id, name: d.name, secret: false, seen: d.known, guess: d.guess, fix: true }));

// A short mark of a text, the same on every machine
function mark(text: string): string {
  let h = 5381;
  for (const c of text) h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

// places: titles of the wiki's places. A road named after where it goes needs no line of its own.
export function compare(items: MapItem[], texts: PageText[], places: string[] = []): Finding[] {
  const named = items.filter(i => i.name.trim());
  return named.flatMap((item): Finding[] => {
    const lines = texts.flatMap(t => roomLines(`${t.title}\n\n${t.body}`, named, item.id).map(l => ({ text: l.text, secret: l.secret || !t.known })));
    const told = lines.filter(l => !l.secret);
    const kind = !lines.length ? 'absent' : item.secret && told.length ? 'told' : item.seen && !told.length ? 'shown' : null;
    if (!kind || (kind === 'absent' && places.some(p => bare(p) && names(plainName(item.name), bare(p))))) return [];
    const about = kind === 'told' ? told : lines;
    const key = [kind, item.id, plainName(item.name), ...(about.length ? [mark(about.map(l => l.text).join('\n'))] : [])].join(':');
    return [{ key, kind, item: item.id, name: item.name, quote: about[0]?.text ?? null, guess: item.guess, fix: item.fix }];
  });
}

// As the DM reads it: without links, bold, bullets and line ends
export const readable = (text: string) =>
  text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();

const flat = (text: string) => plainName(readable(text).replace(/[’‘]/g, "'"));

export const publicText = (texts: PageText[]) => texts.filter(t => t.known).map(t => `${t.title}\n\n${splitDmSecrets(t.body).publicBody}`).join('\n\n');
export const wholeText = (texts: PageText[]) => texts.map(t => `${t.title}\n\n${t.body}`).join('\n\n');

// Whole words of the text, and enough of them to mean something
export function isQuoted(text: string, quote: string): boolean {
  const words = flat(quote).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return words.length >= 4 && names(flat(text), words);
}

export const missingKey = (name: string) => `missing:${plainName(name)}`;
