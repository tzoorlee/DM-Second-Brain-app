'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { FrontsView, Suggestion } from '../../utils/fronts';
import type { Front } from '../../utils/fronts-format';
import { FrontsAction, studioApi } from './api';
import { T, useT } from '../../i18n/lang';

interface FrontsGroupProps {
  view: FrontsView;
  aiAvailable: boolean;
  onOpenItem: (n: number) => void;
  // An accepted suggestion may have created an interlude
  onChanged: () => void;
}

const sessionNote = (t: T, session: number | null) => (session ? ` · ${t('session {session}', { session })}` : '');

const MOVE = {
  'off-screen': (t: T, s: Suggestion) => t('It came true off-screen: {sign}', { sign: s.sign ?? '' }),
  'in-play': (t: T, s: Suggestion) => t('It came true in play: {sign}', { sign: s.sign ?? '' }),
  stopped: (t: T) => t('The party stopped this front.'),
};

// The fronts, first in "Where we left off". After a new recap the AI suggests how they
// moved; only the DM's answers change them.
export default function FrontsGroup({ view: initial, aiAvailable, onOpenItem, onChanged }: FrontsGroupProps) {
  const t = useT();
  const [view, setView] = useState(initial);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The off-screen suggestion waiting for its in-world date
  const [dating, setDating] = useState<string | null>(null);
  const [date, setDate] = useState('');

  const check = useCallback(async () => {
    setChecking(true);
    setCheckError('');
    try {
      setView(await studioApi.checkFronts());
    } catch (err) {
      setCheckError((err as Error).message);
    }
    setChecking(false);
  }, []);

  useEffect(() => {
    const init = async () => {
      if (initial.due && aiAvailable) await check();
    };
    init();
    // Once, when the plan opens: "Try again" repeats a failed check
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (action: FrontsAction) => {
    setBusy(true);
    setError('');
    try {
      const next = await studioApi.fronts(action);
      setView(next);
      setDating(null);
      setDate('');
      if (next.item !== null) onChanged();
    } catch (err) {
      setError((err as Error).message);
      // The file may have changed elsewhere: show it as it is
      await studioApi.brief().then(b => setView(b.fronts), () => {});
    }
    setBusy(false);
  };

  const accept = (s: Suggestion) => (s.kind === 'off-screen' ? setDating(s.id) : act({ action: 'accept', id: s.id }));

  const suggestion = (s: Suggestion) => (
    <div className="front-suggestion">
      <p>{s.front}: <strong>{MOVE[s.kind](t, s)}</strong></p>
      <p>{s.reason}</p>
      {dating === s.id ? (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            act({ action: 'accept', id: s.id, dateInWorld: date });
          }}
        >
          <label>
            {t('When, in the world')}
            <input value={date} onChange={e => setDate(e.target.value)} placeholder="1492-Flamerule-03" autoFocus />
          </label>
          <button type="submit" disabled={busy || !date.trim()}>{t('Draft the interlude')}</button>
          <button type="button" className="secondary" onClick={() => setDating(null)}>{t('Cancel')}</button>
        </form>
      ) : (
        <div className="front-actions">
          <button type="button" disabled={busy} onClick={() => accept(s)}>{t('Accept')}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => act({ action: 'dismiss', id: s.id })}>{t('Not yet')}</button>
        </div>
      )}
    </div>
  );

  const signRow = (front: Front, sign: Front['signs'][number], k = 0) => (
    <label key={`${k}-${sign.text}`} className="front-sign">
      <input type="checkbox" checked={sign.done} disabled={busy} onChange={e => act({ action: 'mark', front: front.name, sign: sign.text, done: e.target.checked })} />
      <span>{sign.text}<small>{sessionNote(t, sign.session)}</small></span>
    </label>
  );

  const row = (front: Front, i: number) => (
    <li key={`${i}-${front.name}`} className={`front ${front.state}`}>
      <div className="front-head">
        <strong>{front.name}</strong>
        {front.state !== 'active' && <small>{t(front.state)}{sessionNote(t, front.stoppedSession)}</small>}
        {front.state !== 'complete' && (
          <button type="button" className="secondary" disabled={busy} onClick={() => act({ action: 'stop', front: front.name, stopped: !front.stopped })} aria-label={front.stopped ? t('Resume {name}', { name: front.name }) : t('Stop {name}', { name: front.name })}>
            {front.stopped ? t('Resume') : t('Stop')}
          </button>
        )}
      </div>
      {front.state === 'active' && front.signs.filter(sign => !sign.done).slice(0, 1).map(sign => signRow(front, sign))}
      <details>
        <summary>{t.x('Goal and signs · {n}/{n2}', { n: front.signs.filter(sign => sign.done).length, n2: front.signs.length })}</summary>
        {front.goal && <small>{front.goal}</small>}
        {front.signs.map((sign, k) => signRow(front, sign, k))}
      </details>
      {view.reminders.filter(r => r.front === front.name).map(r => (
        <p key={r.item} className="front-reminder">
          {t('Interlude still to write:')}{' '}<button type="button" className="link-button" onClick={() => onOpenItem(r.item)}>{r.sign}</button>
        </p>
      ))}
    </li>
  );

  if (!view.fronts.length) return null;
  return (
    <details className="brief-group" open>
      <summary>{t('Fronts')}<span>{' '}{t.x('· {n} active', { n: view.fronts.filter(f => f.state === 'active').length })}</span></summary>
      {checking && <p className="front-note" role="status">{t('Checking the last sessions…')}</p>}
      {checkError && (
        <p className="studio-error" role="alert">
          {t(checkError)} <button type="button" className="secondary" onClick={check}>{t('Try again')}</button>
        </p>
      )}
      {view.skipped > 0 && <p className="front-note">{t.x('The last check read only the 5 latest recaps and left out {skipped}.', { skipped: view.skipped })}</p>}
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
      {view.suggestions.map(s => <div key={s.id}>{suggestion(s)}</div>)}
      <ul className="fronts">{view.fronts.map(row)}</ul>
    </details>
  );
}
