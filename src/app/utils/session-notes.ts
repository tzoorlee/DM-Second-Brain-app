// The session notes kept in the browser until the recap is saved. Pure functions.

// Unsaved session notes survive a reload in this browser
export const DRAFT_KEY = 'dm-second-brain:session-draft';

const revealedLine = (text: string) => `- Revealed: ${text}`;

// A clue ticked at the table goes into the recap, and from there into the wiki
export function addRevealed(notes: string, text: string): string {
  const line = revealedLine(text);
  if (notes.split('\n').includes(line)) return notes;
  return `${notes}${notes && !notes.endsWith('\n') ? '\n' : ''}${line}\n`;
}

// A line the DM has reworded stays
export function removeRevealed(notes: string, text: string): string {
  const lines = notes.split('\n');
  const at = lines.indexOf(revealedLine(text));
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
