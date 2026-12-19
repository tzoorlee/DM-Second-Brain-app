// Titles the app makes itself are translated; those the DM wrote stay as they are
export function sourceTitle(t: (text: string, values?: Record<string, string>) => string, title: string): string {
  const session = /^Session (\d+)$/.exec(title);
  if (session) return t('Session {session}', { session: session[1] });
  const after = /^([^]*) \(after session (\d+)\)$/.exec(title);
  if (after) return t('{title} (after session {session})', { title: after[1], session: after[2] });
  const recap = /^Session (\d+) recap$/.exec(title);
  if (recap) return t('Session {session} recap', { session: recap[1] });
  const facts = /^(News|Facts) from ([^]+) \((\d+)\)$/.exec(title);
  if (facts) return t(facts[1] === 'News' ? 'News from {title} ({n})' : 'Facts from {title} ({n})', { title: facts[2], n: facts[3] });
  return title === 'Initial design' ? t('Initial design') : title;
}

// What the app itself wrote in a map's history, or in place of a fact that is gone
const NOTES: [RegExp, string][] = [
  [/^Approved in the World Studio$/, 'Approved in the World Studio'],
  [/^New look$/, 'New look'],
  [/^Decided$/, 'Decided'],
  [/^Before taking the world’s$/, 'Before taking the world’s'],
  [/^Before the campaign’s$/, 'Before the campaign’s'],
  [/^Back to v(\d+)$/, 'Back to v{name}'],
  [/^From the world (.+)$/, 'From the world {name}'],
  [/^From the campaign (.+)$/, 'From the campaign {name}'],
  [/^\((\S+) is gone from the world: what it said is not known\)$/, '({name} is gone from the world: what it said is not known)'],
];
export function appNote(t: (text: string, values?: Record<string, string>) => string, text: string): string {
  for (const [form, key] of NOTES) {
    const found = form.exec(text);
    if (found) return t(key, { name: found[1] ?? '' });
  }
  return text;
}

// In place of the instructions an ingest starts with
export const START_MESSAGE = 'Read the material, then tell me what you found and what you need to know.';

// In the ingest's chat the app writes these messages for the DM. What the DM wrote stays as it is.
const SENT = [START_MESSAGE, 'Proceed: make all the changes now, then call finish.', 'Continue where you left off.'];
export function sentText(t: (text: string) => string, text: string): string {
  const own = SENT.find(m => text === m || text.endsWith(`\n\n${m}`));
  return own ? text.slice(0, -own.length) + t(own) : text;
}
