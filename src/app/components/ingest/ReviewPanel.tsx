'use client';

import { useEffect, useState } from 'react';
import ChatText from '../ChatText';
import DiffView from './DiffView';
import { Change, ingestApi, IngestView } from './api';
import { useT } from '../../i18n/lang';

const GROUPS: { title: string; of: (c: Change) => boolean }[] = [
  { title: 'New', of: c => c.kind === 'new' && c.path !== 'index.md' && c.path !== 'log.md' },
  { title: 'Changed', of: c => c.kind === 'changed' && c.path !== 'index.md' && c.path !== 'log.md' },
  { title: 'Moved', of: c => c.kind === 'moved' },
  { title: 'Index & log', of: c => c.path === 'index.md' || c.path === 'log.md' },
];

// Changes Apply leaves out: still pending, or with a change request not sent to the agent
export function leftOut(changes: Change[]): { pending: string[]; asked: string[] } {
  const open = changes.filter(c => c.review === 'pending');
  return { pending: open.filter(c => !c.note).map(c => c.path), asked: open.filter(c => c.note).map(c => c.path) };
}

export const splitByHighlight = (changes: Change[], highlights: Record<string, string>): { first: Change[]; rest: Change[] } => ({
  first: changes.filter(c => highlights[c.path]),
  rest: changes.filter(c => !highlights[c.path]),
});

const mark = (c: Change) => (c.review === 'approved' ? '✓' : c.review === 'rejected' ? '✗' : c.note ? '✎' : '•');

interface ReviewPanelProps {
  view: IngestView;
  busy: boolean;
  onChanged: (view: IngestView) => void;
  onRequestChanges: () => void;
  onApplied: (message: string) => void;
}

