import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { getCampaignRoot } from './vault';

// What the app can ingest and where each one stands. A source is a session recap in
// raw/sessions/, an interlude in raw/interludes/, the initial design (the undated files of
// raw/worldbuilding/), one dated design file written after play started, or in a world the facts
// a campaign brought, in raw/facts/. It is ingested once wiki/log.md names
// it, in progress while the app holds an open ingest for it.

export type SourceKind = 'session' | 'interlude' | 'facts' | 'design-initial' | 'design';

export interface SourceInfo {
  id: string; // "session-03", "interlude-2026-12-08-the-fire", "design-initial", "design-2026-10-20-the-frozen-north"
  kind: SourceKind;
  title: string;
  files: string[]; // campaign-relative
  // invalid-name: the app can't ingest it until the DM fixes the file
  status: 'not-ingested' | 'in-progress' | 'ingested' | 'invalid-name';
  // What to fix, or for a session the earlier interlude still to ingest
  note?: string;
}

export const INGEST_DIR = '.dm-second-brain/ingest';
const OPEN_PHASES = ['discuss', 'working', 'review'];
const WORLDBUILDING = 'raw/worldbuilding';
const INTERLUDES = 'raw/interludes';
const FACTS = 'raw/facts';
const DATED = /^(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.md$/;
const STARTS_DATED = /^\d{4}-\d{2}-\d{2}/;

// Only these ids cross the API; an invalid name's display id ("design-invalid-0") does not
export const isSourceId = (id: string) => /^(session-\d+|design-initial|(?:design|interlude)-\d{4}-\d{2}-\d{2}-[a-z0-9-]+|facts-[a-z0-9-]+-\d{2,})$/.test(id);

export const kindOf = (id: string): SourceKind =>
  id.startsWith('session-') ? 'session' : id.startsWith('interlude-') ? 'interlude' : id.startsWith('facts-') ? 'facts' : id === 'design-initial' ? 'design-initial' : 'design';

const sessionNumber = (id: string) => Number(id.slice('session-'.length));

function sessionIds(): string[] {
  const dir = path.join(getCampaignRoot(), 'raw', 'sessions');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map(f => /^(session-\d+)\.md$/.exec(f)?.[1])
    .filter((id): id is string => !!id)
    .sort((a, b) => sessionNumber(a) - sessionNumber(b));
}

// raw/worldbuilding/: the undated files (initial design), the dated ones, and dated-looking
// files with a name the app can't use as an id
function worldbuildingFiles(): { initial: string[]; dated: string[]; invalid: string[] } {
  const dir = path.join(getCampaignRoot(), WORLDBUILDING);
  const out = { initial: [] as string[], dated: [] as string[], invalid: [] as string[] };
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { recursive: true }).map(String).sort()) {
    const rel = entry.split(path.sep).join('/');
    if (!rel.endsWith('.md') || path.basename(rel) === 'README.md' || !isFile(path.join(dir, entry))) continue;
    const topLevel = !rel.includes('/');
    if (topLevel && DATED.test(rel)) out.dated.push(rel);
    else if (topLevel && STARTS_DATED.test(rel)) out.invalid.push(rel);
    else out.initial.push(rel);
  }
  out.dated.sort(byDateThenCopy);
  return out;
}

// Date, then name; the Studio names a second Prepare of the same day and title "<slug>-2",
// so a numeric suffix sorts after the plain name and in number order (-2 before -10)
function byDateThenCopy(a: string, b: string): number {
  const key = (f: string) => {
    const [, date, slug] = DATED.exec(f)!;
    const m = /^(.*)-(\d+)$/.exec(slug);
    return { date, base: m ? m[1] : slug, copy: m ? Number(m[2]) : 1 };
  };
  const x = key(a);
  const y = key(b);
  return x.date.localeCompare(y.date) || x.base.localeCompare(y.base) || x.copy - y.copy;
}

// A broken link or a file removed mid-scan is skipped, not fatal
function isFile(abs: string): boolean {
  try {
    return fs.statSync(abs).isFile();
  } catch {
    return false;
  }
}

function readLog(root = getCampaignRoot()): string {
  const log = path.join(root, 'wiki', 'log.md');
  return fs.existsSync(log) ? fs.readFileSync(log, 'utf-8') : '';
}

