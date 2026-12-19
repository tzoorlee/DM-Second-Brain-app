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
import { useT } from '../../i18n/lang';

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
  const t = useT();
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

  if (!brief) return error ? <p className="studio-error" role="alert">{t(error)}</p> : null;

  // The server knows the saved draft; this one may have newer clues
  const inDraft = new Set(parsePlan(draft).clues.map(c => c.text));
  const leftovers = brief.leftovers.filter(c => !inDraft.has(c.text));
  const fresh = leftovers.filter(c => !c.like);
  const covered = leftovers.filter(c => c.like);
  const likeNote = ({ session, text, mark }: NonNullable<LeftoverClue['like']>) =>
    session === null ? t('In this plan as: {text}', { text })
      : mark === 'open' ? t('In the plan of session {session} as: {text}', { session, text })
        : mark === 'revealed' ? t('Revealed in session {session} as: {text}', { session, text })
          : t('Discarded in session {session} as: {text}', { session, text });
  const clues = (list: LeftoverClue[]) => (
    <ul>
      {list.map(c => (
        <li key={c.text} className="brief-clue">
          <span>
            {c.text} <small>{t.x('session {session}', { session: c.session })}</small>
            {c.like && <><br /><small>{likeNote(c.like)}</small></>}
          </span>
          <span>
            <button type="button" onClick={() => onReuse(c.text)}>{t('Reuse')}</button>
            <button type="button" className="secondary" onClick={() => discard(c.session, c.text)}>{t('Discard')}</button>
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
    <section className="brief" aria-label={t('Where we left off')}>
      <h3>{t('Where we left off')}</h3>
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
      {brief.warnings.length > 0 && (
        <ul className="brief-warnings">
          {brief.warnings.map(w => (
            <li key={w.text}>
              {t(w.text)} {w.ingestId && <Link href={`/ingest?source=${w.ingestId}`}>{t('Ingest it →')}</Link>}
            </li>
          ))}
        </ul>
      )}
      <FrontsGroup view={brief.fronts} aiAvailable={aiAvailable} onOpenItem={onOpenItem} onChanged={onChanged} />
      {brief.lastRecap && (
        <Group title={t('Session {session}: {title}', { session: brief.lastRecap.session, title: brief.lastRecap.title })}>{markdown(brief.lastRecap.text)}</Group>
      )}
      {brief.startingPoint && <Group title={t('Starting point')}>{markdown(brief.startingPoint)}</Group>}
      <Group title={t('Characters')} count={brief.pcs.length}>
        {brief.pcs.map(pc => (
          <div key={pc.path}>
            {pageLink(pc)}
            {markdown([pc.state, pc.relationships].filter(Boolean).join('\n\n'))}
          </div>
        ))}
      </Group>
      <Group title={t('Leftover clues')} count={fresh.length}>{clues(fresh)}</Group>
      <Group title={t('Leftover clues probably covered')} count={covered.length}>{clues(covered)}</Group>
      <Group title={t('Open quests')} count={brief.quests.length}>
        <ul>
          {brief.quests.map(q => (
            <li key={q.path}>
              {pageLink(q)} <small>{t(q.status)}{q.lastSession !== null && t(', last moved in session {session}', { session: q.lastSession })}</small>
              {q.stalled && <span className="brief-stalled">{t('stalled')}</span>}
            </li>
          ))}
        </ul>
      </Group>
      <Group title={t('Secrets still hidden')} count={brief.secrets.length}>{pages(brief.secrets)}</Group>
      <Group title={t('Prepared, never played')} count={brief.neverPlayed.length}>{pages(brief.neverPlayed)}</Group>

      <dialog ref={dialogRef} className="brief-sheet glass" aria-label={t('Entity sheet')} onClose={wiki.close}>
        <button type="button" className="secondary" onClick={() => dialogRef.current?.close()}>{t('Close')}</button>
        <EntitySheet wiki={wiki} />
      </dialog>
    </section>
  );
}
