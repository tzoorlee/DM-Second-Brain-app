import { getSections, replaceSections } from './worldbible';

// The text of a session plan (output/session-NN-plan.md): fixed "## " headings, and
// clues as checkbox lines. Pure functions, shared by the server and the browser.

export const PLAN_HEADINGS = ['Characters', 'Strong start', 'Scenes', 'Secrets and clues', 'Locations', 'NPCs', 'Monsters', 'Rewards'] as const;
export type PlanHeading = (typeof PLAN_HEADINGS)[number];

export type ClueMark = 'open' | 'revealed' | 'discarded';

export interface Clue {
  text: string;
  mark: ClueMark;
}

export interface ParsedPlan {
  sections: Record<PlanHeading, string>;
  clues: Clue[];
}

const CLUES: PlanHeading = 'Secrets and clues';

// What the ingest agent may see of a plan, besides the revealed clues
const INGEST_HEADINGS: PlanHeading[] = ['Locations', 'NPCs', 'Monsters', 'Rewards'];

const BOX: Record<ClueMark, string> = { open: ' ', revealed: 'x', discarded: '-' };

// "- [x] text", or a plain list line the DM wrote by hand
const CLUE_LINE = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX-])\]\s+)?(.+?)\s*$/;

function readClue(line: string): Clue | null {
  const m = CLUE_LINE.exec(line);
  // A checkbox with nothing after it is not a clue yet
  if (!m || /^\[[ xX-]?\]$/.test(m[2])) return null;
  const box = m[1]?.toLowerCase();
  return { text: m[2], mark: box === 'x' ? 'revealed' : box === '-' ? 'discarded' : 'open' };
}

const clueLine = ({ text, mark }: Clue) => `- [${BOX[mark]}] ${text}`;

const clueSection = (markdown: string) => getSections(markdown, [CLUES])[CLUES];

const cluesOf = (markdown: string): Clue[] => clueSection(markdown).split('\n').map(readClue).filter(c => c !== null);

export function emptyPlan(session: number): string {
  return `# Session ${session} plan\n\n${PLAN_HEADINGS.map(h => `## ${h}\n`).join('\n')}`;
}

export function parsePlan(markdown: string): ParsedPlan {
  return {
    sections: getSections(markdown, [...PLAN_HEADINGS]) as Record<PlanHeading, string>,
    clues: cluesOf(markdown),
  };
}

// Rewrites the clue lines for which `change` gives a mark; every other line stays as it is
function editMarks(markdown: string, change: (clue: Clue) => ClueMark | undefined): string {
  const before = clueSection(markdown);
  const after = before
    .split('\n')
    .map(line => {
      const clue = readClue(line);
      const mark = clue ? change(clue) : undefined;
      return clue && mark ? clueLine({ text: clue.text, mark }) : line;
    })
    .join('\n');
  return after === before ? markdown : replaceSections(markdown, { [CLUES]: after });
}

// null when the plan has no clue with exactly this text
export function setClueMark(markdown: string, text: string, mark: ClueMark): string | null {
  if (!cluesOf(markdown).some(c => c.text === text)) return null;
  return editMarks(markdown, c => (c.text === text ? mark : undefined));
}

// Clues ticked at the table stay ticked when an older draft is saved over the file
export function keepMarks(draft: string, onDisk: string): string {
  const marks = new Map(cluesOf(onDisk).map(c => [c.text, c.mark]));
  return editMarks(draft, c => marks.get(c.text));
}

export function addClue(markdown: string, text: string): string {
  if (cluesOf(markdown).some(c => c.text === text)) return markdown;
  const body = clueSection(markdown).trimEnd();
  return replaceSections(markdown, { [CLUES]: `${body ? `${body}\n` : ''}${clueLine({ text, mark: 'open' })}\n\n` });
}

// Clues never revealed nor discarded. The latest plan with a given text decides for it,
// and clues already in the draft being written are left out. Newest session first.
export function leftoverClues(plans: { session: number; markdown: string }[], draft = ''): { session: number; text: string }[] {
  const seen = new Set(cluesOf(draft).map(c => c.text));
  const left: { session: number; text: string }[] = [];
  for (const { session, markdown } of [...plans].sort((a, b) => b.session - a.session)) {
    for (const { text, mark } of cluesOf(markdown)) {
      if (seen.has(text)) continue;
      seen.add(text);
      if (mark === 'open') left.push({ session, text });
    }
  }
  return left;
}

export function planForIngest(markdown: string): string | null {
  const { sections, clues } = parsePlan(markdown);
  const revealed = clues.filter(c => c.mark === 'revealed').map(c => `- ${c.text}`);
  const parts = INGEST_HEADINGS.filter(h => sections[h].trim()).map(h => `## ${h}\n${sections[h].trim()}`);
  if (revealed.length) parts.unshift(`## Revealed clues\n${revealed.join('\n')}`);
  return parts.length ? parts.join('\n\n') : null;
}
