import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import type Anthropic from '@anthropic-ai/sdk';
import { calendarText } from './studio-steps';
import { hasMonths, monthsBlock, parseCalendar } from './calendar-format';
import { kindOf, sourceFiles } from './ingest-sources';
import { Change, IngestPhase, IngestState, isWikiPath, readReal, readStaged, readWikiPage, stageMove, stagePage } from './ingest-state';
import { isReadable, originalOf, playerView } from './player-view';
import { searchEntities } from './search';
import { isDmSecretsHeading } from './secrets';
import { getCampaignRoot, isWorldOpen } from './vault';
import { listWikiFiles } from './wiki';
import { pageKey } from './world-link';

// The tools the ingest agent works with. Reads see the staged pages over the real
// wiki; writes only ever reach staging, after the checks below.

type Tool = Anthropic.Beta.Messages.BetaTool;

const tool = (name: string, description: string, props: Record<string, string>): Tool => ({
  name,
  description,
  strict: true,
  input_schema: {
    type: 'object',
    properties: Object.fromEntries(Object.entries(props).map(([k, d]) => [k, { type: 'string', description: d }])),
    required: Object.keys(props),
    additionalProperties: false,
  },
});

const WIKI_PATH = 'Relative to wiki/, lowercase slugs, e.g. "characters/npcs/hilda.md".';

export const INGEST_TOOLS: { read: Tool[]; write: Tool[] } = {
  read: [
    tool('read_source', 'Read a source file: "source" (the material being ingested; for several files, their list, each read with "source/<path>"), "world-bible", "house-rules", or "srd/<path>" (a file or folder under raw/srd/).', {
      file: '"source", "source/<path>", "world-bible", "house-rules" or "srd/<path>".',
    }),
    tool('list_pages', 'List the wiki pages under a folder, staged ones included.', { folder: 'Folder relative to wiki/, e.g. "characters/npcs"; "" for all.' }),
    tool('search_wiki', 'Full-text search over the wiki (DM view, secrets included) and the pages staged in this ingest.', { query: 'Words to look for.' }),
    tool('read_page', 'Read a wiki page: your staged version if you wrote one, else the current page.', { path: WIKI_PATH }),
  ],
  write: [
    tool('write_page', 'Create or rewrite a whole wiki page (frontmatter included). It is staged for the DM to review, not written to the wiki.', {
      path: WIKI_PATH,
      content: 'The complete page.',
    }),
    tool('move_page', 'Move a page, e.g. a quest from quests/active/ to quests/completed/. Staged for review.', { from: WIKI_PATH, to: WIKI_PATH }),
    tool('append_log', 'Append one entry to wiki/log.md (staged).', { line: 'The entry, starting with "## [".' }),
    tool('finish', 'Call once every change is staged. The DM then reviews them.', { summary: 'What you changed and why, for the DM, in a few lines.' }),
  ],
};

// Both phases get the same list: the API binds thinking blocks to the tools they were made
// with, so a list that changed at Proceed would break the conversation. runTool refuses
// writes during the discussion instead.
export function toolsFor(phase: IngestPhase): Tool[] {
  return phase === 'discuss' || phase === 'working' ? [...INGEST_TOOLS.read, ...INGEST_TOOLS.write] : [];
}

const isWrite = (name: string) => INGEST_TOOLS.write.some(t => t.name === name);

export interface ToolOutcome {
  content: string;
  isError?: boolean;
  staged?: Change;
  finished?: string;
}

const error = (content: string): ToolOutcome => ({ content, isError: true });

const SOURCES: Record<string, string> = { 'world-bible': 'raw/world-bible.md', 'house-rules': 'raw/house-rules.md' };

