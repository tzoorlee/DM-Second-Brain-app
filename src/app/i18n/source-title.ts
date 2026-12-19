// Titles the app makes itself are translated; those the DM wrote stay as they are
export function sourceTitle(t: (text: string, values?: Record<string, string>) => string, title: string): string {
  const session = /^Session (\d+)$/.exec(title);
  if (session) return t('Session {session}', { session: session[1] });
  const after = /^([^]*) \(after session (\d+)\)$/.exec(title);
  if (after) return t('{title} (after session {session})', { title: after[1], session: after[2] });
  const facts = /^(News|Facts) from ([^]+) \((\d+)\)$/.exec(title);
  if (facts) return t(facts[1] === 'News' ? 'News from {title} ({n})' : 'Facts from {title} ({n})', { title: facts[2], n: facts[3] });
  return title === 'Initial design' ? t('Initial design') : title;
}