const sessionFile = (id: string) => `raw/sessions/${id}.md`;
const designFile = (id: string) => `${WORLDBUILDING}/${id.slice('design-'.length)}.md`;
const interludeFile = (id: string) => `${INTERLUDES}/${id.slice('interlude-'.length)}.md`;
const factsFile = (id: string) => `${FACTS}/${id.slice('facts-'.length)}.md`;
const RENAME = 'rename it YYYY-MM-DD-<slug>.md';

// An interlude's in-world date and the session it follows, or what to fix in its file
export function interludeInfo(id: string): { date: string; after: number } | { problem: string } {
  let data: Record<string, unknown>;
  let raw: string;
  try {
    // With options, or gray-matter would cache a failed parse as an empty one
    ({ data, matter: raw } = matter(fs.readFileSync(path.join(getCampaignRoot(), interludeFile(id)), 'utf-8'), {}));
  } catch {
    return { problem: 'its frontmatter can\'t be read' };
  }
  // Unquoted, YAML turns 014 into 12 and 1492-13-02 into another day: take them as written
  const field = (name: string) => {
    const value = data[name];
    if (typeof value === 'string') return value.trim();
    return value == null ? '' : (new RegExp(`^${name}\\s*:\\s*([^#\\r\\n]*)`, 'm').exec(raw)?.[1].trim() ?? '');
  };
  const date = field('date_in_world');
  if (!date) return { problem: 'add date_in_world to its frontmatter' };
  const after = Number(/^(?:session-)?(\d+)$/i.exec(field('after_session'))?.[1] ?? 0);
  if (!after) return { problem: 'add after_session: session-NN to its frontmatter' };
  return { date, after };
}

function listInterludes(log: string, open: string | null): SourceInfo[] {
  const dir = path.join(getCampaignRoot(), INTERLUDES);
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter(f => f.endsWith('.md') && f !== 'README.md' && isFile(path.join(dir, f))).sort();
  const found = names.filter(f => DATED.test(f)).sort(byDateThenCopy).map(f => {
    const id = `interlude-${f.slice(0, -'.md'.length)}`;
    const file = `${INTERLUDES}/${f}`;
    const info = interludeInfo(id);
    const after = 'after' in info ? info.after : null;
    const heading = /^#\s+(.+)$/m.exec(fs.readFileSync(path.join(dir, f), 'utf-8').replace(/^---\r?\n[\s\S]*?\n---/, ''))?.[1].trim();
    const source: SourceInfo = {
      id, kind: 'interlude', title: `${heading ?? DATED.exec(f)![2]}${after ? ` (after session ${after})` : ''}`, files: [file],
      status: isLogged(log, id) ? 'ingested' : id === open ? 'in-progress' : 'problem' in info ? 'invalid-name' : 'not-ingested',
    };
    if (source.status === 'invalid-name' && 'problem' in info) source.note = `${file} can't be ingested: ${info.problem}.`;
    return { source, after: after ?? Number.MAX_SAFE_INTEGER };
  });
  // A name the app can't use as an id; one ingested from a terminal needs nothing more
  const invalid = names
    .filter(f => !DATED.test(f) && !log.includes(`${INTERLUDES}/${f}`))
    .map((f, i): SourceInfo => ({
      id: `interlude-invalid-${i}`, kind: 'interlude', title: f, files: [`${INTERLUDES}/${f}`], status: 'invalid-name',
      note: `${INTERLUDES}/${f} can't be ingested: ${RENAME}.`,
    }));
  return [...found.sort((a, b) => a.after - b.after).map(x => x.source), ...invalid];
}

// What campaigns brought to the world that is open, or the facts a campaign took from its world
function listFacts(status: (id: string) => SourceInfo['status']): SourceInfo[] {
  const dir = path.join(getCampaignRoot(), FACTS);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.md') && isSourceId(`facts-${f.slice(0, -'.md'.length)}`) && isFile(path.join(dir, f))).sort().map(f => {
    const id = `facts-${f.slice(0, -'.md'.length)}`;
    const title = /^#\s+(.+)$/m.exec(fs.readFileSync(path.join(dir, f), 'utf-8'))?.[1].trim() ?? f;
    return { id, kind: 'facts', title, files: [factsFile(id)], status: status(id) };
  });
}

