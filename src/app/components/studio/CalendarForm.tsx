import { useState } from 'react';
import { Calendar, CalendarEntry, HARPTOS, parseCalendar, splitWeekdays, writeCalendar } from '../../utils/calendar-format';

const newMonth = (n: number): CalendarEntry => ({ name: `Month ${n}`, also: '', days: 30, every: 1 });

interface Form {
  draft: string;
  calendar: Calendar;
  // As typed: "Mon, " is on its way to a second day
  weekdays: string;
  // One for each entry, so that a row moved keeps its fields
  keys: number[];
}

const formOf = (draft: string): Form => {
  const calendar = parseCalendar(draft);
  return { draft, calendar, weekdays: calendar.weekdays.join(', '), keys: calendar.entries.map((_, i) => i) };
};

// Can be empty while it is typed; the last number that fits counts
function NumberInput({ value, max, label, onChange }: { value: number; max: number; label: string; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="number"
      min={1}
      max={max}
      aria-label={label}
      value={typed ?? value}
      onChange={e => {
        setTyped(e.target.value);
        const n = Number(e.target.value);
        if (Number.isInteger(n) && n >= 1 && n <= max) onChange(n);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

// The Calendar step as a form; like BasicsForm it edits the draft's text. What is typed is
// kept here while it can't be in the draft yet, such as a month with no name.
export default function CalendarForm({ draft, onChange }: { draft: string; onChange: (draft: string) => void }) {
  const [saved, setSaved] = useState<Form | null>(null);
  // Another draft (a proposal accepted, the text edited by hand) is read again
  const form = saved?.draft === draft ? saved : formOf(draft);
  const { calendar, keys } = form;

  const change = (next: Calendar, more: Partial<Form> = {}) => {
    const text = writeCalendar(next, draft);
    setSaved({ ...form, calendar: next, ...more, draft: text });
    onChange(text);
  };
  const set = (patch: Partial<Calendar>) => change({ ...calendar, ...patch });
  const setEntries = (entries: CalendarEntry[], nextKeys = entries.map((_, i) => i)) => change({ ...calendar, entries }, { keys: nextKeys });
  const setEntry = (i: number, patch: Partial<CalendarEntry>) => setEntries(calendar.entries.map((e, k) => (k === i ? { ...e, ...patch } : e)), keys);
  const add = (entry: CalendarEntry) => setEntries([...calendar.entries, entry], [...keys, Math.max(-1, ...keys) + 1]);
  const move = (i: number, by: number, button: HTMLButtonElement) => {
    const swap = <T,>(list: T[]) => list.map((x, k) => (k === i ? list[i + by] : k === i + by ? list[i] : x));
    setEntries(swap(calendar.entries), swap(keys));
    // Moving the row in the page can drop the focus
    requestAnimationFrame(() => button.focus());
  };
  const months = calendar.entries.filter(e => e.days !== null).length;

  return (
    <div className="studio-form calendar-form">
      {calendar.entries.length === 0 && (
        <div className="calendar-start">
          <span>Start from</span>
          <button type="button" className="secondary" onClick={() => change({ ...HARPTOS, year: calendar.year || HARPTOS.year, era: calendar.era || HARPTOS.era, weekdays: calendar.weekdays }, { keys: HARPTOS.entries.map((_, i) => i) })}>Harptos (Forgotten Realms)</button>
          <button type="button" className="secondary" onClick={() => setEntries(Array.from({ length: 12 }, (_, i) => newMonth(i + 1)))}>Twelve months to name</button>
          <button type="button" className="secondary" onClick={() => add(newMonth(1))}>One month at a time</button>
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
        <input value={form.weekdays} onChange={e => change({ ...calendar, weekdays: splitWeekdays(e.target.value) }, { weekdays: e.target.value })} />
      </label>
      {calendar.entries.length > 0 && (
        <ol className="calendar-entries" aria-label="Months and festivals, in order">
          {calendar.entries.map((e, i) => {
            const label = e.name || (e.days === null ? 'festival' : 'month');
            return (
              <li key={keys[i]} className={e.days === null ? 'festival' : undefined}>
                <input aria-label={e.days === null ? 'Festival' : 'Month'} value={e.name} onChange={x => setEntry(i, { name: x.target.value })} />
                <input aria-label={`Another name for ${label}`} value={e.also} placeholder="other name" onChange={x => setEntry(i, { also: x.target.value })} />
                {e.days === null ? (
                  <label className="calendar-number">
                    festival, every <NumberInput value={e.every} max={100} label={`${label}: every how many years`} onChange={every => setEntry(i, { every })} /> y
                  </label>
                ) : (
                  <label className="calendar-number">
                    <NumberInput value={e.days} max={400} label={`Days of ${label}`} onChange={days => setEntry(i, { days })} /> days
                  </label>
                )}
                <span className="calendar-buttons">
                  <button type="button" className="secondary" disabled={i === 0} onClick={x => move(i, -1, x.currentTarget)} aria-label={`Move ${label} up`}>↑</button>
                  <button type="button" className="secondary" disabled={i === calendar.entries.length - 1} onClick={x => move(i, 1, x.currentTarget)} aria-label={`Move ${label} down`}>↓</button>
                  <button type="button" className="secondary" onClick={() => setEntries(calendar.entries.filter((_, k) => k !== i), keys.filter((_, k) => k !== i))} aria-label={`Remove ${label}`}>✕</button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <div className="calendar-start">
        <button type="button" className="secondary" onClick={() => add(newMonth(months + 1))}>+ Month</button>
        <button type="button" className="secondary" onClick={() => add({ name: 'Festival', also: '', days: null, every: 1 })}>+ Festival day</button>
      </div>
      <p className="campaign-form-hint">Dates are written 812-Brumaio-3, or 812-Midwinter for a festival. Dates already written don&apos;t change.</p>
    </div>
  );
}
