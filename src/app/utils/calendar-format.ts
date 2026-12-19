import { getSections } from './worldbible';

// raw/worldbuilding/calendar.md: the months of the world, in order. `## Year`, `## Months`,
// the bold labels, "days" and "festival" are a file format, in English whatever the
// campaign's language. The order of the months is what lets two dates be compared.

export interface CalendarEntry {
  name: string;
  // What people call it too
  also: string;
  // null for a festival: a single day between two months
  days: number | null;
  // A festival held only every so many years; 1 for every year
  every: number;
}

export interface Calendar {
  era: string;
  year: string;
  weekdays: string[];
  entries: CalendarEntry[];
}

export const CALENDAR_FILE = 'raw/worldbuilding/calendar.md';
export const CALENDAR_HEADINGS = ['Year', 'Months'] as const;
export const EMPTY_CALENDAR: Calendar = { era: '', year: '', weekdays: [], entries: [] };

const month = (name: string, also: string): CalendarEntry => ({ name, also, days: 30, every: 1 });
const festival = (name: string, every = 1): CalendarEntry => ({ name, also: '', days: null, every });

export const HARPTOS: Calendar = {
  era: 'DR', year: '1492', weekdays: [],
  entries: [
    month('Hammer', 'Deepwinter'), festival('Midwinter'), month('Alturiak', 'The Claw of Winter'), month('Ches', 'The Claw of the Sunsets'),
    month('Tarsakh', 'The Claw of the Storms'), festival('Greengrass'), month('Mirtul', 'The Melting'), month('Kythorn', 'The Time of Flowers'),
    month('Flamerule', 'Summertide'), festival('Midsummer'), festival('Shieldmeet', 4), month('Eleasis', 'Highsun'), month('Eleint', 'The Fading'),
    festival('Highharvestide'), month('Marpenoth', 'Leaffall'), month('Uktar', 'The Rotting'), festival('Feast of the Moon'), month('Nightal', 'The Drawing Down'),
  ],
};

