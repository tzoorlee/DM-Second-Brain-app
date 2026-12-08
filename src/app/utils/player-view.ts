import matter from 'gray-matter';
import { kindOf } from './ingest-sources';
import { IngestState, readReal, readStaged } from './ingest-state';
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