const afterOf = (s: SourceInfo) => {
  const info = interludeInfo(s.id);
  return 'after' in info ? info.after : null;
};

// The last session in the wiki, 0 when there is none
export function latestIngestedSession(): number {
  const log = readLog();
  return Math.max(0, ...sessionIds().filter(id => isLogged(log, id)).map(sessionNumber));
}

// The in-world date its log line gives a session
export function sessionDate(n: number): string | null {
  const id = `session-${String(n).padStart(2, '0')}`;
  const line = readLog().split('\n').find(l => logsSession(l, id) && l.includes(`| ${id}]`));
  return /^##\s*\[([^|\]]+)\|/.exec(line ?? '')?.[1].trim() || null;
}

// "## [<date> | session-14] interlude — …" names the session it follows, which may not be
// ingested itself. The file a line names decides; the type may be translated.
function logsSession(line: string, id: string): boolean {
  if (line.includes(sessionFile(id))) return true;
  if (!line.includes(`| ${id}]`)) return false;
  if (line.includes(`${INTERLUDES}/`)) return /\]\s*\**ingest\b/i.test(line);
  return !/\]\s*\**interlude\**\s*[—–-]/i.test(line);
}

// The log line of each kind: "## [<date> | session-NN] ingest — …" (older lines name the
// file), "## [design] design — … (raw/worldbuilding/<file>)" for a dated file, and for the
// initial design any design line that names no dated file
function isLogged(log: string, id: string): boolean {
  const kind = kindOf(id);
  if (kind === 'session') return log.split('\n').some(l => logsSession(l, id));
  if (kind === 'interlude') return log.includes(interludeFile(id));
  if (kind === 'facts') return log.includes(factsFile(id));
  if (kind === 'design') return log.includes(designFile(id));
  return log
    .split('\n')
    // Written by hand from a terminal too: any case, any dash
    .some(l => /^##\s*\[[^\]]*\]\s*design\s*[—–-]/i.test(l) && !new RegExp(`${WORLDBUILDING}/\\d{4}-\\d{2}-\\d{2}-`).test(l));
}

export const isSourceIngested = (id: string, root?: string) => isLogged(readLog(root), id);

function phaseOf(root: string, id: string): string | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, INGEST_DIR, id, 'state.json'), 'utf-8')).phase ?? null;
  } catch {
    return null;
  }
}

export function openIngest(root = getCampaignRoot()): string | null {
  const dir = path.join(root, INGEST_DIR);
  if (!fs.existsSync(dir)) return null;
  return fs.readdirSync(dir).find(id => isSourceId(id) && OPEN_PHASES.includes(phaseOf(root, id) ?? '')) ?? null;
}

// Sessions first (numeric order), then interludes (by the session they follow), then design: the initial design, the dated files in
// date order, then the files with an invalid name
export function listSources(): SourceInfo[] {
  const log = readLog();
  const open = openIngest();
  const status = (id: string): SourceInfo['status'] => (isLogged(log, id) ? 'ingested' : id === open ? 'in-progress' : 'not-ingested');
  const wb = worldbuildingFiles();
  const sources: SourceInfo[] = sessionIds().map(id => ({
    id, kind: 'session', title: `Session ${sessionNumber(id)}`, files: [sessionFile(id)], status: status(id),
  }));
  const interludes = listInterludes(log, open);
  const waiting = interludes.filter(s => s.status === 'not-ingested');
  for (const s of sources.filter(s => s.status !== 'ingested')) {
    const before = waiting.find(i => afterOf(i)! < sessionNumber(s.id));
    if (before) s.note = `The interlude "${before.title}" comes before this session and is not in the wiki yet.`;
  }
  sources.push(...interludes);
  if (wb.initial.length) {
    sources.push({
      id: 'design-initial', kind: 'design-initial', title: 'Initial design',
      files: wb.initial.map(f => `${WORLDBUILDING}/${f}`), status: status('design-initial'),
    });
  }
  for (const f of wb.dated) {
    const [, date, slug] = DATED.exec(f)!;
    const id = `design-${date}-${slug}`;
    sources.push({ id, kind: 'design', title: `${date} · ${slug}`, files: [`${WORLDBUILDING}/${f}`], status: status(id) });
  }
  wb.invalid.forEach((f, i) =>
    sources.push({ id: `design-invalid-${i}`, kind: 'design', title: f, files: [`${WORLDBUILDING}/${f}`], status: 'invalid-name', note: `${WORLDBUILDING}/${f} can't be ingested: ${RENAME}.` }),
  );
  sources.push(...listFacts(status));
  // Its file was renamed or deleted: still listed, or nothing else could start
  if (open && !sources.some(s => s.id === open)) {
    const files = sourceFiles(open);
    sources.push({
      id: open, kind: kindOf(open), title: open, files, status: 'in-progress',
      note: `${files[0] ?? 'The material'} was renamed or deleted: put it back, or discard this ingest.`,
    });
  }
  return sources;
}

