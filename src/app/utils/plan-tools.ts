import type Anthropic from '@anthropic-ai/sdk';
import { makeResolver, WIKILINK } from './links';
import { getEntity, searchEntities } from './search';
import { readRecap } from './session-plan';
import { getAllEntities } from './wiki';

// What the AI may read while planning a session. Nothing here writes, and pages are
// looked up in the search index, never resolved as file paths.

type Tool = Anthropic.Beta.Messages.BetaTool;

const tool = (name: string, description: string, input: string, about: string): Tool => ({
  name,
  description,
  strict: true,
  input_schema: {
    type: 'object',
    properties: { [input]: { type: 'string', description: about } },
    required: [input],
    additionalProperties: false,
  },
});

export const PLAN_TOOLS: Tool[] = [
  tool('search_wiki', 'Full-text search over the campaign wiki (DM view, secrets included). Returns page paths.', 'query', 'Words to look for.'),
  tool('read_page', 'Read a whole wiki page, secrets included.', 'path', 'Relative to wiki/, e.g. "characters/npcs/hilda.md".'),
  tool('read_recap', 'Read the full recap of a played session.', 'session', 'The session number, e.g. "12".'),
];

const MAX_HITS = 20;
const MAX_LINKED = 30;
const MAX_PAGE_CHARS = 4000;

export interface PlanToolResult {
  content: string;
  isError?: boolean;
  // What was read, shown to the DM in the chat
  label?: string;
}

// null when the tool is not one of these
export function runPlanTool(name: string, input: Record<string, string>): PlanToolResult | null {
  if (name === 'search_wiki') {
    const hits = searchEntities(input.query ?? '', 'dm').slice(0, MAX_HITS);
    const lines = hits.map(h => `${h.relativePath} — ${h.title} (${h.frontmatter.type ?? 'page'}, ${h.frontmatter.canon_status ?? 'no canon_status'})`);
    return { content: lines.join('\n') || 'No page matches.' };
  }
  if (name === 'read_page') {
    const page = getEntity(input.path ?? '', 'dm');
    if (!page) return { content: `There is no page "${input.path}". Use a path given by search_wiki.`, isError: true };
    return { content: `${JSON.stringify(page.frontmatter)}\n\n${page.body}`, label: page.title };
  }
  if (name === 'read_recap') {
    const m = /^(?:session-)?(\d+)$/.exec((input.session ?? '').trim());
    const recap = m && readRecap(Number(m[1]));
    if (!m || recap === null) return { content: `There is no recap for session "${input.session}".`, isError: true };
    return { content: recap, label: `Session ${Number(m[1])} recap` };
  }
  return null;
}

// The wiki pages a plan links to, for the check that runs when it is saved
export function linkedPages(draft: string): { text: string; cut: boolean } {
  const resolve = makeResolver(getAllEntities());
  const pages = [...new Set([...draft.matchAll(WIKILINK)].map(m => resolve(m[1].trim())).filter(e => e !== undefined))];
  return {
    text: pages.slice(0, MAX_LINKED).map(p => `### wiki/${p.relativePath}\n${p.body.slice(0, MAX_PAGE_CHARS)}`).join('\n\n'),
    cut: pages.length > MAX_LINKED || pages.some(p => p.body.length > MAX_PAGE_CHARS),
  };
}
