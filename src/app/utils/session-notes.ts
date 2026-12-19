// The session notes kept in the browser until the recap is saved. Pure functions.

import type { CampaignLanguage } from './campaign-language';
import type { Monster } from './monsters-format';
import type { Person } from './people-format';

// Unsaved session notes survive a reload in this browser, each campaign's on their own
export const DRAFT_KEY = 'dm-second-brain:session-draft';
export const draftKey = (vault: string) => `${DRAFT_KEY}:${vault}`;

// The campaign's draft. Up to 0.38.0 there was one for all of them, which didn't say whose it
// was: the first campaign opened takes it, so that nothing written is lost.
export function takeDraft(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, vault: string): { title: string; notes: string } {
  const own = readDraft(store.getItem(draftKey(vault)));
  if (own.notes) return own;
  const old = store.getItem(DRAFT_KEY);
  if (old === null) return own;
  store.setItem(draftKey(vault), old);
  store.removeItem(DRAFT_KEY);
  return readDraft(old);
}

// The recap is the campaign's: the line is in its language
const REVEALED: Record<CampaignLanguage, string> = { en: 'Revealed', it: 'Rivelato' };
const revealedLine = (text: string, language: CampaignLanguage) => `- ${REVEALED[language]}: ${text}`;

// In either language: a draft may be older than the campaign's
const findRevealed = (lines: string[], text: string) => lines.findIndex(l => l === revealedLine(text, 'en') || l === revealedLine(text, 'it'));

// A clue ticked at the table goes into the recap, and from there into the wiki
export function addRevealed(notes: string, text: string, language: CampaignLanguage = 'en'): string {
  const line = revealedLine(text, language);
  if (findRevealed(notes.split('\n'), text) !== -1) return notes;
  return `${notes}${notes && !notes.endsWith('\n') ? '\n' : ''}${line}\n`;
}

// A line the DM has reworded stays
export function removeRevealed(notes: string, text: string): string {
  const lines = notes.split('\n');
  const at = findRevealed(lines, text);
  return at === -1 ? notes : lines.filter((_, i) => i !== at).join('\n');
}

// A name taken from the stock goes on a line of its own, for the DM to say who it is
export const addName = (notes: string, name: string) => `${notes}${notes && !notes.endsWith('\n') ? '\n' : ''}${name} — \n`;

const UNKNOWN: Record<CampaignLanguage, [string, string]> = { en: ["The PCs don't know", 'wants'], it: ['I PG non lo sanno', 'vuole'] };
const bare = (text: string) => text.replace(/[.;\s]+$/, '');

// A person from the stock: who they are, and on a line of its own what they want, which the
// ingest keeps for the DM until a recap says the players learned it
export function addPerson(notes: string, person: Person, name: string, language: CampaignLanguage = 'en'): string {
  const who = name ? `${name}, ${person.who}` : person.who.charAt(0).toUpperCase() + person.who.slice(1);
  const seen = [person.looks, person.manner].map(bare).filter(Boolean).join('; ');
  const [unknown, wants] = UNKNOWN[language];
  const lines = [`${who}${seen ? ` — ${seen}.` : ''}`];
  if (bare(person.wants)) lines.push(`${unknown}: ${name ? `${name} ` : ''}${wants} ${bare(person.wants)}.`);
  return `${notes}${notes && !notes.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`;
}

// A monster met: its SRD name, or the DM's own with the SRD one, and apart what the PCs don't know
export function addMonsterNote(notes: string, srdName: string, own: Monster | null, language: CampaignLanguage = 'en'): string {
  const lines = own ? [`${own.name} (${srdName})${bare(own.looks) ? ` — ${bare(own.looks)}` : ''}.`] : [`${srdName} (SRD).`];
  const hidden = own ? [own.behaviour, own.trait].map(bare).filter(Boolean).join('; ') : '';
  if (hidden) lines.push(`${UNKNOWN[language][0]}: ${own!.name}: ${hidden}.`);
  return `${notes}${notes && !notes.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`;
}

export function readDraft(json: string | null): { title: string; notes: string } {
  let saved: unknown = null;
  try {
    saved = JSON.parse(json ?? 'null');
  } catch {
    // not ours, or damaged
  }
  const { title, notes } = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return { title: typeof title === 'string' ? title : '', notes: typeof notes === 'string' ? notes : '' };
}
