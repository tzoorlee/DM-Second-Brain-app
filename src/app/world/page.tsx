'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import DiffView from '../components/ingest/DiffView';
import { useSecretsMode } from '../components/secrets-mode';
import Where from '../components/Where';
import { countOf, WorldChange, WorldNews, worldNews } from '../components/world-api';

const WHY = {
  known: 'The players can read this page. It never changed here, only in the world.',
  changed: 'It is not as the world gave it: it changed here, or you kept yours, and then it changed in the world.',
  removed: 'You removed it from this campaign, and the world has changed it since.',
};

const keyOf = (c: WorldChange) => `${c.kind}/${c.id}`;

// "The world has changed": what only the DM can settle, one thing at a time
export default function WorldPage() {
  const [mode] = useSecretsMode();
  const [news, setNews] = useState<WorldNews | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (mode !== 'dm') return;
    const load = async () => {
      try {
        setNews(await worldNews());
      } catch (err) {
        setError((err as Error).message);
      }
    };
    load();
  }, [mode]);

  return (
    <div className="world-page">
      <header className="studio-header glass">
        <Link href="/" className="studio-back">← Dashboard</Link>
        <h1>The world has changed</h1>
        <Where />
      </header>
      {mode !== 'dm' ? (
        <main className="glass world-changes"><p>Player Safe is on: go back to DM view to see what changed in the world.</p></main>
      ) : (
        <main className="glass world-changes">
          {error && <p className="studio-error" role="alert">{error}</p>}
          {news && news.world === null && <p>What is open is not a campaign set in a world, so there is nothing to follow.</p>}
          {news?.waiting && <p role="note">An ingest is open: <Link href="/ingest" className="link-button">finish or discard it</Link> before taking anything from the world.</p>}
          {news?.problems.map(p => <p key={p} role="note">{p}</p>)}
          {news?.world && !(news.waiting && !news.changes.length) && (
            <p role="status">
              {news.changes.length ? `${countOf(news.changes.length, 'thing')} to decide. Your answer holds until the world changes it again.` : 'Nothing to decide: this campaign is up to date with its world.'}
            </p>
          )}
          {!!news?.held && <p role="note">{countOf(news.held, 'page or map', 'pages and maps')} changed in the world because of what another group did. {news.held === 1 ? 'It stays' : 'They stay'} here as before: choosing those facts one by one comes in the next version.</p>}
          <ul>
            {news?.changes.map(c => (
              <li key={`${keyOf(c)}/${c.stamp}`}>
                <Change change={c} locked={news.waiting} onSettled={next => { setNews(next); setError(''); }} />
              </li>
            ))}
          </ul>
        </main>
      )}
    </div>
  );
}

function Change({ change, locked, onSettled }: { change: WorldChange; locked: boolean; onSettled: (news: WorldNews) => void }) {
  const page = change.kind === 'page' ? change : null;
  // What changed in the world since, or what would change here
  const [view, setView] = useState<'world' | 'here'>(page?.why === 'changed' && page.base !== null ? 'world' : 'here');
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const settle = async (choice: 'mine' | 'world' | 'text') => {
    setBusy(true);
    setError('');
    try {
      onSettled(await worldNews({ kind: change.kind, id: change.id, stamp: change.stamp, choice, ...(choice === 'text' ? { text: text ?? '' } : {}) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const off = busy || locked;
  const image = (src: string, label: string) => (
    <figure>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} />
      <figcaption>{label}</figcaption>
    </figure>
  );

  return (
    <article className="world-change">
      <h2>{change.title} <span className="campaign-id">{page ? page.id : 'map'}</span></h2>
      <p>
        {page || change.why === 'removed' ? WHY[change.why] : 'You showed, explored, locked or changed this map here, and it changed in the world.'}
        {page?.known && page.why === 'changed' && ' The players can read it.'}
        {page?.known && ' If you take the world’s, they will read all of it but its Secrets: look at what would change here first.'}
      </p>
      {page && text === null && (
        <>
          {page.why === 'changed' && page.base !== null && (
            <div className="world-change-views" role="group" aria-label="What to compare">
              <button type="button" className={view === 'world' ? undefined : 'secondary'} aria-pressed={view === 'world'} onClick={() => setView('world')}>What changed in the world</button>
              <button type="button" className={view === 'here' ? undefined : 'secondary'} aria-pressed={view === 'here'} onClick={() => setView('here')}>What would change here</button>
            </div>
          )}
          <DiffView before={view === 'world' ? page.base : page.mine} after={page.world} />
        </>
      )}
      {page && text !== null && <textarea aria-label={`Text of ${page.title}`} value={text} onChange={e => setText(e.target.value)} rows={20} disabled={busy} />}
      {change.kind === 'map' && (
        <div className="world-change-maps">
          {change.why !== 'removed' && image(`/api/atlas/image?id=${change.id}&mode=dm`, 'Here')}
          {image(`/api/world/image?id=${change.id}&mode=dm&v=${change.stamp.slice(0, 8)}`, 'In the world')}
        </div>
      )}
      {change.kind === 'map' && change.why !== 'removed' && <p className="campaign-form-hint">Taking the world’s adds a version: yours stays in the map’s history. It is hidden from the players until you show it again, and names marked known go back to unknown.</p>}
      {error && <p className="studio-error" role="alert">{error}</p>}
      <div className="campaign-form-row">
        {text === null ? (
          <>
            <button type="button" className="secondary" disabled={off} onClick={() => settle('mine')}>{change.why === 'removed' ? 'Leave it out' : 'Keep mine'}</button>
            <button type="button" disabled={off} onClick={() => settle('world')}>{change.why === 'removed' ? 'Bring it back' : 'Take the world’s'}</button>
            {page && page.mine !== null && <button type="button" className="secondary" disabled={off} onClick={() => setText(page.mine)}>Write it by hand…</button>}
          </>
        ) : (
          <>
            <button type="button" disabled={off || !text.trim()} onClick={() => settle('text')}>Save this text</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setText(null)}>Cancel</button>
          </>
        )}
      </div>
    </article>
  );
}
