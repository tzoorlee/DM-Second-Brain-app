'use client';

import { useState } from 'react';
import type { AtlasAction } from '../../api/atlas/route';
import type { MapView } from '../../utils/atlas';
import { useT } from '../../i18n/lang';
import { appNote } from '../../i18n/source-title';

interface HistoryPanelProps {
  map: MapView;
  busy: boolean;
  // The older version shown on the map, or null for now
  viewing: number | null;
  onView: (n: number | null) => void;
  onChange: (action: AtlasAction) => Promise<boolean>;
}

// What the note form is for
type Asking = { kind: 'lock' | 'save-version' } | { kind: 'restore'; n: number };

// Lock, Unlock, Save version and the history of the open map, in DM view only
export default function HistoryPanel({ map, busy, viewing, onView, onChange }: HistoryPanelProps) {
  const t = useT();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [date, setDate] = useState('');
  const [what, setWhat] = useState('');
  // Cancel changes throws away every change since Unlock: asked first
  const [cancelling, setCancelling] = useState(false);
  const history = map.history ?? [];
  const last = history[history.length - 1];
  const shown = history.find(v => v.n === viewing) ?? null;

  const ask = (next: Asking, prefill: { date: string; what: string }) => {
    setAsking(next);
    setDate(prefill.date);
    setWhat(prefill.what);
  };

  const send = async () => {
    if (!asking) return;
    const note = { id: map.id, date, what };
    const done = await onChange(asking.kind === 'restore' ? { action: 'restore', n: asking.n, ...note } : { action: asking.kind, ...note });
    if (done) setAsking(null);
  };

  const form = asking && (
    <form
      className="atlas-note"
      onSubmit={e => {
        e.preventDefault();
        send();
      }}
    >
      <label>
        {t('Date in the world')}
        <input value={date} maxLength={60} onChange={e => setDate(e.target.value)} placeholder={t('As your campaign writes it')} />
      </label>
      <label>
        {t('What happened')}
        <textarea value={what} maxLength={300} required rows={3} onChange={e => setWhat(e.target.value)} />
      </label>
      <div className="atlas-chosen">
        <button type="submit" disabled={busy || !what.trim()}>{asking.kind === 'lock' ? t('Lock') : asking.kind === 'restore' ? t('Restore') : t('Save version')}</button>
        <button type="button" className="secondary" onClick={() => setAsking(null)}>{t('Cancel')}</button>
      </div>
    </form>
  );

  return (
    <section className="atlas-history" aria-label={t('History')}>
      {map.locked ? (
        <div className="atlas-chosen">
          <strong>{t('🔒 Locked')}</strong>
          <button type="button" className="secondary" disabled={busy} onClick={() => onChange({ action: 'unlock', id: map.id })}>{t('Unlock')}</button>
        </div>
      ) : last ? (
        <>
          <div className="atlas-chosen">
            <strong>{t('Unlocked')}</strong>
            {map.correctable ? (
              <button type="button" disabled={busy || asking !== null} onClick={() => onChange({ action: 'finish-correction', id: map.id })}>{t('Finish correction')}</button>
            ) : (
              <button type="button" disabled={busy || asking !== null} onClick={() => ask({ kind: 'save-version' }, { date: last.date, what: '' })}>{t('Save version…')}</button>
            )}
            <button type="button" className="secondary" disabled={busy} onClick={() => setCancelling(true)}>{t('Cancel changes')}</button>
          </div>
          {cancelling && (
            <div className="atlas-chosen">
              <span>{t.x('Throw away every change since you unlocked, and put back v{n}?', { n: last.n })}</span>
              <button type="button" disabled={busy} onClick={async () => setCancelling(!(await onChange({ action: 'cancel', id: map.id })))}>{t('Throw them away')}</button>
              <button type="button" className="secondary" onClick={() => setCancelling(false)}>{t('Keep them')}</button>
            </div>
          )}
          <p className="atlas-hint">
            {map.correctable
              ? t('Being corrected for the World Studio: no session was played since this step was approved, so Finish correction rewrites version 1 instead of adding one.')
              : t('Change the map, then save it as a new version with its date. Cancel changes puts back the last version, as if you never unlocked.')}
          </p>
        </>
      ) : (
        <>
          <button type="button" className="secondary" disabled={busy || asking !== null} onClick={() => ask({ kind: 'lock' }, { date: '', what: 'Decided' })}>{t('🔒 Lock')}</button>
          <p className="atlas-hint">{t('A locked map can\'t change by accident. To change it, unlock it and save a new version, with the date in the world and what happened.')}</p>
        </>
      )}
      {form}
      {history.length > 0 && (
        <>
          <h3>{t.x('History ({n})', { n: history.length })}</h3>
          <ol className="atlas-versions">
            {[...history].reverse().map(v => {
              const now = v === last;
              const open = now ? viewing === null : viewing === v.n;
              return (
                <li key={v.n}>
                  <button type="button" className="secondary" aria-pressed={open} onClick={() => onView(now ? null : v.n)}>
                    <span>{open ? '●' : '○'} {now ? t('now') : `v${v.n}`}</span>
                    <small>{v.date}</small>
                    <span>{appNote(t, v.what)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {shown && shown !== last && (
            map.locked ? (
              <button type="button" disabled={busy || asking !== null} onClick={() => ask({ kind: 'restore', n: shown.n }, { date: last.date, what: `Back to v${shown.n}` })}>
                {t('Restore this one…')}
              </button>
            ) : (
              <p className="atlas-hint">{t('Lock the map again to restore this version.')}</p>
            )
          )}
        </>
      )}
    </section>
  );
}
