// Titles the app makes itself are translated; those the DM wrote stay as they are
export function sourceTitle(t: (text: string, values?: Record<string, string>) => string, title: string): string {
  const session = /^Session (\d+)$/.exec(title);
  if (session) return t('Session {session}', { session: session[1] });
  const after = /^([^]*) \(after session (\d+)\)$/.exec(title);
  if (after) return t('{title} (after session {session})', { title: after[1], session: after[2] });
  return title === 'Initial design' ? t('Initial design') : title;
}
