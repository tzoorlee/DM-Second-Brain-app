import matter from 'gray-matter';
import { kindOf } from './ingest-sources';
import { IngestState, readReal, readStaged } from './ingest-state';
import { wordsOf } from './plan-format';
import { isWorldOpen } from './vault';
import { isPlayerVisible, splitDmSecrets } from './wiki';

// What players can read of a page, to tell the DM when an ingest changes it. Players get
// the frontmatter too: "status: dead" gives a death away as much as a sentence does.

export function isReadable(content: string): boolean {
  try {
    matter(content, {});
    return true;
  } catch {
    return false;
  }
}

// null when players can't open the page. A page that can't be parsed counts as visible.
export function playerView(path: string, content: string | null): string | null {
  if (content === null || path === 'index.md' || path === 'log.md') return null;
  let page: { data: Record<string, unknown>; content: string };
  try {
    // With options, or gray-matter would cache a failed parse as an empty one
    page = matter(content, {});
  } catch {
    return content;
  }
  if (!isPlayerVisible({ title: '', relativePath: path, absolutePath: '', frontmatter: page.data, body: page.content })) return null;
  const fields = Object.entries(page.data).filter(([k]) => k !== 'last_updated').sort(([a], [b]) => a.localeCompare(b));
  return `${JSON.stringify(fields)}\n${splitDmSecrets(page.content.trim()).publicBody.trim()}`;
}

// The wiki's page behind a staged one: a moved page was somewhere else
export function originalOf(s: IngestState, path: string): { path: string; content: string | null } {
  const from = s.changes.find(c => c.path === path && c.kind === 'moved')?.from ?? path;
  return { path: from, content: readReal(from) };
}

// The staged pages of an interlude or a design ingest that change what players see. A
// session is about what happened at the table: there nearly every page would be listed.
export function publicChanges(s: IngestState): string[] {
  if (kindOf(s.id) === 'session') return [];
  return s.changes
    .filter(c => {
      const before = originalOf(s, c.path);
      return playerView(before.path, before.content) !== playerView(c.path, readStaged(s, c.path));
    })
    .map(c => c.path);
}

const parts = (content: string) => splitDmSecrets(matter(content, {}).content);

// True when the public text now tells a line of the old Secrets, in the same words or in
// others. The agent also rewords and drops secrets at every ingest: those don't count.
// Tuned on a real session: told secrets share 33% of their words or more with the new
// public text, the others up to 25%.
function secretTold(before: string, after: string): boolean {
  const [old, now] = [parts(before).publicBody, parts(after).publicBody];
  const known = wordsOf(old);
  const added = new Set([...wordsOf(now)].filter(w => !known.has(w)));
  const lines = parts(before).dmBody.split('\n').map(l => l.replace(/^\s*[-*+]\s+/, '').trim());
  // "(none for now)" is a placeholder
  return lines.filter(l => l && !l.startsWith('#') && !/^\(.*\)$/.test(l)).some(line => {
    if (now.includes(line) && !old.includes(line)) return true;
    const words = [...wordsOf(line)];
    const told = words.filter(w => added.has(w)).length;
    return told >= 3 && told / words.length >= 0.3;
  });
}

// In a session ingest most pages just record the recap. These are the ones to check:
// pages that open or close to players, secrets now told in public, a new status.
function sessionHighlight(s: IngestState, path: string): string {
  const before = originalOf(s, path);
  const after = readStaged(s, path);
  if (path === 'index.md' || path === 'log.md' || before.content === null || after === null) return '';
  if (!isReadable(before.content) || !isReadable(after)) return '';
  const was = playerView(before.path, before.content) !== null;
  const is = playerView(path, after) !== null;
  const status = [before.content, after].map(c => String(matter(c, {}).data.status ?? '').trim());
  return [
    was === is ? '' : is ? 'Players will now see this page' : 'Players will no longer see this page',
    was && is && secretTold(before.content, after) ? 'A secret is now public' : '',
    status[0] && status[1] && status[0] !== status[1] ? `Status: ${status[0]} → ${status[1]}` : '',
  ].filter(Boolean).join(' · ');
}

// The staged pages the DM should check first, with the reason
export function highlights(s: IngestState): Record<string, string> {
  // A world has no players: its pages are read by the DM alone
  if (isWorldOpen()) return {};
  if (kindOf(s.id) !== 'session') {
    return Object.fromEntries(publicChanges(s).map(p => [p, playerView(p, readStaged(s, p)) === null ? 'Players will no longer see this page' : 'Players will see this']));
  }
  return Object.fromEntries(s.changes.map(c => [c.path, sessionHighlight(s, c.path)]).filter(([, why]) => why));
}