// Brackets and colons separate the parts of a line
const clean = (text: string) => text.replace(/[():\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

const ENTRY = /^(?:\d+\.|-)\s+([^():]+?)\s*(?:\(([^)]*)\))?\s*(?::|\s[–—-]\s)\s*(?:(\d{1,3}) days?|festival(?:, every (\d{1,3}) years)?)\s*$/;
// Written by hand, "3. Brumaio": a month of 30 days
const BARE = /^\d+\.\s+([^():\d]+?)\s*$/;

// Lines in no known form are the DM's notes: left alone, and no month
function entryOf(line: string): CalendarEntry | null {
  const m = ENTRY.exec(line.trim());
  if (m) return { name: m[1], also: m[2]?.trim() ?? '', days: m[3] ? Number(m[3]) : null, every: Number(m[4] ?? 1) || 1 };
  const name = BARE.exec(line.trim())?.[1];
  return name ? { name, also: '', days: 30, every: 1 } : null;
}

const YEAR_LINE = /^- \*\*(Era|Current year|Weekdays)\*\*:/;

// "## Months (of the valley)" is the months too
const partsOf = (text: string) => text.replace(/\r\n/g, '\n').split(/^(?=## )/m);
const headed = (word: string) => new RegExp(`^## ${word}\\b`, 'i');
const bodyOf = (text: string, word: string) => (partsOf(text).find(p => headed(word).test(p)) ?? '').split('\n').slice(1);

export function parseCalendar(text: string): Calendar {
  const year = bodyOf(text, 'Year').join('\n');
  const field = (label: string) => new RegExp(`^- \\*\\*${label}\\*\\*:[ \\t]*(.*)$`, 'm').exec(year)?.[1].trim() ?? '';
  return {
    era: field('Era'),
    year: field('Current year'),
    weekdays: splitWeekdays(field('Weekdays')),
    entries: bodyOf(text, 'Months').map(entryOf).filter(e => e !== null),
  };
}

export const splitWeekdays = (text: string) => text.split(',').map(d => d.trim()).filter(Boolean);

// Puts `lines` in place of those `mine` finds under "## <word>", and keeps the others after them
function fill(parts: string[], heading: RegExp, word: string, lines: string, mine: (line: string) => boolean): void {
  const at = parts.findIndex(p => heading.test(p));
  if (at === -1) {
    const secrets = parts.findIndex(p => p.startsWith('## Secrets'));
    const where = secrets === -1 ? parts.length : secrets;
    if (where > 0) parts[where - 1] = parts[where - 1].replace(/\n*$/, '\n\n');
    parts.splice(where, 0, `## ${word}\n${lines}${where < parts.length ? '\n' : ''}`);
    return;
  }
  const kept = parts[at].split('\n').slice(1).filter(l => !mine(l)).join('\n').replace(/^\n+|\n+$/g, '');
  parts[at] = `## ${word}\n${lines}${kept ? `\n${kept}\n` : ''}${at < parts.length - 1 ? '\n' : ''}`;
}

function monthLines(entries: CalendarEntry[]): string {
  let number = 0;
  return entries
    .filter(e => clean(e.name))
    .map(e => {
      const name = `${clean(e.name)}${clean(e.also) ? ` (${clean(e.also)})` : ''}`;
      if (e.days === null) return `- ${name}: festival${e.every > 1 ? `, every ${e.every} years` : ''}\n`;
      return `${++number}. ${name}: ${e.days} days\n`;
    })
    .join('');
}

const line = (text: string) => text.replace(/[\r\n]+/g, ' ').trim();

// The draft with this calendar in it. What else the DM wrote there stays.
export function writeCalendar(calendar: Calendar, draft = ''): string {
  const parts = draft.trim() ? partsOf(draft) : ['## Year\n', '## Months\n'];
  const year = `- **Era**: ${line(calendar.era)}
- **Current year**: ${line(calendar.year)}
- **Weekdays**: ${calendar.weekdays.map(line).filter(Boolean).join(', ')}
`;
  fill(parts, headed('Year'), 'Year', year, l => YEAR_LINE.test(l));
  fill(parts, headed('Months'), 'Months', monthLines(calendar.entries), l => entryOf(l) !== null);
  return parts.join('');
}

// What a field for a date offers and checks against
export const dateNames = (calendar: Calendar) => calendar.entries.map(e => e.name);

// "812-Brumaio-3", or a festival "1492-Midwinter". Only warns: dates already written stay.
export function dateWarning(names: string[], date: string): string | null {
  const text = date.trim();
  if (!names.length || !text) return null;
  const rest = /^[^-]+-(.+)$/.exec(text)?.[1];
  const example = `${/^\d+/.exec(text)?.[0] ?? '812'}-${names[0]}-3`;
  if (!rest) return `Write it like ${example}.`;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (names.some(n => same(n, rest) || same(n, rest.replace(/-\d{1,3}$/, '')))) return null;
  return `"${rest.replace(/-\d{1,3}$/, '')}" is not in the calendar of this world.`;
}

// The section as it stands in both files
export const monthsBlock = (calendar: Calendar) => `## Months\n${monthLines(calendar.entries)}`;

// Whether a wiki page holds the months exactly as the calendar lists them
export function hasMonths(page: string, calendar: Calendar): boolean {
  const body = getSections(page, ['Months']).Months;
  return `## Months\n${body.trim()}` === monthsBlock(calendar).trim();
}

// Puts the months in wiki/world/calendar.md, which is born with those of Harptos. The rest
// of the page, its Secrets too, stays as it is.
export function withMonths(page: string, calendar: Calendar): string {
  const parts = partsOf(page);
  fill(parts, /^## (Months|Mesi)\b/i, 'Months', monthLines(calendar.entries), l => /^(\d+\.|-)\s/.test(l));
  return parts.join('').replace(/\n*$/, '\n');
}

// Which of two dates comes first: below 0, 0 or above. null when it can't be told: a date
// written another way, or a month the calendar doesn't have. With no day, the whole month.
export function compareDates(calendar: Calendar, a: string, b: string): number | null {
  const parse = (date: string) => {
    const m = /^(-?\d+)-(.+?)(?:-(\d{1,3}))?$/.exec(date.trim());
    if (!m) return null;
    const name = m[2].trim().toLowerCase();
    const month = calendar.entries.findIndex(e => [e.name, e.also].some(n => n && n.toLowerCase() === name));
    return month === -1 ? null : { year: Number(m[1]), month, day: m[3] === undefined ? null : Number(m[3]) };
  };
  const [x, y] = [parse(a), parse(b)];
  if (!x || !y) return null;
  return x.year - y.year || x.month - y.month || (x.day === null || y.day === null ? 0 : x.day - y.day);
}
