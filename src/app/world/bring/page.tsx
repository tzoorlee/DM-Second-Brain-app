'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { openVault } from '../../components/open-vault';
import { useSecretsMode } from '../../components/secrets-mode';
import DateInput from '../../components/studio/DateInput';
import Where from '../../components/Where';
import { countOf, factsApi, FactsView, FactView } from '../../components/world-api';

const ANSWERS = [
  { value: 'bring', label: 'Bring', hint: 'It goes to the world' },
  { value: 'later', label: 'Not now', hint: 'It stays in this list' },
  { value: 'here', label: 'Only here', hint: 'It never leaves this campaign' },
] as const;

// "Bring to the world": the facts of what was played, and the DM's answer to each
export default function BringPage() {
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
        <Link href="/" className="studio-back">← Dashboard</Link>
        <h1>Bring to the world</h1>
        <Where />
      </header>
      <main className="glass world-changes">
        {error && <p className="studio-error" role="alert">{error}</p>}
        {mode !== 'dm' ? (
          <p>Player Safe is on: go back to DM view to choose what goes to the world.</p>
        ) : !view ? null : view.world === null ? (
          <p>What is open is not a campaign set in a world.</p>
        ) : view.alone ? (
          <p>This campaign stands alone: you chose, when you made it, that nothing of it goes to {view.world}.</p>
        ) : (
          <>
            <p>What happens here changes 🌍 {view.world} only when you say so. Choose the facts, then review what they change in its pages. Player characters stay here.</p>
            {view.due.length > 0 && (
              <div className="world-due">
                <p>Not looked at yet: {view.due.map(d => d.title).join(', ')}.</p>
                <button type="button" disabled={busy !== null} onClick={() => run('look', factsApi.look)}>{busy === 'look' ? 'Reading what was played…' : 'Find the facts'}</button>
              </div>
            )}
            {sent.length > 0 && view.waiting && (
              <div className="world-due">
                <p>{countOf(sent.length, 'fact')} in the world, waiting for its ingest:</p>
                <ul className="world-facts-closed">{sent.map(f => <li key={f.id}>{f.date}: {f.text}</li>)}</ul>
                <div className="campaign-form-row">
                  <button type="button" disabled={busy !== null} onClick={() => run('send', async () => openIngest(await factsApi.world(), view.waiting!))}>Open the world’s ingest</button>
                  <button type="button" className="secondary" disabled={busy !== null} onClick={() => run('other', factsApi.takeBack)}>Take them back</button>
                </div>
              </div>
            )}
            {open.length === 0 && view.due.length === 0 && sent.length === 0 && <p role="status">Nothing to choose: ingest a session first, or write a fact yourself.</p>}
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
              <button type="button" className="link-button" onClick={() => setWriting(true)}>+ Write a fact</button>
            )}
            {open.length > 0 && (
              <div className="campaign-form-row world-send">
                <button type="button" disabled={busy !== null || chosen === 0 || unsaved || view.waiting !== null} onClick={send}>{busy === 'send' ? 'Opening the world…' : chosen ? `Bring ${countOf(chosen, 'fact')} to the world` : 'Choose what to bring'}</button>
                <span className="campaign-form-hint">{view.waiting ? 'The facts already sent come first.' : unsaved ? 'Save the text you changed first.' : 'The app opens the world on their ingest: nothing changes there until you approve it.'}</span>
              </div>
            )}
            {closed.length > 0 && (
              <details>
                <summary>{countOf(closed.length, 'fact')} already answered</summary>
                <ul className="world-facts-closed">
                  {closed.map(f => (
                    <li key={f.id}>
                      {f.state === 'brought' ? 'In the world' : 'Only here'} · {f.date && `${f.date}: `}{f.text}{' '}
                      {f.state === 'here' && <button type="button" className="link-button" disabled={busy !== null} onClick={() => run('other', () => factsApi.set(f.id, { answer: 'later' }))}>Put it back</button>}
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
  const edited = isEdited(fact, { text, date });
  // What is typed goes with the answer, so it is never lost
  const answer = (value: 'bring' | 'later' | 'here') => onSet({ text, date, answer: value });

  return (
    <article className="world-change">
      <div className="world-fact-date">
        <label>When<DateInput names={names} value={date} onChange={value => onEdit({ text, date: value })} /></label>
        {fact.pages.length > 0 && <span className="campaign-form-hint">{fact.pages.join(', ')}</span>}
      </div>
      <textarea aria-label="What happened" rows={3} value={text} disabled={busy} onChange={e => onEdit({ text: e.target.value, date })} />
      {fact.names.length > 0 && <p className="world-fact-names" role="note">It names {fact.names.join(', ')}: player characters stay in their campaign, so another group would read of them.</p>}
      {maps.length > 0 && (
        <label className="world-fact-map">
          With the map
          <select value={fact.map ?? ''} disabled={busy} onChange={e => onSet({ text, date, map: e.target.value || null })}>
            <option value="">none</option>
            {maps.map(m => <option key={m.id} value={m.id}>{m.name}{m.newer ? ' (also redrawn in the world)' : ''}</option>)}
          </select>
          {fact.map && <span>The whole drawing goes, with the names of its rooms and places, as a new version. Only you see it there.</span>}
        </label>
      )}
      <div className="campaign-form-row" role="group" aria-label="Your answer">
        {ANSWERS.map(a => (
          <button key={a.value} type="button" title={a.hint} className={fact.state === a.value ? undefined : 'secondary'} aria-pressed={fact.state === a.value} disabled={busy || (a.value === 'bring' && !date.trim())} onClick={() => answer(a.value)}>{a.label}</button>
        ))}
        {edited && <button type="button" className="secondary" disabled={busy || !text.trim()} onClick={() => onSet({ text, date })}>Save the text</button>}
        {!date.trim() && <span className="campaign-form-hint">Write its date to bring it.</span>}
      </div>
    </article>
  );
}

function NewFact({ names, busy, onSave, onCancel }: { names: string[]; busy: boolean; onSave: (input: { text: string; date: string }) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  return (
    <div className="world-change">
      <label>When<DateInput names={names} value={date} onChange={setDate} /></label>
      <textarea aria-label="What happened" rows={3} autoFocus value={text} disabled={busy} onChange={e => setText(e.target.value)} />
      <div className="campaign-form-row">
        <button type="button" disabled={busy || !text.trim()} onClick={() => onSave({ text, date })}>Add it</button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
