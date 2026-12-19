'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { idForItemFile } from '../ingest/api';
import { addClue } from '../../utils/plan-format';
import { StepWithDraft, studioApi } from './api';
import BasicsForm from './BasicsForm';
import BriefPanel from './BriefPanel';
import CalendarForm from './CalendarForm';
import { playersText } from './pitch';
import RulesChecklist from './RulesChecklist';

interface DraftPanelProps {
  step: StepWithDraft;
  title: string;
  fileLabel: string;
  // Ingested preparations and interludes can't change any more
  readOnly?: boolean;
  // Shown for written preparations and interludes
  ingestCommand?: string;
  // For session plans: what is on disk
  plan?: 'draft' | 'written' | 'played';
  aiAvailable: boolean;
  isWorld: boolean;
  inWorld: boolean;
  dateNames: string[];
  onOpenItem: (n: number) => void;
  onChanged: () => void;
}

// The page remounts this panel (key) when the step changes; within a step the
// panel keeps its own text and takes the server's draft after an accepted proposal
export default function DraftPanel({ step, title, fileLabel, readOnly = false, ingestCommand, plan, aiAvailable, isWorld, inWorld, dateNames, onOpenItem, onChanged }: DraftPanelProps) {
  // Written preparations and interludes can be ingested in the app
  const ingestId = idForItemFile(fileLabel);
  const [text, setText] = useState(step.draft);
  // Session plans and fronts: the file this text started from, so ticks made meanwhile are kept
  const [base, setBase] = useState(step.draftBase);
  const [dirty, setDirty] = useState(false);
  // Counts the edits, so a save that ends after a newer one doesn't mark it as saved
  const edits = useRef(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: 'ok' | 'issues' | 'error'; message: string } | null>(null);

  const [copied, setCopied] = useState('');

  // Ask before leaving with unsaved edits
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = (next: string) => {
    edits.current++;
    setText(next);
    setDirty(true);
    setResult(null);
    setCopied('');
  };

  const save = async () => {
    if (!dirty) return;
    const saving = edits.current;
    await studioApi.update(step.n, { draft: text, base });
    if (edits.current === saving) setDirty(false);
    if (plan) onChanged();
  };

  const saveOnBlur = () => save().catch(err => setResult({ kind: 'error', message: (err as Error).message }));

  // Saved at once: the textarea saves on blur, and a click on Reuse never blurs it
  const reuse = async (clue: string) => {
    const next = addClue(text, clue);
    edit(next);
    try {
      await studioApi.update(step.n, { draft: next, base });
      setDirty(false);
      onChanged();
    } catch (err) {
      setResult({ kind: 'error', message: (err as Error).message });
    }
  };

  const decide = async (proposalId: string, proposalStatus: 'accepted' | 'rejected') => {
    try {
      await save();
      const updated = await studioApi.update(step.n, { proposalId, proposalStatus });
      setText(updated.draft);
      setDirty(false);
      onChanged();
    } catch (err) {
      setResult({ kind: 'error', message: (err as Error).message });
    }
  };

  const approve = async (skipCheck: boolean) => {
    setBusy(true);
    setResult(null);
    try {
      await save();
      const res = await studioApi.approve(step.n, skipCheck);
      if (base !== undefined && res.written) {
        // The file may hold ticks this text doesn't
        const fresh = await studioApi.step(step.n);
        setText(fresh.draft);
        setBase(fresh.draftBase);
      }
      if (res.issues?.length && !res.written) {
        setResult({ kind: 'issues', message: `${res.notice ? `${res.notice} ` : ''}${res.issues.length} inconsistenc${res.issues.length === 1 ? 'y' : 'ies'} found: see the chat. Fix them, or ${plan ? 'save' : 'approve'} anyway.` });
      } else {
        setResult({ kind: 'ok', message: [res.written?.length ? `Saved: ${res.written.join(', ')}` : 'Step approved.', res.issues?.length && `${res.issues.length} to check in the chat.`, res.notice].filter(Boolean).join(' ') });
      }
    } catch (err) {
      setResult({ kind: 'error', message: (err as Error).message });
    }
    setBusy(false);
    onChanged();
  };

  const copyForPlayers = async () => {
    try {
      await navigator.clipboard.writeText(playersText(text));
      setCopied('Copied. Paste it wherever your players read it.');
    } catch {
      setCopied('The browser did not allow copying: select the text and copy it by hand.');
    }
  };

  // Saved in the Studio but not in the plan file, which is what the table shows
  const behind = plan === 'written' && (dirty || step.unsaved === true);
  const pending = step.proposals.filter(p => p.status === 'pending');

  return (
    <section className="studio-draft" aria-label="Draft">
      <header className="studio-draft-header">
        <h2>{title}</h2>
        <span className="studio-draft-file">{fileLabel}</span>
      </header>

      {step.n === 1 && <div onBlur={saveOnBlur}><BasicsForm draft={text} isWorld={isWorld} inWorld={inWorld} dateNames={dateNames} onChange={edit} /></div>}
      {step.n === 12 && <div onBlur={saveOnBlur}><CalendarForm draft={text} onChange={edit} /></div>}
      {step.n === 5 && <div onBlur={saveOnBlur}><RulesChecklist draft={text} onChange={edit} /></div>}

      {plan && !readOnly && <BriefPanel draft={text} aiAvailable={aiAvailable} onReuse={reuse} onOpenItem={onOpenItem} onChanged={onChanged} />}

      {pending.map(p => (
        <div key={p.id} className="studio-proposal">
          <div className="studio-proposal-head">
            <strong>Proposed: {p.section}</strong>
            <span>
              <button type="button" onClick={() => decide(p.id, 'accepted')} aria-label={`Accept the proposal for ${p.section}`}>✓</button>
              <button type="button" className="secondary" onClick={() => decide(p.id, 'rejected')} aria-label={`Reject the proposal for ${p.section}`}>✗</button>
            </span>
          </div>
          <p className="studio-proposal-reason">{p.reason}</p>
          <pre>{p.newText}</pre>
        </div>
      ))}

      <textarea
        className="studio-draft-text"
        value={text}
        onChange={e => edit(e.target.value)}
        onBlur={saveOnBlur}
        aria-label="Draft text"
        readOnly={readOnly}
        spellCheck
      />

      {step.n === 10 && (
        <div className="studio-approve">
          {copied && <p className="studio-result ok" role="status">{copied}</p>}
          <button type="button" className="secondary" onClick={copyForPlayers} disabled={!playersText(text)}>Copy for the players</button>
        </div>
      )}

      {behind && <p className="studio-unsaved" role="status">Changes not at the table yet: press Save plan.</p>}
      {plan === 'written' && !behind && <Link href="/table" className="studio-ingest-link">Open at the table →</Link>}

      {ingestCommand && (
        <div className="studio-ingest">
          <p>{readOnly ? 'Ingested by the agent.' : ingestId ? 'Written. Turn it into wiki pages:' : 'Written. To turn it into wiki pages, run:'}</p>
          {!readOnly && ingestId && (
            <p><Link href={`/ingest?source=${ingestId}`} className="studio-ingest-link">Ingest it now →</Link> or run:</p>
          )}
          {!readOnly && <pre className="studio-command">{ingestCommand}</pre>}
        </div>
      )}

      {!readOnly && <div className="studio-approve">
        {result && <p className={`studio-result ${result.kind}`} role="status">{result.message}</p>}
        {(result?.kind === 'issues' || result?.kind === 'error') && (
          <button type="button" className="secondary" onClick={() => approve(true)} disabled={busy}>
            {`${plan ? 'Save' : 'Approve'} ${result.kind === 'issues' ? 'anyway' : 'without the check'}`}
          </button>
        )}
        <button type="button" onClick={() => approve(false)} disabled={busy}>
          {busy ? 'Checking…' : step.status === 'approved' && !dirty && !behind ? (plan ? 'Save again' : 'Approve again') : plan ? 'Save plan' : 'Approve step'}
        </button>
      </div>}
    </section>
  );
}