export default function ReviewPanel({ view, busy, onChanged, onRequestChanges, onApplied }: ReviewPanelProps) {
  const t = useT();
  // Several reasons come as one line
  const why = (text: string) => text.split(' · ').map(part => t(part)).join(' · ');
  const { first, rest } = splitByHighlight(view.changes, view.highlights);
  const [selected, setSelected] = useState<string | null>((first[0] ?? rest[0])?.path ?? null);
  const [page, setPage] = useState<{ before: string | null; after: string | null } | null>(null);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  // How each conflict is settled: keep the wiki's version or take the agent's
  const [resolved, setResolved] = useState<Record<string, 'theirs' | 'agent'>>({});
  const [error, setError] = useState('');
  // A second click while applying would see the pages just written as conflicts
  const [applying, setApplying] = useState(false);

  const change = view.changes.find(c => c.path === selected) ?? null;

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    ingestApi
      .page(view.id, selected)
      .then(p => !cancelled && setPage(p))
      .catch(err => !cancelled && setError((err as Error).message));
    return () => {
      cancelled = true;
    };
  }, [view.id, selected, view.changes]);

  const act = async (body: Parameters<typeof ingestApi.review>[1]) => {
    try {
      setError('');
      onChanged(await ingestApi.review(view.id, body));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const select = (p: string) => {
    setSelected(p);
    setPage(null);
    setAsking(false);
    setNote(view.changes.find(c => c.path === p)?.note ?? '');
  };

  const asked = view.changes.filter(c => c.review === 'pending' && c.note);
  const approved = view.changes.filter(c => c.review === 'approved');
  const pending = view.changes.filter(c => c.review === 'pending' && !c.note);
  const unresolved = view.conflicts.filter(p => !resolved[p]);

  const apply = async () => {
    const out = leftOut(view.changes);
    const parts = [
      out.pending.length ? t.n(out.pending.length, '{n} change still pending', '{n} changes still pending') : '',
      out.asked.length ? t.n(out.asked.length, '{n} change request not sent to the agent', '{n} change requests not sent to the agent') : '',
    ].filter(Boolean);
    if (parts.length && !window.confirm(t('{parts}: those pages will be left out. Apply the approved ones?', { parts: parts.join(t(' and ')) }))) return;
    if (view.linkWarnings.length && !window.confirm(t('Some approved pages link to new pages you rejected. Apply anyway?'))) return;
    setApplying(true);
    try {
      setError('');
      const keepTheirs = Object.keys(resolved).filter(p => resolved[p] === 'theirs');
      const takeAgent = Object.keys(resolved).filter(p => resolved[p] === 'agent');
      const result = await ingestApi.apply(view.id, keepTheirs, takeAgent);
      onApplied([t('Applied. Pages written: {written}. Pages moved: {moved}.', { written: result.written.length, moved: result.moved.length }), ...result.notes.map(n => t(n))].join(' '));
    } catch (err) {
      setError((err as Error).message);
      // A conflict found at the last moment shows up in the refreshed view
      const fresh = await ingestApi.state(view.id).catch(() => null);
      if (fresh) onChanged(fresh);
    } finally {
      setApplying(false);
    }
  };

  const list = (items: Change[]) => (
    <ul>
      {items.map(c => (
        <li key={c.path}>
          <button
            type="button"
            className={`ingest-change ${c.review}${c.path === selected ? ' current' : ''}`}
            aria-current={c.path === selected ? 'true' : undefined}
            onClick={() => select(c.path)}
          >
            <span aria-hidden="true">{mark(c)}</span> {c.kind === 'moved' ? `${c.from} → ${c.path}` : c.path}
            {view.highlights[c.path] && <span className="ingest-public">{why(view.highlights[c.path])}</span>}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="studio-draft ingest-review" aria-label={t('Review')}>
      <div className="studio-draft-header">
        <h2>{t('Review')}</h2>
        <span className="studio-draft-file">{t.x('{n}/{n2} approved', { n: approved.length, n2: view.changes.length })}</span>
      </div>
      {view.summary && <div className="ingest-summary"><ChatText text={view.summary} /></div>}

      <div className="ingest-changes">
        {first.length > 0 && (
          <>
            <h3>{t.x('Check first · {n}', { n: first.length })}</h3>
            {list(first)}
          </>
        )}
        {/* With nothing to check first, the whole list is open */}
        <details open={first.length === 0}>
          <summary>{first.length ? t('Other changes') : t('Changes')} · {rest.length}</summary>
          {GROUPS.map(g => {
            const items = rest.filter(g.of);
            return items.length > 0 && <div key={t(g.title)}><h3>{t(g.title)}</h3>{list(items)}</div>;
          })}
        </details>
      </div>

      {change && (
        <div className="ingest-page">
          <div className="studio-approve">
            <button type="button" onClick={() => act({ path: change.path, review: 'approved' })} disabled={busy}>{t('Approve')}</button>
            <button type="button" className="secondary" onClick={() => act({ path: change.path, review: 'rejected' })} disabled={busy}>{t('Reject')}</button>
            <button type="button" className="secondary" onClick={() => setAsking(a => !a)} disabled={busy}>{t('Ask for changes')}</button>
          </div>
          {asking && (
            <form
              className="ingest-note"
              onSubmit={e => {
                e.preventDefault();
                if (note.trim()) act({ path: change.path, note: note.trim() }).then(() => setAsking(false));
              }}
            >
              <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} aria-label={t('What to change')} placeholder={t('What should the agent change on this page?')} />
              <button type="submit" disabled={!note.trim()}>{t('Save note')}</button>
            </form>
          )}
          {change.note && !asking && <p className="studio-step-usage">{t.x('Asked: {note}', { note: change.note })}</p>}
          {/^Players will (now )?see|^A secret/.test(view.highlights[change.path] ?? '') && (
            <p className="ingest-public">{t.x('{why}: check that the text and fields above "Secrets (DM only)" hold only what their characters know.', { why: why(view.highlights[change.path]) })}</p>
          )}
          {page ? <DiffView before={page.before} after={page.after} /> : <p className="studio-step-usage">{t('Loading…')}</p>}
        </div>
      )}

      {view.linkWarnings.length > 0 && (
        <div className="studio-issue warning" role="alert">
          <strong>{t('Links to rejected pages')}</strong>
          <ul>
            {view.linkWarnings.map(w => (
              <li key={`${w.from}>${w.to}`}>{t.x('{code} links to {code2}', { code: <code>{w.from}</code>, code2: <code>{w.to}</code> })}</li>
            ))}
          </ul>
        </div>
      )}

      {view.conflicts.length > 0 && (
        <div className="studio-issue" role="alert">
          <strong>{t('Changed in the wiki during the ingest')}</strong>
          {view.conflicts.map(p => (
            <div key={p} className="ingest-conflict">
              <code>{p}</code>
              <label><input type="radio" name={`c-${p}`} checked={resolved[p] === 'theirs'} onChange={() => setResolved(r => ({ ...r, [p]: 'theirs' }))} />{' '}{t('Keep the wiki\'s')}</label>
              <label><input type="radio" name={`c-${p}`} checked={resolved[p] === 'agent'} onChange={() => setResolved(r => ({ ...r, [p]: 'agent' }))} />{' '}{t('Take the agent\'s')}</label>
            </div>
          ))}
        </div>
      )}

      {error && <div className="studio-error" role="alert">{t(error)}</div>}

      <div className="studio-approve">
        <button type="button" className="secondary" onClick={() => act({ approveAll: true })} disabled={busy || pending.length === 0}>{t('Approve all')}</button>
        {asked.length > 0 && (
          <button type="button" className="secondary" onClick={onRequestChanges} disabled={busy}>{t.n(asked.length, 'Send {n} request to the agent', 'Send {n} requests to the agent')}</button>
        )}
        <button type="button" onClick={apply} disabled={busy || applying || approved.length === 0 || unresolved.length > 0}>
          {applying ? t('Applying…') : t('Apply approved')}
        </button>
      </div>
    </section>
  );
}