export const getSource = (id: string) => listSources().find(s => s.id === id) ?? null;

// The files a source reads, from its id alone (a session or dated file may be gone)
export function sourceFiles(id: string): string[] {
  const kind = kindOf(id);
  if (kind === 'session') return [sessionFile(id)];
  if (kind === 'interlude') return [interludeFile(id)];
  if (kind === 'facts') return [factsFile(id)];
  if (kind === 'design') return [designFile(id)];
  return worldbuildingFiles().initial.map(f => `${WORLDBUILDING}/${f}`);
}

const queueOf = (s: SourceInfo) => (s.kind === 'design-initial' ? 'design' : s.kind);

// One ingest at a time, each queue in order. The queues don't block each other, except that
// an interlude waits for the sessions before it.
// The open ingest is resumed, never restarted.
export function canStart(id: string): { ok: true } | { ok: false; reason: string } {
  const sources = listSources();
  const source = sources.find(s => s.id === id);
  if (!source) return { ok: false, reason: `There is no ${id}.` };
  if (source.status === 'invalid-name') {
    return { ok: false, reason: source.note! };
  }
  if (source.status === 'ingested') return { ok: false, reason: `${id} is already ingested` };
  const open = openIngest();
  if (open) return { ok: false, reason: `${open} is in progress` };
  if (source.kind === 'interlude') {
    const after = afterOf(source)!;
    const sessions = sources.filter(s => s.kind === 'session');
    const missing = sessions.find(s => s.status !== 'ingested' && sessionNumber(s.id) <= after);
    if (missing) return { ok: false, reason: `ingest ${missing.id} first` };
    if (after > Math.max(0, ...sessions.map(s => sessionNumber(s.id)))) return { ok: false, reason: `save the recap of session ${after} first` };
  }
  // Each group's facts have their dates: none waits for another's
  if (source.kind === 'facts') return { ok: true };
  const queue = sources.filter(s => queueOf(s) === queueOf(source) && s.status !== 'invalid-name');
  const earlier = queue.slice(0, queue.indexOf(source)).find(s => s.status !== 'ingested');
  if (earlier) return { ok: false, reason: `ingest ${earlier.id} first` };
  return { ok: true };
}

// Written by apply when the agent's log entry wasn't approved, so the source reads as ingested
export function fallbackLogLine(id: string): string {
  const kind = kindOf(id);
  if (kind === 'session') return `## [unknown date | ${id}] ingest — applied from the app (${sessionFile(id)})`;
  if (kind === 'interlude') {
    const info = interludeInfo(id);
    const where = 'after' in info ? `${info.date} | session-${String(info.after).padStart(2, '0')}` : 'unknown date | unknown session';
    return `## [${where}] interlude — applied from the app (${interludeFile(id)})`;
  }
  if (kind === 'facts') return `## [world] facts — applied from the app (${factsFile(id)})`;
  return `## [design] design — applied from the app (${kind === 'design' ? designFile(id) : `${WORLDBUILDING}/`})`;
}

// The same ingest from a terminal with Claude Code. None for facts: only the app notes which
// pages they change, so that they wait in the other campaigns.
export function terminalCommand(id: string): string | null {
  const kind = kindOf(id);
  if (kind === 'session') return `claude "ingest ${sessionFile(id)}"`;
  if (kind === 'interlude') return `claude "interlude ingest of ${interludeFile(id)}"`;
  if (kind === 'facts') return null;
  return `claude "design ingest of ${kind === 'design' ? designFile(id) : WORLDBUILDING}"`;
}
