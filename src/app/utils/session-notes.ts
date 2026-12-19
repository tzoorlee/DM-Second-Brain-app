// The session notes kept in the browser until the recap is saved. Pure functions.

import type { CampaignLanguage } from './campaign-language';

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