function readSource(s: IngestState, file: string): ToolOutcome {
  const root = getCampaignRoot();
  // "session" is what 0.10 called it
  if (file === 'source' || file === 'session') {
    const files = sourceFiles(s.id);
    if (kindOf(s.id) !== 'design-initial') return { content: fs.readFileSync(path.join(root, files[0]), 'utf-8') };
    const lines = files.map(f => `source/${f.slice('raw/worldbuilding/'.length)}`);
    return { content: `The design material: read each file with read_source and the line as it is.\n${lines.join('\n')}` };
  }
  // The agent often asks for the one file by its path: matched, never resolved
  const byPath = file.replace(/^source\//, '').replace(/^(?!raw\/)/, 'raw/');
  if (/^(source|raw)\//.test(file) && kindOf(s.id) !== 'design-initial' && sourceFiles(s.id)[0] === byPath) {
    return { content: fs.readFileSync(path.join(root, byPath), 'utf-8') };
  }
  if (file.startsWith('source/')) {
    // Only the files of this source: the path is matched against the list, never resolved
    // "source/<path>" as listed, or with the campaign-relative path an agent may use
    const rest = file.slice('source/'.length);
    const rel = rest.startsWith('raw/worldbuilding/') ? rest : `raw/worldbuilding/${rest}`;
    if (kindOf(s.id) !== 'design-initial' || !sourceFiles(s.id).includes(rel)) return error(`"${file}" is not one of the files of this ingest.`);
    return { content: fs.readFileSync(path.join(root, rel), 'utf-8') };
  }
  if (SOURCES[file]) {
    const abs = path.join(root, SOURCES[file]);
    return { content: fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : `(there is no ${SOURCES[file]})` };
  }
  const rel = /^srd(\/[^/\\]+)*$/.exec(file) && file.slice(4);
  if (rel === null || rel.split('/').some(p => p === '..' || p === '.')) return error(`Unknown source "${file}".`);
  const abs = path.join(root, 'raw', 'srd', ...rel.split('/').filter(Boolean));
  if (!fs.existsSync(abs)) return error(`There is no raw/srd/${rel}.`);
  if (fs.statSync(abs).isDirectory()) {
    const entries = fs.readdirSync(abs, { withFileTypes: true }).map(e => `${rel ? rel + '/' : ''}${e.name}${e.isDirectory() ? '/' : ''}`);
    return { content: entries.sort().join('\n') || '(empty folder)' };
  }
  return { content: fs.readFileSync(abs, 'utf-8') };
}

const isMovedAway = (s: IngestState, p: string) => s.changes.some(c => c.kind === 'moved' && c.from === p);

function listPages(s: IngestState, folder: string): ToolOutcome {
  const prefix = folder.replace(/\/+$/, '');
  const under = (p: string) => !prefix || p.startsWith(prefix + '/');
  const staged = new Set(s.changes.map(c => c.path));
  const real = [...listWikiFiles().map(f => f.relativePath.split(path.sep).join('/')), ...['index.md', 'log.md'].filter(p => readReal(p) !== null)]
    .filter(p => !path.basename(p).startsWith('_') && !isMovedAway(s, p));
  const all = [...new Set([...real, ...staged])].filter(under).sort();
  return { content: all.map(p => (staged.has(p) ? `${p} (staged)` : p)).join('\n') || `(no pages under ${folder || 'wiki/'})` };
}

function searchWiki(s: IngestState, query: string): ToolOutcome {
  const lines = searchEntities(query, 'dm')
    .filter(h => !isMovedAway(s, h.relativePath) && !s.changes.some(c => c.path === h.relativePath))
    .slice(0, 10)
    .map(h => `${h.relativePath} — ${h.title}`);
  const needle = query.toLowerCase();
  for (const c of s.changes) {
    if (readStaged(s, c.path)?.toLowerCase().includes(needle)) lines.push(`${c.path} (staged)`);
  }
  return { content: lines.join('\n') || 'No matches.' };
}

// Problems that would make a page wrong in the wiki, reported so the agent fixes them
export function pageProblem(p: string, content: string): string | null {
  if (!isWikiPath(p)) return `"${p}" is not a wiki path: use lowercase slugs relative to wiki/, like characters/npcs/hilda.md.`;
  if (p !== 'index.md' && p !== 'log.md') {
    let data: Record<string, unknown>;
    try {
      data = matter(content, {}).data;
    } catch (e) {
      return `The frontmatter is not valid YAML: ${e instanceof Error ? e.message.split('\n')[0] : e}`;
    }
    if (!data.type) return 'The page needs YAML frontmatter with a "type" field (see TEMPLATES.md).';
  }
  // Only that exact level-2 heading is hidden from players: anything else that looks like
  // DM-only text (another level, bold, "Secrets" alone, a translation) would be shown
  const looksDmOnly = (l: string) => isDmSecretsHeading(l) || /^\s*(#{1,6}\s+|\*\*)\s*(secrets?\b|.*\b(DM|GM)\b)/i.test(l);
  const wrong = content.split(/\r?\n/).find(l => looksDmOnly(l) && l.trim() !== '## Secrets (DM only)');
  if (wrong) return `"${wrong.trim()}" marks DM-only text: the heading must be exactly "## Secrets (DM only)", or the app can't hide it from players.`;
  return null;
}

// What design plans for play: the players learn of it at the table
const PLANNED_TYPES = ['event', 'adventure', 'quest'];

// New pages from design are prepared and first seen in design (template DESIGN INGEST), and
// say whether the PCs know them: without pg_known the app would show them to the players
function designFieldsMissing(content: string): string | null {
  const data = matter(content, {}).data;
  const missing = [
    data.canon_status !== 'prepared' ? 'canon_status: prepared' : '',
    data.first_seen !== 'design' ? 'first_seen: design' : '',
    PLANNED_TYPES.includes(String(data.type).toLowerCase())
      ? data.pg_known !== false ? 'pg_known: false (the players learn of it in play)' : ''
      : typeof data.pg_known !== 'boolean' ? 'pg_known: true or false, without quotes' : '',
  ].filter(Boolean);
  return missing.length ? missing.join(' and ') : null;
}

// A world has no players, so nothing in it is known to them, nor is anything there to play
function worldPageProblem(content: string): string | null {
  const data = matter(content, {}).data;
  const type = String(data.type).toLowerCase();
  if (['pc', 'quest', 'adventure', 'session'].includes(type)) return `This is a world, not a campaign: it has no pages of type "${type}". Leave it out, and say so in the finish summary.`;
  return data.pg_known === false ? null : 'A page of a world needs pg_known: false in its frontmatter: each campaign decides what its players know.';
}

// The months the DM listed go in the wiki's calendar as they are: a date is checked against them
function calendarProblem(p: string, content: string): string | null {
  if (p !== 'world/calendar.md') return null;
  const calendar = parseCalendar(calendarText());
  if (!calendar.entries.length || hasMonths(content, calendar)) return null;
  return `world/calendar.md must hold this section exactly as it is, in English, instead of any other list of months or festivals:\n\n${monthsBlock(calendar)}`;
}

// New pages from an interlude are history, and say whether the PCs know them (template
// INTERLUDE INGEST). Only a real boolean: the app would show a page with pg_known: "false".
function interludeFieldsMissing(content: string): string | null {
  const data = matter(content, {}).data;
  const missing = [
    data.canon_status !== 'established' ? 'canon_status: established' : '',
    typeof data.pg_known !== 'boolean' ? 'pg_known: true or false, without quotes' : '',
  ].filter(Boolean);
  return missing.length ? missing.join(' and ') : null;
}

// An interlude adds hidden facts to a public page's Secrets; it never hides the page
function hidesPublicPage(s: IngestState, from: string, to: string, content: string | null): string | null {
  if (kindOf(s.id) !== 'interlude' && kindOf(s.id) !== 'facts') return null;
  const before = originalOf(s, from);
  // Players never get a page that can't be parsed: repairing it may keep it hidden
  if (before.content !== null && !isReadable(before.content)) return null;
  if (playerView(before.path, before.content) === null || playerView(to, content) !== null) return null;
  return `The players can already see ${before.path}: this ingest never hides it. Leave it public and write hidden facts under "## Secrets (DM only)".`;
}

// The facts a campaign takes from its world happened out of its players' sight: what they read
// stays word for word as it is
function newsProblem(s: IngestState, from: string, to: string, content: string | null): string | null {
  if (kindOf(s.id) !== 'facts' || isWorldOpen()) return null;
  const before = originalOf(s, from);
  const [was, now] = [playerView(before.path, before.content), playerView(to, content)];
  if (now === null || (was !== null && pageKey(was) === pageKey(now))) return null;
  return was === null
    ? `The players don't know ${to}, and a fact from the world doesn't tell them: it needs pg_known: false.`
    : `The players read ${to}, and they don't know of this yet: change only its "## Secrets (DM only)", and leave the rest, title and frontmatter too, word for word as it was.`;
}

const INTERLUDE_LOG = /^## \[[^\]]*\]\s*interlude\s*[—–-]/;

// In an interlude's or a world's facts, another kind of entry could make something else look
// ingested
function wrongEntry(s: IngestState, lines: string[]): string | null {
  if (kindOf(s.id) === 'facts') {
    const [file] = sourceFiles(s.id);
    return lines.every(l => /^## \[world\]\s*facts\s*[—–-]/.test(l) && l.includes(file)) ? null : `This entry must be "## [world] facts — <title> (${file})".`;
  }
  if (kindOf(s.id) !== 'interlude') return null;
  const [file] = sourceFiles(s.id);
  if (lines.every(l => INTERLUDE_LOG.test(l) && l.includes(file))) return null;
  return `This entry must be "## [<date_in_world> | <after_session>] interlude — <title> (${file})".`;
}

export function runTool(s: IngestState, name: string, input: Record<string, string>): ToolOutcome {
  if (!toolsFor(s.phase).some(t => t.name === name)) return error(`Unknown tool ${name}.`);
  if (s.phase === 'discuss' && isWrite(name)) {
    return error(`${name} is refused during the discussion: nothing is written until the DM presses Proceed. Wait for it.`);
  }
  try {
    switch (name) {
      case 'read_source':
        return readSource(s, input.file);
      case 'list_pages':
        return listPages(s, input.folder);
      case 'search_wiki':
        return searchWiki(s, input.query);
      case 'read_page': {
        const text = readWikiPage(s, input.path);
        return text === null ? error(`There is no page at ${input.path}.`) : { content: text };
      }
      case 'write_page': {
        const problem = pageProblem(input.path, input.content);
        if (problem) return error(problem);
        const isPage = input.path !== 'index.md' && input.path !== 'log.md';
        // Checked on every write while the page is new, rewrites included
        const isNew = readReal(input.path) === null && (s.changes.find(c => c.path === input.path)?.kind ?? 'new') === 'new';
        if (isPage && kindOf(s.id) === 'interlude' && isNew) {
          const missing = interludeFieldsMissing(input.content);
          if (missing) return error(`A page created by an interlude ingest needs ${missing} in its frontmatter.`);
        }
        if (input.path === 'log.md') {
          const old = (readReal('log.md') ?? '').split(/\r?\n/);
          const wrong = wrongEntry(s, input.content.split(/\r?\n/).filter(l => l.startsWith('## [') && !old.includes(l)));
          if (wrong) return error(wrong);
        }
        const hides = isPage && hidesPublicPage(s, input.path, input.path, input.content);
        if (hides) return error(hides);
        const tells = isPage && newsProblem(s, input.path, input.path, input.content);
        if (tells) return error(tells);
        const months = calendarProblem(input.path, input.content);
        if (months) return error(months);
        const worldly = isPage && isWorldOpen() && worldPageProblem(input.content);
        if (worldly) return error(worldly);
        if (isPage && kindOf(s.id) === 'facts' && isNew && matter(input.content, {}).data.canon_status !== 'established') {
          return error('A page created from facts needs canon_status: established in its frontmatter: it is history, not design.');
        }
        if (isPage && kindOf(s.id).startsWith('design') && isNew) {
          const missing = designFieldsMissing(input.content);
          if (missing) return error(`A page created by a design ingest needs ${missing} in its frontmatter: it is design, not history.`);
        }
        // A rewrite made without reading the page would drop whatever it holds now
        if (readReal(input.path) !== null && s.reads[input.path] === undefined && !s.changes.some(c => c.path === input.path)) {
          return error(`${input.path} already exists: call read_page first, then write the whole updated page.`);
        }
        return { content: `Staged ${input.path}.`, staged: stagePage(s, input.path, input.content) };
      }
      case 'move_page': {
        const hides = isWikiPath(input.from) && isWikiPath(input.to) && hidesPublicPage(s, input.from, input.to, readWikiPage(s, input.from));
        if (hides) return error(hides);
        if (kindOf(s.id) === 'facts' && !isWorldOpen()) return error('Facts from the world move no page.');
        const moved = stageMove(s, input.from, input.to);
        if (!moved) return { content: `${input.to} is back where it was: no move left to apply.` };
        return { content: `Staged the move ${input.from} → ${input.to}.`, staged: moved };
      }
      case 'append_log': {
        if (!input.line.startsWith('## [')) return error('A log entry starts with "## [": "## [<in-world date> | session-NN] ingest — <title>" for a session, "## [design] design — <title> (raw/worldbuilding/…)" for design, "## [<date_in_world> | <after_session>] interlude — <title> (raw/interludes/…)" for an interlude.');
        const wrong = wrongEntry(s, [input.line]);
        if (wrong) return error(wrong);
        // Read like a page, so apply sees a hand edit of the real log as a conflict
        const log = readWikiPage(s, 'log.md') ?? '# Log\n';
        return { content: 'Added to the staged log.', staged: stagePage(s, 'log.md', `${log.replace(/\n*$/, '\n\n')}${input.line.trim()}\n`) };
      }
      case 'finish':
        return { content: 'Handed to the DM for review.', finished: input.summary };
    }
  } catch (e) {
    return error(e instanceof Error ? e.message : String(e));
  }
  return error(`Unknown tool ${name}.`);
}
