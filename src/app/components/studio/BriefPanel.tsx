'use client';

import Link from 'next/link';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { Brief, BriefPage } from '../../utils/brief';
import { type LeftoverClue, parsePlan } from '../../utils/plan-format';
import EntitySheet from '../EntitySheet';
import { useWiki } from '../useWiki';
import WikiMarkdown from '../WikiMarkdown';
import { studioApi } from './api';
import FrontsGroup from './FrontsGroup';

interface BriefPanelProps {
  draft: string;
  aiAvailable: boolean;
  onReuse: (clue: string) => void;
  onOpenItem: (n: number) => void;
  onChanged: () => void;
}

function Group({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="brief-group">
      <summary>{title}{count !== undefined && <span> · {count}</span>}</summary>
      {children}
    </details>
  );
}

// "Where we left off", above the draft of the next session's plan
export default function BriefPanel({ draft, aiAvailable, onReuse, onOpenItem, onChanged }: BriefPanelProps) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wiki = useWiki(true, { alwaysDm: true, onOpen: () => !dialogRef.current?.open && dialogRef.current?.showModal() });

  const load = useCallback(async () => {
    try {
      setBrief(await studioApi.brief());
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    const init = async () => load();
    init();
  }, [load]);

  const discard = async (session: number, text: string) => {
    setError('');
    try {
      await studioApi.markClue(session, text, 'discarded');
    } catch (err) {
      setError((err as Error).message);
    }
    load();
  };

  if (!brief) return error ? <p className="studio-error" role="alert">{error}</p> : null;

  // The server knows the saved draft; this one may have newer clues
  const inDraft = new Set(parsePlan(draft).clues.map(c => c.text));
  const leftovers = brief.leftovers.filter(c => !inDraft.has(c.text));
  const fresh = leftovers.filter(c => !c.like);
  const covered = leftovers.filter(c => c.like);
  const likeNote = ({ session, text, mark }: NonNullable<LeftoverClue['like']>) =>
    `${session === null ? 'In this plan' : mark === 'open' ? `In the plan of session ${session}` : `${mark === 'revealed' ? 'Revealed' : 'Discarded'} in session ${session}`} as: ${text}`;
  const clues = (list: LeftoverClue[]) => (
    <ul>
      {list.map(c => (
        <li key={c.text} className="brief-clue">
          <span>
            {c.text} <small>session {c.session}</small>
            {c.like && <><br /><small>{likeNote(c.like)}</small></>}
          </span>
          <span>
            <button type="button" onClick={() => onReuse(c.text)}>Reuse</button>
            <button type="button" className="secondary" onClick={() => discard(c.session, c.text)}>Discard</button>
          </span>
        </li>
      ))}
    </ul>
  );
  const pageLink = (p: { title: string; path: string }) => (
    <button type="button" className="link-button" onClick={() => wiki.open(p.path)}>{p.title}</button>
  );
  const markdown = (body: string) => (
    <div className="brief-text"><WikiMarkdown body={body} title="" dmMode {...wiki.linkProps} /></div>
  );
  const pages = (list: BriefPage[]) => (
    <ul>{list.map(p => <li key={p.path}>{pageLink(p)} <small>{p.summary}</small></li>)}</ul>
  );

  return (
    <section className="brief" aria-label="Where we left off">
      <h3>Where we left off</h3>
      {error && <p className="studio-error" role="alert">{error}</p>}
      {brief.warnings.length > 0 && (
        <ul className="brief-warnings">
          {brief.warnings.map(w => (
            <li key={w.text}>
              {w.text} {w.ingestId && <Link href={`/ingest?source=${w.ingestId}`}>Ingest it →</Link>}
            </li>
          ))}
        </ul>
      )}
      <FrontsGroup view={brief.fronts} aiAvailable={aiAvailable} onOpenItem={onOpenItem} onChanged={onChanged} />
      {brief.lastRecap && (
        <Group title={`Session ${brief.lastRecap.session}: ${brief.lastRecap.title}`}>{markdown(brief.lastRecap.text)}</Group>
      )}
      {brief.startingPoint && <Group title="Starting point">{markdown(brief.startingPoint)}</Group>}
      <Group title="Characters" count={brief.pcs.length}>
        {brief.pcs.map(pc => (
          <div key={pc.path}>
            {pageLink(pc)}
            {markdown([pc.state, pc.relationships].filter(Boolean).join('\n\n'))}
          </div>
        ))}
      </Group>
      <Group title="Leftover clues" count={fresh.length}>{clues(fresh)}</Group>
      <Group title="Leftover clues probably covered" count={covered.length}>{clues(covered)}</Group>
      <Group title="Open quests" count={brief.quests.length}>
        <ul>
          {brief.quests.map(q => (
            <li key={q.path}>
              {pageLink(q)} <small>{q.status}{q.lastSession !== null && `, last moved in session ${q.lastSession}`}</small>
              {q.stalled && <span className="brief-stalled">stalled</span>}
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Secrets still hidden" count={brief.secrets.length}>{pages(brief.secrets)}</Group>
      <Group title="Prepared, never played" count={brief.neverPlayed.length}>{pages(brief.neverPlayed)}</Group>

      <dialog ref={dialogRef} className="brief-sheet glass" aria-label="Entity sheet" onClose={wiki.close}>
        <button type="button" className="secondary" onClick={() => dialogRef.current?.close()}>Close</button>
        <EntitySheet wiki={wiki} />
      </dialog>
    </section>
  );
}
