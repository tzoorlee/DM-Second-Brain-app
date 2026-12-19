'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { openVault } from '../../components/open-vault';
import { useSecretsMode } from '../../components/secrets-mode';
import DateInput from '../../components/studio/DateInput';
import Where from '../../components/Where';
import { factsApi, FactsView, FactView } from '../../components/world-api';
import { useT } from '../../i18n/lang';
import { sourceTitle } from '../../i18n/source-title';

const ANSWERS = [
  { value: 'bring', label: 'Bring', hint: 'It goes to the world' },
  { value: 'later', label: 'Not now', hint: 'It stays in this list' },
  { value: 'here', label: 'Only here', hint: 'It never leaves this campaign' },
] as const;

// "Bring to the world": the facts of what was played, and the DM's answer to each
export default function BringPage() {
  const t = useT();
  const [mode] = useSecretsMode();
  const [view, setView] = useState<FactsView | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'look' | 'send' | 'other' | null>(null);
  const [writing, setWriting] = useState(false);
  // What is typed and not saved, by fact
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  useEffect(() => {
    if (mode !== 'dm') return;
    const load = async () => {
      try {
        setView(await factsApi.view());
        const studio = await fetch('/api/studio', { cache: 'no-store' });
        if (studio.ok) setNames((await studio.json()).dateNames ?? []);
      } catch (err) {
        setError((err as Error).message);
      }
    };
    load();
  }, [mode]);

  const run = async (what: 'look' | 'send' | 'other', call: () => Promise<FactsView | void>) => {
    setBusy(what);
    setError('');
    try {
      const next = await call();
      if (next) setView(next);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };
  const openIngest = async (world: string, source: string) => {
    const problem = await openVault({ world, campaign: null });
    if (problem) throw new Error(problem);
    window.location.href = `/ingest?source=${source}`;
  };
  const send = () => run('send', async () => {
    const { world, source } = await factsApi.send();
    await openIngest(world, source);
  });

  const open = view?.facts.filter(f => f.state !== 'here' && f.state !== 'sent' && f.state !== 'brought') ?? [];
  const sent = view?.facts.filter(f => f.state === 'sent') ?? [];
  const closed = view?.facts.filter(f => f.state === 'here' || f.state === 'brought') ?? [];
  const chosen = open.filter(f => f.state === 'bring').length;
  const unsaved = open.some(f => f.state === 'bring' && isEdited(f, drafts[f.id]));
  const answer = async (id: string, input: Parameters<typeof factsApi.set>[1]) => {
    if (await run('other', () => factsApi.set(id, input))) setDrafts(all => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
  };

  return (
    <div className="world-page">
      <header className="studio-header glass">
        <Link href="/" className="studio-back">{t('← Dashboard')}</Link>
        <h1>{t('Bring to the world')}</h1>
        <Where />
      </header>
      <main className="glass world-changes">
        {error && <p className="studio-error" role="alert">{t(error)}</p>}
        {mode !== 'dm' ? (
          <p>{t('Player Safe is on: go back to DM view to choose what goes to the world.')}</p>
        ) : !view ? null : view.world === null ? (
          <p>{t('What is open is not a campaign set in a world.')}</p>
        ) : view.alone ? (
          <p>{t.x('This campaign stands alone: you chose, when you made it, that nothing of it goes to {world}.', { world: view.world })}</p>
        ) : (
          <>
            <p>{t.x('What happens here changes 🌍 {world} only when you say so. Choose the facts, then review what they change in its pages. Player characters stay here.', { world: view.world })}</p>
            {view.due.length > 0 && (
              <div className="world-due">
                <p>{t.x('Not looked at yet: {names}.', { names: view.due.map(d => sourceTitle(t, d.title)).join(', ') })}</p>
                <button type="button" disabled={busy !== null} onClick={() => run('look', factsApi.look)}>{busy === 'look' ? t('Reading what was played…') : t('Find the facts')}</button>
              </div>
            )}
            {sent.length > 0 && view.waiting && (
              <div className="world-due">
                <p>{t.n(sent.length, '{n} fact in the world, waiting for its ingest:', '{n} facts in the world, waiting for its ingest:')}</p>
                <ul className="world-facts-closed">{sent.map(f => <li key={f.id}>{f.date}: {f.text}</li>)}</ul>
                <div className="campaign-form-row">
                  <button type="button" disabled={busy !== null} onClick={() => run('send', async () => openIngest(await factsApi.world(), view.waiting!))}>{t('Open the world’s ingest')}</button>
                  <button type="button" className="secondary" disabled={busy !== null} onClick={() => run('other', factsApi.takeBack)}>{t('Take them back')}</button>
                </div>
              </div>
            )}
            {open.length === 0 && view.due.length === 0 && sent.length === 0 && <p role="status">{t('Nothing to choose: ingest a session first, or write a fact yourself.')}</p>}
            <ul>
              {open.map(f => (
                <li key={f.id}>
                  <Fact fact={f} draft={drafts[f.id] ?? f} maps={view.maps} names={names} busy={busy !== null} onEdit={d => setDrafts(all => ({ ...all, [f.id]: d }))} onSet={input => answer(f.id, input)} />
                </li>
              ))}
            </ul>
            {writing ? (
              <NewFact names={names} busy={busy !== null} onCancel={() => setWriting(false)} onSave={async input => { if (await run('other', () => factsApi.set(null, input))) setWriting(false); }} />
            ) : (
              <button type="button" className="link-button" onClick={() => setWriting(true)}>{t('+ Write a fact')}</button>
            )}
            {open.length > 0 && (
              <div className="campaign-form-row world-send">
                <button type="button" disabled={busy !== null || chosen === 0 || unsaved || view.waiting !== null} onClick={send}>{busy === 'send' ? t('Opening the world…') : chosen ? t.n(chosen, 'Bring {n} fact to the world', 'Bring {n} facts to the world') : t('Choose what to bring')}</button>
                <span className="campaign-form-hint">{view.waiting ? t('The facts already sent come first.') : unsaved ? t('Save the text you changed first.') : t('The app opens the world on their ingest: nothing changes there until you approve it.')}</span>
              </div>
            )}
            {closed.length > 0 && (
              <details>
                <summary>{t.n(closed.length, '{n} fact already answered', '{n} facts already answered')}</summary>
                <ul className="world-facts-closed">
                  {closed.map(f => (
                    <li key={f.id}>
                      {f.state === 'brought' ? t('In the world') : t('Only here')} · {f.date && `${f.date}: `}{f.text}{' '}
                      {f.state === 'here' && <button type="button" className="link-button" disabled={busy !== null} onClick={() => run('other', () => factsApi.set(f.id, { answer: 'later' }))}>{t('Put it back')}</button>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </main>
    </div>
  );
}

interface Draft {
  text: string;
  date: string;
}

const isEdited = (f: FactView, d: Draft | undefined) => d !== undefined && (d.text.trim() !== f.text || d.date.trim() !== f.date);

interface FactProps {
  fact: FactView;
  draft: Draft;
  maps: FactsView['maps'];
  names: string[];
  busy: boolean;
  onEdit: (draft: Draft) => void;
  onSet: (input: Parameters<typeof factsApi.set>[1]) => void;
}

function Fact({ fact, draft: { text, date }, maps, names, busy, onEdit, onSet }: FactProps) {
  const t = useT();
  const edited = isEdited(fact, { text, date });
  // What is typed goes with the answer, so it is never lost
  const answer = (value: 'bring' | 'later' | 'here') => onSet({ text, date, answer: value });

  return (
    <article className="world-change">
      <div className="world-fact-date">
        <label>{t('When')}<DateInput names={names} value={date} onChange={value => onEdit({ text, date: value })} /></label>
        {fact.pages.length > 0 && <span className="campaign-form-hint">{fact.pages.join(', ')}</span>}
      </div>
      <textarea aria-label={t('What happened')} rows={3} value={text} disabled={busy} onChange={e => onEdit({ text: e.target.value, date })} />
      {fact.names.length > 0 && <p className="world-fact-names" role="note">{t.x('It names {names}: player characters stay in their campaign, so another group would read of them.', { names: fact.names.join(', ') })}</p>}
      {maps.length > 0 && (
        <label className="world-fact-map">
          {t('With the map')}
          <select value={fact.map ?? ''} disabled={busy} onChange={e => onSet({ text, date, map: e.target.value || null })}>
            <option value="">{t('none')}</option>
            {maps.map(m => <option key={m.id} value={m.id}>{m.name}{m.newer ? ` ${t('(also redrawn in the world)')}` : ''}</option>)}
          </select>
          {fact.map && <span>{t('The whole drawing goes, with the names of its rooms and places, as a new version. Only you see it there.')}</span>}
        </label>
      )}
      <div className="campaign-form-row" role="group" aria-label={t('Your answer')}>
        {ANSWERS.map(a => (
          <button key={a.value} type="button" title={t(a.hint)} className={fact.state === a.value ? undefined : 'secondary'} aria-pressed={fact.state === a.value} disabled={busy || (a.value === 'bring' && !date.trim())} onClick={() => answer(a.value)}>{t(a.label)}</button>
        ))}
        {edited && <button type="button" className="secondary" disabled={busy || !text.trim()} onClick={() => onSet({ text, date })}>{t('Save the text')}</button>}
        {!date.trim() && <span className="campaign-form-hint">{t('Write its date to bring it.')}</span>}
      </div>
    </article>
  );
}

function NewFact({ names, busy, onSave, onCancel }: { names: string[]; busy: boolean; onSave: (input: { text: string; date: string }) => void; onCancel: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  return (
    <div className="world-change">
      <label>{t('When')}<DateInput names={names} value={date} onChange={setDate} /></label>
      <textarea aria-label={t('What happened')} rows={3} autoFocus value={text} disabled={busy} onChange={e => setText(e.target.value)} />
      <div className="campaign-form-row">
        <button type="button" disabled={busy || !text.trim()} onClick={() => onSave({ text, date })}>{t('Add it')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </div>
  );
}
