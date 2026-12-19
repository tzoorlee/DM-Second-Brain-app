import { describe, expect, it } from 'vitest';
import { dateNames, dateWarning, EMPTY_CALENDAR, HARPTOS, parseCalendar, withMonths, writeCalendar } from '../src/app/utils/calendar-format';

describe('calendar', () => {
  it('reads back what it writes', () => {
    expect(parseCalendar(writeCalendar(HARPTOS))).toEqual(HARPTOS);
    expect(parseCalendar(writeCalendar(EMPTY_CALENDAR))).toEqual(EMPTY_CALENDAR);
    const own = { era: 'Dopo il Diluvio', year: '812', weekdays: ['Lunedì', 'Mercatì'], entries: [{ name: 'Brumaio', also: 'la Nebbia', days: 31, every: 1 }] };
    expect(parseCalendar(writeCalendar(own))).toEqual(own);
    expect(writeCalendar(own)).toContain('1. Brumaio (la Nebbia): 31 days\n');
  });

  it('numbers months only, and writes a festival as a single day', () => {
    const text = writeCalendar(HARPTOS);
    expect(text).toContain('1. Hammer (Deepwinter): 30 days\n- Midwinter: festival\n2. Alturiak');
    expect(text).toContain('- Shieldmeet: festival, every 4 years\n');
    expect(HARPTOS.entries.filter(e => e.days !== null)).toHaveLength(12);
  });

  it('takes lines written by hand and drops what would break the format', () => {
    const { entries } = parseCalendar('## Months (nostri)\n1. Brumaio\n2) no\n- Nevoso – 1 day\n- In winter: nobody travels\n\ntext\n');
    expect(entries).toEqual([{ name: 'Brumaio', also: '', days: 30, every: 1 }, { name: 'Nevoso', also: '', days: 1, every: 1 }]);
    const odd = writeCalendar({ ...EMPTY_CALENDAR, entries: [{ name: 'A (b): c\nd', also: '', days: 30, every: 1 }, { name: ' ', also: '', days: 30, every: 1 }] });
    expect(parseCalendar(odd).entries.map(e => e.name)).toEqual(['A b c d']);
  });

  it('keeps what else the DM wrote in the file', () => {
    const draft = 'Intro.\n\n## Year\n- **Era**: x\nA note.\n\n## Months (mine)\n1. Brumaio\n- In winter: nobody travels\n\n## Festivals\n- Lanterne\n';
    const next = writeCalendar({ ...parseCalendar(draft), year: '812' }, draft);
    for (const kept of ['Intro.', 'A note.', '- In winter: nobody travels', '## Festivals\n- Lanterne']) expect(next).toContain(kept);
    expect(next).toContain('- **Current year**: 812\n');
    expect(next).toContain('## Months\n1. Brumaio: 30 days\n');
    expect(writeCalendar(parseCalendar(next), next)).toBe(next);
  });

  it('warns of a date the calendar does not have', () => {
    const names = dateNames(HARPTOS);
    for (const ok of ['1492-Kythorn-10', '1492-kythorn-10', '1492-Midwinter', '1492-Feast of the Moon', '']) expect(dateWarning(names, ok)).toBeNull();
    expect(dateWarning(names, '812-Brumaio-3')).toContain('"Brumaio"');
    expect(dateWarning(names, '1492')).toContain('1492-Hammer-3');
    expect(dateWarning([], '812-Brumaio-3')).toBeNull();
  });

  it('replaces the months of the wiki page and nothing else', () => {
    const page = '---\ntype: world\n---\n\n# Calendar\n\n## Date format in the log\nx\n\n## Months (Calendar of Harptos)\n1. Hammer\n\n## Secrets (DM only)\n- s\n';
    const next = withMonths(page, { ...EMPTY_CALENDAR, entries: [{ name: 'Brumaio', also: '', days: 30, every: 1 }] });
    expect(next).toBe('---\ntype: world\n---\n\n# Calendar\n\n## Date format in the log\nx\n\n## Months\n1. Brumaio: 30 days\n\n## Secrets (DM only)\n- s\n');
    expect(withMonths(next, { ...EMPTY_CALENDAR, entries: [{ name: 'Brumaio', also: '', days: 30, every: 1 }] })).toBe(next);
    expect(withMonths('# C\n\n## Secrets (DM only)\n- s\n', HARPTOS).indexOf('## Months')).toBeLessThan(withMonths('# C\n\n## Secrets (DM only)\n- s\n', HARPTOS).indexOf('## Secrets'));
  });
});
