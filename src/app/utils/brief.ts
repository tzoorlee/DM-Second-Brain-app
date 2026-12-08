import fs from 'fs';
import path from 'path';
import { frontsView, FrontsView } from './fronts';
import { listSources } from './ingest-sources';
import { leftoverClues } from './plan-format';
import { earlierPlans, nextSessionNumber, readRecap, recapNumbers } from './session-plan';
import { isIngested } from './studio-steps';
import { getCampaignRoot } from './vault';
import { Entity, getAllEntities, splitDmSecrets } from './wiki';
import { getSections } from './worldbible';

// "Where we left off": what is still open before the next session. Compiled from the
// files on every read, with no AI, so nothing depends on a model remembering it.

export interface BriefPage {
  title: string;
  path: string; // relative to wiki/
  type: string;
  summary: string;
}

export interface Brief {
  fronts: FrontsView;
  // The session being planned
  session: number;
  lastRecap: { session: number; title: string; text: string } | null;
  // Only before session 1
  startingPoint: string | null;
  pcs: { title: string; path: string; state: string; relationships: string }[];
  quests: (BriefPage & { status: string; lastSession: number | null; stalled: boolean })[];
  secrets: BriefPage[];
  neverPlayed: BriefPage[];
  leftovers: { session: number; text: string }[];
  warnings: { text: string; ingestId?: string; command?: string }[];
}

const STALLED_AFTER = 3;
const SUMMARY_CHARS = 300;
const PC_CHARS = 1500;

const field = (e: Entity, name: string) => String(e.frontmatter[name] ?? '').trim().toLowerCase();
const pagePath = (e: Entity) => e.relativePath.split(path.sep).join('/');
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);
const withoutTitle = (body: string) => body.replace(/^#\s+.+$/m, '').trim();

// The page's first words, without headings and list marks
function toPage(e: Entity): BriefPage {
  const text = withoutTitle(e.body)
    .split('\n')
    .filter(l => l.trim() && !l.startsWith('#'))
    .map(l => l.replace(/^\s*[-*+]\s+/, '').trim())
    .join(' ');
  return { title: e.title, path: pagePath(e), type: field(e, 'type'), summary: cut(text, SUMMARY_CHARS) };
}

// The first and last "## " sections, or the whole text when it has none
function firstAndLast(body: string): [string, string] {
  const sections = body.split(/^## .*$/m).slice(1);
  if (!sections.length) return [withoutTitle(body), ''];
  return [sections[0], sections.length > 1 ? sections[sections.length - 1] : ''];
}

function toPc(e: Entity): Brief['pcs'][number] {
  const sections = getSections(e.body, ['Current State', 'Relationships']);
  // Page headings follow the campaign's language: when they are translated, the two
  // sections are found by their place in the template, first and last
  const translated = !/^## Current State\s*$/m.test(e.body);
  const [state, relationships] = translated ? firstAndLast(splitDmSecrets(e.body).publicBody) : [sections['Current State'], sections.Relationships];
  return {
    title: e.title,
    path: pagePath(e),
    state: cut(state.trim(), PC_CHARS),
    relationships: cut(relationships.trim(), PC_CHARS),
  };
}

function toQuest(e: Entity, latest: number): Brief['quests'][number] {
  const m = /^session-(\d+)$/.exec(field(e, 'last_updated'));
  const lastSession = m ? Number(m[1]) : null;
  return { ...toPage(e), status: field(e, 'status'), lastSession, stalled: lastSession !== null && latest - lastSession >= STALLED_AFTER };
}

const isSecret = (e: Entity) => field(e, 'type') === 'secret' || pagePath(e).startsWith('secrets/');

// Secrets, quests and PCs have their own groups; events and histories are not played
const isPlayable = (e: Entity) => {
  const type = field(e, 'type');
  return !isSecret(e) && !['quest', 'pc', 'event'].includes(type) && !type.endsWith('-history');
};

function lastRecap(): Brief['lastRecap'] {
  const session = recapNumbers().at(-1);
  if (session === undefined) return null;
  const text = readRecap(session) ?? '';
  return { session, title: /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? `Session ${session}`, text: withoutTitle(text) };
}

function warnings(): Brief['warnings'] {
  const root = getCampaignRoot();
  const sources = listSources()
    .filter(s => s.status !== 'ingested')
    .map(s =>
      s.status === 'invalid-name'
        ? { text: `${s.files[0]} can't be ingested: rename it YYYY-MM-DD-<slug>.md.` }
        : { text: `${s.title} is not in the wiki yet.`, ingestId: s.id },
    );
  const dir = path.join(root, 'raw', 'interludes');
  const interludes = (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [])
    .filter(f => f.endsWith('.md') && f !== 'README.md')
    .map(f => `raw/interludes/${f}`)
    .filter(file => !isIngested(file))
    .map(file => ({
      text: `${file} is not in the wiki yet.`,
      command: `cd '${root.replace(/'/g, `'\\''`)}' && claude "interlude ingest of ${file}"`,
    }));
  return [...sources, ...interludes];
}

export function buildBrief(draft = ''): Brief {
  const entities = getAllEntities().sort((a, b) => a.title.localeCompare(b.title));
  const session = nextSessionNumber();
  const start = path.join(getCampaignRoot(), 'raw', 'worldbuilding', 'starting-point.md');
  return {
    fronts: frontsView(),
    session,
    lastRecap: lastRecap(),
    startingPoint: session === 1 && fs.existsSync(start) ? fs.readFileSync(start, 'utf-8').trim() : null,
    pcs: entities.filter(e => field(e, 'type') === 'pc' && !['dead', 'retired'].includes(field(e, 'status'))).map(toPc),
    quests: entities.filter(e => field(e, 'type') === 'quest' && ['pending', 'active'].includes(field(e, 'status'))).map(e => toQuest(e, session - 1)),
    secrets: entities.filter(e => isSecret(e) && field(e, 'status') !== 'revealed').map(toPage),
    neverPlayed: entities.filter(e => field(e, 'canon_status') === 'prepared' && isPlayable(e)).map(toPage),
    leftovers: leftoverClues(earlierPlans(session), draft),
    warnings: warnings(),
  };
}

export function briefText(brief: Brief): string {
  const page = (p: BriefPage) => `- ${p.title} (${p.path}): ${p.summary}`;
  const groups: [string, string[]][] = [
    ['Player characters', brief.pcs.map(p => `#### ${p.title} (${p.path})\n${[p.state, p.relationships].filter(Boolean).join('\n')}`)],
    ['Open quests', brief.quests.map(q => `${page(q)} [${q.status}${q.lastSession ? `, last moved in session ${q.lastSession}` : ''}${q.stalled ? ', stalled' : ''}]`)],
    ['Secrets not fully revealed', brief.secrets.map(page)],
    ['Prepared but never played', brief.neverPlayed.map(page)],
    ['Leftover clues from earlier plans (never revealed, so not true yet)', brief.leftovers.map(c => `- ${c.text} (session ${c.session})`)],
    ['Not in the wiki yet, so the wiki may be behind', brief.warnings.map(w => `- ${w.text}`)],
  ];
  return [
    `## Where we left off, before session ${brief.session}`,
    ...groups.filter(([, lines]) => lines.length).map(([title, lines]) => `### ${title}\n${lines.join('\n')}`),
  ].join('\n\n');
}
