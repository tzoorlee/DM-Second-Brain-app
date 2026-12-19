'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import DiffView from '../components/ingest/DiffView';
import { useSecretsMode } from '../components/secrets-mode';
import Where from '../components/Where';
import { answerFact, NewsAnswer, NewsFact, WorldChange, WorldNews, worldNews, writeFacts } from '../components/world-api';
import { useT } from '../i18n/lang';
import { appNote } from '../i18n/source-title';

const WHY = {
  known: 'The players can read this page. It never changed here, only in the world.',
  changed: 'It is not as the world gave it: it changed here, or you kept yours, and then it changed in the world.',
  removed: 'You removed it from this campaign, and the world has changed it since.',
};

const keyOf = (c: WorldChange) => `${c.kind}/${c.id}`;

// "The world has changed": what only the DM can settle, one thing at a time
export default function WorldPage() {
  const t = useT();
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
        <Link href="/" className="studio-back">{t('← Dashboard')}</Link>
        <h1>{t('News from the world')}</h1>
        <Where />
      </header>
      {mode !== 'dm' ? (
        <main className="glass world-changes"><p>{t('Player Safe is on: go back to DM view to see what changed in the world.')}</p></main>
      ) : (
        <main className="glass world-changes">
          {error && <p className="studio-error" role="alert">{t(error)}</p>}
          {news && news.world === null && <p>{t('What is open is not a campaign set in a world, so there is nothing to follow.')}</p>}
          {news?.waiting && <p role="note">{t('An ingest is open:')}{' '}<Link href="/ingest" className="link-button">{t('finish or discard it')}</Link>{' '}{t('before taking anything from the world.')}</p>}
          {news?.problems.map(p => <p key={p} role="note">{t(p)}</p>)}
          {news && news.news.facts.length > 0 && <News news={news} onSettled={next => { setNews(next); setError(''); }} />}
          {news?.world && news.news.facts.length > 0 && <h2>{t('The world’s pages and maps')}</h2>}
          {news?.world && !(news.waiting && !news.changes.length) && (
            <p role="status">
              {news.changes.length ? t.n(news.changes.length, '{n} thing to decide. Your answer holds until the world changes it again.', '{n} things to decide. Your answer holds until the world changes it again.') : t('Nothing to decide: this campaign is up to date with its world.')}
            </p>
          )}
          {!!news?.held && <p role="note">{t.n(news.held, '{n} page or map changed in the world because of those facts. It stays here as before, until each fact has its answer.', '{n} pages and maps changed in the world because of those facts. They stay here as before, until each fact has its answer.')}</p>}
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

const STATE = {
  later: 'Not yet',
  postponed: 'After the next session',
  accepted: 'Accepted, to be written',
  writing: 'Accepted, to be written',
  written: 'In this campaign',
  ignored: 'Ignored',
};

// The facts other groups brought to the world, and the DM's answer to each
function News({ news: { campaign, news, waiting }, onSettled }: { news: WorldNews; onSettled: (news: WorldNews) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (call: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await call();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const answer = (id: string, value: NewsAnswer) => run(async () => onSettled(await answerFact(campaign, id, value)));
  const of = (...states: NewsFact['state'][]) => news.facts.filter(f => states.includes(f.state));
  const ask = of('ask');
  const wait = of('later', 'postponed');
  const write = of('accepted', 'writing');
  const done = of('written', 'ignored');
  const off = busy || waiting;
  const line = (f: NewsFact) => <><strong>{f.date}</strong> · {appNote(t, f.text)} <span className="campaign-form-hint">{t.x('From {from}.', { from: f.from })}</span></>;
  const button = (f: NewsFact, value: NewsAnswer, label: string) => <button type="button" className="link-button" disabled={off} onClick={() => answer(f.id, value)}>{t(label)}</button>;

  return (
    <section aria-label={t('What other groups did')}>
      <h2>{t('What other groups did')}</h2>
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
      <p role="status">{ask.length ? t.n(ask.length, '{n} fact to answer.', '{n} facts to answer.') : t('No fact waits for an answer.')}{news.present && ` ${t('This campaign’s present: {present}.', { present: news.present })}`}</p>
      <ul>
        {ask.map(f => (
          <li key={f.id}>
            <article className="world-change">
              <p>{line(f)}</p>
              {f.map && <p className="campaign-form-hint">{t('A map comes with it.')}</p>}
              {f.undated && <p className="world-fact-names" role="note">{t('Its date can’t be compared with this campaign’s present: has it happened yet?')}</p>}
              <div className="campaign-form-row" role="group" aria-label={t('Your answer')}>
                <button type="button" disabled={off} title={t('It is true here too, hidden from the players until they find out')} onClick={() => answer(f.id, 'accept')}>{t('Accept')}</button>
                <button type="button" className="secondary" disabled={off} title={t('Asked again after the next session')} onClick={() => answer(f.id, 'postpone')}>{t('Postpone')}</button>
                <button type="button" className="secondary" disabled={off} title={t('Here it never happened')} onClick={() => answer(f.id, 'ignore')}>{t('Ignore')}</button>
              </div>
            </article>
          </li>
        ))}
      </ul>
      {write.length > 0 && (
        <div className="world-due">
          <p>{t('Accepted, to be written in this campaign, where its pages are no longer as the world gave them, or other facts on them wait:')}</p>
          <ul className="world-facts-closed">{write.map(f => <li key={f.id}>{line(f)} {f.arrived ? <span className="campaign-form-hint">{t('Some of its pages are already here.')}</span> : button(f, 'ignore', 'Ignore it instead')}</li>)}</ul>
          <button type="button" disabled={off} onClick={() => run(async () => { window.location.href = `/ingest?source=${(await writeFacts(campaign)).source}`; })}>{t.n(write.length, 'Write {n} accepted fact', 'Write {n} accepted facts')}</button>{' '}
          <span className="campaign-form-hint">{t('It opens their ingest: the AI proposes, and you review page by page.')}</span>
        </div>
      )}
      {wait.length > 0 && (
        <details open={!ask.length}>
          <summary>{t.n(wait.length, '{n} fact for later', '{n} facts for later')}</summary>
          <ul className="world-facts-closed">{wait.map(f => <li key={f.id}>{t(STATE[f.state as keyof typeof STATE])} · {line(f)} {f.state === 'postponed' && button(f, 'accept', 'Accept now')}</li>)}</ul>
        </details>
      )}
      {done.length > 0 && (
        <details>
          <summary>{t.n(done.length, '{n} fact already answered', '{n} facts already answered')}</summary>
          <ul className="world-facts-closed">{done.map(f => <li key={f.id}>{t(STATE[f.state as keyof typeof STATE])} · {line(f)} {f.state === 'ignored' && button(f, 'accept', 'Accept after all')}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

function Change({ change, locked, onSettled }: { change: WorldChange; locked: boolean; onSettled: (news: WorldNews) => void }) {
  const t = useT();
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
      <h2>{change.title} <span className="campaign-id">{page ? page.id : t('map')}</span></h2>
      <p>
        {page || change.why === 'removed' ? t(WHY[change.why]) : t('You showed, explored, locked or changed this map here, and it changed in the world.')}
        {page?.known && page.why === 'changed' && ` ${t('The players can read it.')}`}
        {page?.known && ` ${t('If you take the world’s, they will read all of it but its Secrets: look at what would change here first.')}`}
      </p>
      {page && text === null && (
        <>
          {page.why === 'changed' && page.base !== null && (
            <div className="world-change-views" role="group" aria-label={t('What to compare')}>
              <button type="button" className={view === 'world' ? undefined : 'secondary'} aria-pressed={view === 'world'} onClick={() => setView('world')}>{t('What changed in the world')}</button>
              <button type="button" className={view === 'here' ? undefined : 'secondary'} aria-pressed={view === 'here'} onClick={() => setView('here')}>{t('What would change here')}</button>
            </div>
          )}
          <DiffView before={view === 'world' ? page.base : page.mine} after={page.world} />
        </>
      )}
      {page && text !== null && <textarea aria-label={t('Text of {title}', { title: page.title })} value={text} onChange={e => setText(e.target.value)} rows={20} disabled={busy} />}
      {change.kind === 'map' && (
        <div className="world-change-maps">
          {change.why !== 'removed' && image(`/api/atlas/image?id=${change.id}&mode=dm`, t('Here'))}
          {image(`/api/world/image?id=${change.id}&mode=dm&v=${change.stamp.slice(0, 8)}`, t('In the world'))}
        </div>
      )}
      {change.kind === 'map' && change.why !== 'removed' && <p className="campaign-form-hint">{t('Taking the world’s adds a version: yours stays in the map’s history. It is hidden from the players until you show it again, and names marked known go back to unknown.')}</p>}
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
      <div className="campaign-form-row">
        {text === null ? (
          <>
            <button type="button" className="secondary" disabled={off} onClick={() => settle('mine')}>{change.why === 'removed' ? t('Leave it out') : t('Keep mine')}</button>
            <button type="button" disabled={off} onClick={() => settle('world')}>{change.why === 'removed' ? t('Bring it back') : t('Take the world’s')}</button>
            {page && page.mine !== null && <button type="button" className="secondary" disabled={off} onClick={() => setText(page.mine)}>{t('Write it by hand…')}</button>}
          </>
        ) : (
          <>
            <button type="button" disabled={off || !text.trim()} onClick={() => settle('text')}>{t('Save this text')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setText(null)}>{t('Cancel')}</button>
          </>
        )}
      </div>
    </article>
  );
}
