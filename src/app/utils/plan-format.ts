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
  other: { heading: string; body: string }[];
}

const CLUES: PlanHeading = 'Secrets and clues';

// What the ingest agent may see of a plan, besides the revealed clues
const INGEST_HEADINGS: PlanHeading[] = ['Locations', 'NPCs', 'Monsters', 'Rewards'];

const BOX: Record<ClueMark, string> = { open: ' ', revealed: 'x', discarded: '-' };

// "- [x] text", or a plain list line the DM wrote by hand
const CLUE_LINE = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX-])\]\s+)?(.+?)\s*$/;

// Sub-headings, rules and comments inside the section are not clues
const NOT_A_CLUE = /^\s*(#|<!--|-{3,}\s*$|\*{3,}\s*$|[-*+]\s*$|[-*+]\s+\[[ xX-]?\]\s*$)/;

// A clue with the lines it takes in the section (from, up to but not including to)
interface PlacedClue extends Clue {
  from: number;
  to: number;
}

// One clue per list item, wrapped lines included. Lines typed without a list mark are
// one clue each, so nothing the DM wrote is missing at the table.
function placeClues(lines: string[]): PlacedClue[] {
  const clues: PlacedClue[] = [];
  // The list item a following plain line would belong to
  let item: PlacedClue | null = null;
  lines.forEach((line, i) => {
    if (!line.trim() || NOT_A_CLUE.test(line)) {
      item = null;
      return;
    }
    const m = CLUE_LINE.exec(line);
    if (!m && item) {
      item.text += ` ${line.trim()}`;
      item.to = i + 1;
      return;
    }
    const box = m?.[1]?.toLowerCase();
    const clue: PlacedClue = { text: m ? m[2] : line.trim(), mark: box === 'x' ? 'revealed' : box === '-' ? 'discarded' : 'open', from: i, to: i + 1 };
    clues.push(clue);
    item = m ? clue : null;
  });
  return clues;
}

const clueLine = ({ text, mark }: Clue) => `- [${BOX[mark]}] ${text}`;

// "## Secrets and Clues" typed by hand is the same section
export function normalizeHeadings(markdown: string): string {
  return markdown.replace(/^## +(.+?)[ \t]*(\r?)$/gm, (line, name: string, cr: string) => {
    const heading = PLAN_HEADINGS.find(h => h.toLowerCase() === name.toLowerCase());
    return heading ? `## ${heading}${cr}` : line;
  });
}

const clueSection = (markdown: string) => getSections(normalizeHeadings(markdown), [CLUES])[CLUES];

const cluesOf = (markdown: string): Clue[] => placeClues(clueSection(markdown).split('\n')).map(({ text, mark }) => ({ text, mark }));

// What the DM wrote outside the eight sections: text before the first one, and sections
// of their own
function otherSections(markdown: string): ParsedPlan['other'] {
  const [before, ...rest] = normalizeHeadings(markdown).replace(/\r\n/g, '\n').split(/^## /m);
  const own = rest.map(part => {
    const [heading, ...body] = part.split('\n');
    return { heading: heading.trim(), body: body.join('\n').trim() };
  });
  return [{ heading: 'Notes', body: before.replace(/^# .*$/m, '').trim() }, ...own.filter(s => !(PLAN_HEADINGS as readonly string[]).includes(s.heading))].filter(
    s => s.body,
  );
}

export function emptyPlan(session: number): string {
  return `# Session ${session} plan\n\n${PLAN_HEADINGS.map(h => `## ${h}\n`).join('\n')}`;
}

export function parsePlan(markdown: string): ParsedPlan {
  return {
    sections: getSections(normalizeHeadings(markdown), [...PLAN_HEADINGS]) as Record<PlanHeading, string>,
    clues: cluesOf(markdown),
    other: otherSections(markdown),
  };
}

// Rewrites the clues for which `change` gives a mark; every other line stays as it is
function editMarks(markdown: string, change: (clue: Clue) => ClueMark | undefined): string {
  const before = clueSection(markdown);
  const lines = before.split('\n');
  for (const clue of placeClues(lines).reverse()) {
    const mark = change(clue);
    if (mark) lines.splice(clue.from, clue.to - clue.from, clueLine({ text: clue.text, mark }));
  }
  const after = lines.join('\n');
  return after === before ? markdown : replaceSections(normalizeHeadings(markdown), { [CLUES]: after });
}

// null when the plan has no clue with exactly this text
export function setClueMark(markdown: string, text: string, mark: ClueMark): string | null {
  if (!cluesOf(markdown).some(c => c.text === text)) return null;
  return editMarks(markdown, c => (c.text === text ? mark : undefined));
}

// Clues ticked at the table stay ticked when an older draft is saved over the file. A
// mark the DM changed in the draft itself, compared with the text it started from
// (`base`), wins over the file.
export function keepMarks(draft: string, onDisk: string, base = ''): string {
  const marksOf = (markdown: string) => new Map(cluesOf(markdown).map(c => [c.text, c.mark]));
  const disk = marksOf(onDisk);
  const start = marksOf(base);
  return editMarks(draft, c => (start.has(c.text) && start.get(c.text) !== c.mark ? undefined : disk.get(c.text)));
}

export function addClue(markdown: string, text: string): string {
  if (cluesOf(markdown).some(c => c.text === text)) return markdown;
  const body = clueSection(markdown).trimEnd();
  return replaceSections(normalizeHeadings(markdown), { [CLUES]: `${body ? `${body}\n` : ''}${clueLine({ text, mark: 'open' })}\n\n` });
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
