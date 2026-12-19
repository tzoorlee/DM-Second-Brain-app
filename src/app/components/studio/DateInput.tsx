import { useId } from 'react';
import { dateWarning } from '../../utils/calendar-format';
import { useT } from '../../i18n/lang';

// A date in the world: offers the months of its calendar, and warns of one it doesn't have
export default function DateInput({ value, names, onChange }: { value: string; names: string[]; onChange: (value: string) => void }) {
  const t = useT();
  const id = useId();
  const warning = dateWarning(names, value);
  const year = /^([^-]+)-/.exec(value)?.[1] ?? /^\d+$/.exec(value.trim())?.[0];
  return (
    <>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={names.length ? `812-${names[0]}-3` : '1492-Kythorn-10'}
        list={names.length ? `${id}-names` : undefined}
        aria-describedby={warning ? `${id}-warning` : undefined}
      />
      {names.length > 0 && <datalist id={`${id}-names`}>{names.map(n => <option key={n} value={`${year ?? ''}${year ? '-' : ''}${n}`} />)}</datalist>}
      {warning && <span id={`${id}-warning`} className="date-warning">{t(warning)}</span>}
    </>
  );
}
