'use client';

import { useEffect, useState } from 'react';
import type { CheckView } from '../../utils/atlas-check';
import { Finding, readable } from '../../utils/map-check';
import { atlasApi } from './api';
import type { Fix } from './check-fix';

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
      ? 'The page tells players of it; the map keeps it secret.'
      : f.kind === 'shown'
        ? `Players see ${kind === 'city' ? 'this name' : 'it on the map'}, but only the page’s secrets name it.`
        : f.kind === 'absent'
          ? 'The page never names it.'
          : `The page names it, the map lacks it.${f.why ? ` ${f.why}` : ''}`;
  const button = (f: Finding, how: Fix, label: string) => <button type="button" className="secondary" disabled={off} onClick={() => onFix([f], how)}>{label}</button>;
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
      {!f.fix && <span>Its whole floor or level is secret: change that in the editor.</span>}
      <div className="atlas-actions">
        {!locked && fixes(f)}
        <button type="button" className="secondary" disabled={off} onClick={() => ignore([f])}>Ignore</button>
      </div>
    </li>
  );

  const guessed = check?.findings.filter(f => f.kind === 'absent' && f.guess) ?? [];
  const missing = check?.findings.filter(f => f.kind === 'missing') ?? [];
  const main = check?.findings.filter(f => !guessed.includes(f)) ?? [];

  return (
    <section className="atlas-check-box" aria-label="Map and page">
      <h3>Map and page</h3>
      {error && <p className="studio-error" role="alert">{error}</p>}
      {check && (
        <>
          <p className="atlas-hint">
            {check.findings.length
              ? `Where they say different things. ${locked ? 'The map is locked: unlock it to correct it.' : 'A correction opens the editor: look at it, then save.'}`
              : check.looked === 'now' ? 'They agree, and the AI found nothing missing.' : 'The names on the map agree with the page.'}
          </p>
          {main.length > 0 && <ul className="atlas-findings">{main.map(row)}</ul>}
          {!locked && missing.length > 1 && <button type="button" className="secondary" disabled={off} onClick={() => onFix(missing, 'add')}>Add them all with the AI</button>}
          {guessed.length > 0 && (
            <details>
              <summary>Guessed by the AI, not in the page ({guessed.length})</summary>
              <ul className="atlas-findings">{guessed.map(row)}</ul>
              <button type="button" className="secondary" disabled={off} onClick={() => ignore(guessed)}>Ignore all</button>
            </details>
          )}
          {check.looked === 'before' && <p className="atlas-hint">The map or the page has changed since the AI looked.</p>}
          <button type="button" className="secondary" disabled={off} title="The AI reads the page and the map’s plan" onClick={() => ask('look', atlasApi.lookForMissing(mapId))}>
            {asking === 'look' ? 'The AI is reading the page…' : check.looked === 'never' ? 'Look for what is missing' : 'Look again for what is missing'}
          </button>
        </>
      )}
    </section>
  );
}
