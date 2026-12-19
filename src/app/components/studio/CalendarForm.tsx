import { useState } from 'react';
import { Calendar, CalendarEntry, HARPTOS, parseCalendar, writeCalendar } from '../../utils/calendar-format';

const newMonth = (n: number): CalendarEntry => ({ name: `Month ${n}`, also: '', days: 30, every: 1 });

// The Calendar step as a form; like BasicsForm it edits the draft's text. What is typed is
// kept here while it doesn't parse yet (an empty name), and is dropped from the draft.
export default function CalendarForm({ draft, onChange }: { draft: string; onChange: (draft: string) => void }) {
  const [local, setLocal] = useState<{ draft: string; calendar: Calendar } | null>(null);
  const calendar = local?.draft === draft ? local.calendar : parseCalendar(draft);

  const change = (next: Calendar) => {
    const text = writeCalendar(next);
    setLocal({ draft: text, calendar: next });
    onChange(text);
  };
  const set = (patch: Partial<Calendar>) => change({ ...calendar, ...patch });
  const setEntry = (i: number, patch: Partial<CalendarEntry>) => set({ entries: calendar.entries.map((e, k) => (k === i ? { ...e, ...patch } : e)) });
  const move = (i: number, by: number) => {
    const entries = [...calendar.entries];
    [entries[i], entries[i + by]] = [entries[i + by], entries[i]];
    set({ entries });
  };
  const months = calendar.entries.filter(e => e.days !== null).length;
  const number = (value: string, max: number) => Math.min(max, Math.max(1, Math.floor(Number(value)) || 1));

  return (
    <div className="studio-form calendar-form">
      {calendar.entries.length === 0 && (
        <div className="calendar-start">
          <span>Start from</span>
          <button type="button" className="secondary" onClick={() => change({ ...HARPTOS, year: calendar.year || HARPTOS.year })}>Harptos (Forgotten Realms)</button>
          <button type="button" className="secondary" onClick={() => set({ entries: Array.from({ length: 12 }, (_, i) => newMonth(i + 1)) })}>Twelve months to name</button>
          <button type="button" className="secondary" onClick={() => set({ entries: [newMonth(1)] })}>One month at a time</button>
        </div>
      )}
      <label>
        Era
        <input value={calendar.era} onChange={e => set({ era: e.target.value })} placeholder="After the Flood" />
      </label>
      <label>
        Current year
        <input value={calendar.year} onChange={e => set({ year: e.target.value })} placeholder="812" />
      </label>
      <label>
        Weekdays, separated by commas
        <input
          key={calendar.weekdays.join()}
          defaultValue={calendar.weekdays.join(', ')}
          onBlur={e => {
            const weekdays = e.target.value.split(',').map(d => d.trim()).filter(Boolean);
            if (weekdays.join() !== calendar.weekdays.join()) set({ weekdays });
          }}
        />
      </label>
      {calendar.entries.length > 0 && (
        <ol className="calendar-entries" aria-label="Months and festivals, in order">
          {calendar.entries.map((e, i) => {
            const label = e.name || (e.days === null ? 'festival' : 'month');
            return (
              <li key={i} className={e.days === null ? 'festival' : undefined}>
                <input aria-label={e.days === null ? 'Festival' : 'Month'} value={e.name} onChange={x => setEntry(i, { name: x.target.value })} />
                <input aria-label={`Another name for ${label}`} value={e.also} placeholder="other name" onChange={x => setEntry(i, { also: x.target.value })} />
                {e.days === null ? (
                  <label className="calendar-number">
                    festival, every <input type="number" min={1} max={100} value={e.every} onChange={x => setEntry(i, { every: number(x.target.value, 100) })} aria-label={`${label}: every how many years`} /> y
                  </label>
                ) : (
                  <label className="calendar-number">
                    <input type="number" min={1} max={400} value={e.days} onChange={x => setEntry(i, { days: number(x.target.value, 400) })} aria-label={`Days of ${label}`} /> days
                  </label>
                )}
                <span className="calendar-buttons">
                  <button type="button" className="secondary" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${label} up`}>↑</button>
                  <button type="button" className="secondary" disabled={i === calendar.entries.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${label} down`}>↓</button>
                  <button type="button" className="secondary" onClick={() => set({ entries: calendar.entries.filter((_, k) => k !== i) })} aria-label={`Remove ${label}`}>✕</button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <div className="calendar-start">
        <button type="button" className="secondary" onClick={() => set({ entries: [...calendar.entries, newMonth(months + 1)] })}>+ Month</button>
        <button type="button" className="secondary" onClick={() => set({ entries: [...calendar.entries, { name: 'Festival', also: '', days: null, every: 1 }] })}>+ Festival day</button>
      </div>
      <p className="campaign-form-hint">Dates are written 812-Brumaio-3, or 812-Midwinter for a festival. Dates already written don&apos;t change.</p>
    </div>
  );
}
