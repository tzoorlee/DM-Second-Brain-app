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

const ENTRY = /^(?:\d+\.|-)\s+([^():]+?)\s*(?:\(([^)]*)\))?\s*:\s*(?:(\d{1,3}) days?|festival(?:, every (\d{1,3}) years)?)\s*$/;
const LIST = /^\s*(?:\d+\.|-)\s+(.+)$/;

export function parseCalendar(text: string): Calendar {
  const { Year, Months } = getSections(text, [...CALENDAR_HEADINGS]);
  const field = (label: string) => new RegExp(`^- \\*\\*${label}\\*\\*:[ \\t]*(.*)$`, 'm').exec(Year)?.[1].trim() ?? '';
  const entries = Months.split('\n').flatMap((line): CalendarEntry[] => {
    const m = ENTRY.exec(line.trim());
    if (m) return [{ name: m[1], also: m[2]?.trim() ?? '', days: m[3] ? Number(m[3]) : null, every: Number(m[4] ?? 1) || 1 }];
    // Written by hand, "3. Brumaio": a month of 30 days
    const name = clean(LIST.exec(line)?.[1] ?? '');
    return name ? [{ name, also: '', days: 30, every: 1 }] : [];
  });
  return {
    era: field('Era'),
    year: field('Current year'),
    weekdays: field('Weekdays').split(',').map(d => d.trim()).filter(Boolean),
    entries,
  };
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

export function writeCalendar(calendar: Calendar): string {
  return `## Year
- **Era**: ${line(calendar.era)}
- **Current year**: ${line(calendar.year)}
- **Weekdays**: ${calendar.weekdays.map(line).filter(Boolean).join(', ')}

## Months
${monthLines(calendar.entries)}`;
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
  const block = monthsBlock(calendar);
  const parts = page.replace(/\r\n/g, '\n').split(/^(?=## )/m);
  const at = parts.findIndex(p => /^## (Months|Mesi)\b/i.test(p));
  if (at !== -1) parts[at] = `${block}\n`;
  else {
    const secrets = parts.findIndex(p => p.startsWith('## Secrets'));
    const where = secrets === -1 ? parts.length : secrets;
    if (where > 0) parts[where - 1] = parts[where - 1].replace(/\n*$/, '\n\n');
    parts.splice(where, 0, `${block}\n`);
  }
  return parts.join('').replace(/\n*$/, '\n');
}
