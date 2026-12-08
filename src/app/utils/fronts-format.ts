// The text of output/fronts.md: one "## " section per front, with a goal and the signs
// that show it advancing as checkbox lines. Pure functions, shared by the server and the
// browser. Every line they don't change is kept byte for byte.

export interface Sign {
  text: string;
  done: boolean;
  // The last session played when the sign came true
  session: number | null;
}

export interface Front {
  name: string;
  goal: string;
  signs: Sign[];
  stopped: boolean;
  stoppedSession: number | null;
  state: 'active' | 'stopped' | 'complete';
}

export const EMPTY_FRONTS = '# Fronts\n\n';

// "- **Goal**: text", or "- **Goal:** text"
const LABEL = /^\s*[-*+]\s+\*\*([^*]+?)(?::\*\*|\*\*\s*:)\s*(.*?)\s*$/;
const SIGN = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(\S.*?)\s*$/;
const NOT_TEXT = /^\s*(#|<!--|-{3,}\s*$|\*{3,}\s*$|[-*+]\s*$|[-*+]\s+\[[ xX]?\]\s*$)/;
const SESSION = /\s*\(session-(\d+)\)$/;

// A sign with the lines it takes (from, up to but not including to)
interface PlacedSign extends Sign {
  indent: string;
  from: number;
  to: number;
}

interface PlacedFront extends Front {
  at: number;
  signs: PlacedSign[];
  goalAt: number | null;
  stoppedAt: number | null;
}

function toSign(text: string, done: boolean): Sign {
  const m = SESSION.exec(text);
  return { text: m ? text.slice(0, m.index) : text, done, session: m ? Number(m[1]) : null };
}

function place(lines: string[]): PlacedFront[] {
  const fronts: PlacedFront[] = [];
  // The list item being read, with its raw text: a plain line right after it continues it
  let item: { raw: string; sign: PlacedSign } | null = null;
  lines.forEach((line, i) => {
    const heading = /^## +(.+?)\s*$/.exec(line);
    if (heading) {
      item = null;
      fronts.push({ name: heading[1], goal: '', signs: [], stopped: false, stoppedSession: null, state: 'active', at: i, goalAt: null, stoppedAt: null });
      return;
    }
    const front = fronts.at(-1);
    if (!front) return;
    const label = LABEL.exec(line);
    if (label || !line.trim() || NOT_TEXT.test(line)) {
      item = null;
      const name = label?.[1].toLowerCase();
      if (name === 'goal' && front.goalAt === null) {
        front.goal = label![2];
        front.goalAt = i;
      } else if (name === 'stopped' && front.stoppedAt === null) {
        front.stoppedAt = i;
        front.stopped = label![2] !== '' && label![2].toLowerCase() !== 'no';
        const session = /session-(\d+)/.exec(label![2]);
        front.stoppedSession = session ? Number(session[1]) : null;
      }
      return;
    }
    const m = SIGN.exec(line);
    if (m) {
      // A list nested under a sign is the DM's notes
      const last = front.signs.at(-1);
      if (last && m[1].length >= last.indent.length + 2) {
        item = null;
        return;
      }
      const sign: PlacedSign = { ...toSign(m[3], m[2]?.toLowerCase() === 'x'), indent: m[1], from: i, to: i + 1 };
      front.signs.push(sign);
      item = { raw: m[3], sign };
    } else if (item) {
      item.raw += ` ${line.trim()}`;
      Object.assign(item.sign, toSign(item.raw, item.sign.done), { to: i + 1 });
    }
  });
  for (const f of fronts) f.state = f.stopped ? 'stopped' : f.signs.length && f.signs.every(s => s.done) ? 'complete' : 'active';
  return fronts;
}

export function parseFronts(markdown: string): Front[] {
  return place(markdown.split(/\r?\n/)).map(({ name, goal, signs, stopped, stoppedSession, state }) => ({
    name, goal, stopped, stoppedSession, state,
    signs: signs.map(({ text, done, session }) => ({ text, done, session })),
  }));
}

const sessionId = (n: number) => `session-${String(n).padStart(2, '0')}`;

const signLine = ({ text, done, session }: Sign) => `- [${done ? 'x' : ' '}] ${text}${done && session ? ` (${sessionId(session)})` : ''}`;

// Edits the lines of the file, and gives it back with its own line endings
function editLines(markdown: string, edit: (lines: string[]) => void): string {
  const lines = markdown.split(/\r?\n/);
  edit(lines);
  return lines.join(markdown.includes('\r\n') ? '\r\n' : '\n');
}

const replaceSign = (lines: string[], at: PlacedSign, sign: Sign) => lines.splice(at.from, at.to - at.from, at.indent + signLine(sign));

function replaceStopped(lines: string[], front: PlacedFront, line: string | null) {
  if (front.stoppedAt !== null) lines.splice(front.stoppedAt, 1, ...(line === null ? [] : [line]));
  else if (line !== null) lines.splice((front.goalAt ?? front.at) + 1, 0, line);
}

// null when the file has no such front, or the front no such sign. Session 0 (before
// play) leaves the session out.
export function markSign(markdown: string, front: string, sign: string, done: boolean, session: number): string | null {
  let found = false;
  const next = editLines(markdown, lines => {
    const at = place(lines).find(f => f.name === front)?.signs.find(s => s.text === sign);
    if (!at) return;
    found = true;
    if (at.done !== done) replaceSign(lines, at, { text: sign, done, session: done ? session : null });
  });
  return found ? next : null;
}

export function setStopped(markdown: string, front: string, stopped: boolean, session: number): string | null {
  let found = false;
  const next = editLines(markdown, lines => {
    const at = place(lines).find(f => f.name === front);
    if (!at) return;
    found = true;
    if (at.stopped !== stopped) replaceStopped(lines, at, stopped ? `- **Stopped**: ${session ? sessionId(session) : 'yes'}` : null);
  });
  return found ? next : null;
}

// Takes marks and Stopped lines from another version of the file, for the fronts and
// signs with the same text. `takeSign` and `takeStopped` say when the other one wins.
function takeMarks(
  markdown: string,
  from: string,
  takeSign: (sign: Sign, other: Sign, front: string) => boolean,
  takeStopped: (front: Front, other: Front) => boolean,
): string {
  const fromLines = from.split(/\r?\n/);
  const others = place(fromLines);
  return editLines(markdown, lines => {
    // From the last line up, so earlier positions stay valid
    for (const front of place(lines).reverse()) {
      const other = others.find(f => f.name === front.name);
      if (!other) continue;
      for (const sign of [...front.signs].reverse()) {
        const mark = other.signs.find(s => s.text === sign.text);
        if (mark && !sameMark(mark, sign) && takeSign(sign, mark, front.name)) replaceSign(lines, sign, mark);
      }
      // Found again: a sign written on two lines may have become one
      if (other.stopped !== front.stopped && takeStopped(front, other)) {
        replaceStopped(lines, place(lines).find(f => f.at === front.at)!, other.stopped ? fromLines[other.stoppedAt!] : null);
      }
    }
  });
}

const sameMark = (a: Sign, b: Sign) => a.done === b.done && a.session === b.session;

// Signs ticked and fronts stopped in + Session stay so when an older draft is saved over
// the file. What the DM changed in the draft itself, compared with the text it started
// from (`base`), wins over the file.
export function keepFrontMarks(draft: string, onDisk: string, base = ''): string {
  const start = parseFronts(base);
  const before = (name: string) => start.find(f => f.name === name);
  return takeMarks(
    draft,
    onDisk,
    (sign, _mark, front) => {
      const old = before(front)?.signs.find(s => s.text === sign.text);
      return !old || sameMark(old, sign);
    },
    front => (before(front.name)?.stopped ?? front.stopped) === front.stopped,
  );
}

// An accepted AI proposal may add marks, never remove one: it may be older than the
// latest ticks, or have left them out
export const carryFrontMarks = (next: string, before: string): string =>
  takeMarks(next, before, (_sign, mark) => mark.done, (_front, other) => other.stopped);
