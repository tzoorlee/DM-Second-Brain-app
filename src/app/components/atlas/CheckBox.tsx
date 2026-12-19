'use client';

import { useEffect, useState } from 'react';
import type { CheckView } from '../../utils/atlas-check';
import { Finding, readable } from '../../utils/map-check';
import { atlasApi } from './api';
import type { Fix } from './check-fix';
import { useT } from '../../i18n/lang';

interface CheckBoxProps {
  mapId: string;
  // Changes with the picture: what differs is read again
  v: number;
  kind: 'city' | 'rooms';
  locked: boolean;
  busy: boolean;
  // More than one only to add them together
  onFix: (findings: Finding[], how: Fix) => void;
}

// Map and page: where the open map and its page say different things, in DM view only.
// Nothing changes until the DM says so.
export default function CheckBox({ mapId, v, kind, locked, busy, onFix }: CheckBoxProps) {
  const t = useT();
  const [check, setCheck] = useState<CheckView | null>(null);
  const [asking, setAsking] = useState<'look' | 'ignore' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    atlasApi
      .readCheck(mapId)
      .then(read => live && setCheck(read))
      .catch(err => live && setError((err as Error).message));
    return () => {
      live = false;
    };
  }, [mapId, v]);

  const ask = async (what: 'look' | 'ignore', answer: Promise<CheckView>) => {
    setAsking(what);
    setError('');
    try {
      setCheck(await answer);
    } catch (err) {
      setError((err as Error).message);
    }
    setAsking(null);
  };
  const ignore = (findings: Finding[]) => ask('ignore', atlasApi.ignoreFindings(mapId, findings.map(f => f.key)));
  const off = busy || asking !== null;

  const says = (f: Finding) =>
    f.kind === 'told'
      ? t('The page tells players of it; the map keeps it secret.')
      : f.kind === 'shown'
        ? (kind === 'city' ? t('Players see this name, but only the page’s secrets name it.') : t('Players see it on the map, but only the page’s secrets name it.'))
        : f.kind === 'absent'
          ? t('The page never names it.')
          : `${t('The page names it, the map lacks it.')}${f.why ? ` ${f.why}` : ''}`;
  const button = (f: Finding, how: Fix, label: string) => <button type="button" className="secondary" disabled={off} onClick={() => onFix([f], how)}>{t(label)}</button>;
  const fixes = (f: Finding) =>
    f.kind === 'missing' ? button(f, 'add', 'Add it with the AI')
      : f.kind === 'absent' ? <>{button(f, 'open', 'Rename')}{button(f, 'remove', 'Remove')}</>
        : !f.fix ? button(f, 'open', 'Open it')
          : button(f, 'align', f.kind === 'told' ? 'Show it' : kind === 'city' ? 'Hide its name' : 'Make it secret');
  const row = (f: Finding) => (
    <li key={f.key}>
      <strong>{f.name}</strong>
      <span>{says(f)}</span>
      {f.quote && <q>{readable(f.quote)}</q>}
      {!f.fix && <span>{t('Its whole floor or level is secret: change that in the editor.')}</span>}
      <div className="atlas-actions">
        {!locked && fixes(f)}
        <button type="button" className="secondary" disabled={off} onClick={() => ignore([f])}>{t('Ignore')}</button>
      </div>
    </li>
  );

  const guessed = check?.findings.filter(f => f.kind === 'absent' && f.guess) ?? [];
  const missing = check?.findings.filter(f => f.kind === 'missing') ?? [];
  const main = check?.findings.filter(f => !guessed.includes(f)) ?? [];

  return (
    <section className="atlas-check-box" aria-label={t('Map and page')}>
      <h3>{t('Map and page')}</h3>
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
      {check && (
        <>
          <p className="atlas-hint">
            {check.findings.length
              ? `${t('Where they say different things.')} ${locked ? t('The map is locked: unlock it to correct it.') : t('A correction opens the editor: look at it, then save.')}`
              : check.looked === 'now' ? t('They agree, and the AI found nothing missing.') : t('The names on the map agree with the page.')}
          </p>
          {main.length > 0 && <ul className="atlas-findings">{main.map(row)}</ul>}
          {!locked && missing.length > 1 && <button type="button" className="secondary" disabled={off} onClick={() => onFix(missing, 'add')}>{t('Add them all with the AI')}</button>}
          {guessed.length > 0 && (
            <details>
              <summary>{t.x('Guessed by the AI, not in the page ({n})', { n: guessed.length })}</summary>
              <ul className="atlas-findings">{guessed.map(row)}</ul>
              <button type="button" className="secondary" disabled={off} onClick={() => ignore(guessed)}>{t('Ignore all')}</button>
            </details>
          )}
          {check.looked === 'before' && <p className="atlas-hint">{t('The map or the page has changed since the AI looked.')}</p>}
          <button type="button" className="secondary" disabled={off} title={t('The AI reads the page and the map’s plan')} onClick={() => ask('look', atlasApi.lookForMissing(mapId))}>
            {asking === 'look' ? t('The AI is reading the page…') : check.looked === 'never' ? t('Look for what is missing') : t('Look again for what is missing')}
          </button>
        </>
      )}
    </section>
  );
}
