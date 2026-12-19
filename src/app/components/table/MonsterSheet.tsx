'use client';

import { useEffect, useRef, useState } from 'react';
import type { OwnMonster } from '../../utils/monsters';
import type { Monster } from '../../utils/monsters-format';
import type { Block } from '../../utils/srd-monsters';
import { monstersApi } from '../names-api';
import { useT } from '../../i18n/lang';
import type { OpenMonster } from './MonstersPanel';
import StatBlock from './StatBlock';

interface MonsterSheetProps {
  open: OpenMonster;
  onClose: () => void;
  // Puts it in the notes; only at the table
  onUse?: (srdName: string, own: Monster | null) => void;
  // One more of the DM's, now saved
  onKept: () => void;
}

// A stat block of the SRD, and over it how the monster is in this world. Give it a key: it
// keeps what the AI gave until it is closed.
export default function MonsterSheet({ open, onClose, onUse, onKept }: MonsterSheetProps) {
  const t = useT();
  const [block, setBlock] = useState<Block | null>(null);
  const [own, setOwn] = useState<Monster | OwnMonster | null>(open.own);
  // Given by the AI, not saved yet
  const [idea, setIdea] = useState<Monster | null>(null);
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState<'' | 'adapt' | 'keep'>('');
  const [error, setError] = useState('');
  const [used, setUsed] = useState(false);
  const given = useRef<string[]>([]);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let on = true;
    title.current?.focus();
    monstersApi.block(open.vault, open.name).then(b => on && setBlock(b), err => on && setError((err as Error).message));
    return () => {
      on = false;
    };
  }, [open.vault, open.name]);

  const adapt = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    setBusy('adapt');
    setError('');
    try {
      const next = await monstersApi.adapt(open.vault, open.name, request.trim(), given.current);
      given.current.push(`${next.name}: ${next.looks}; ${next.behaviour}; ${next.trait}`);
      setIdea(next);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy('');
  };

  const keep = async () => {
    if (!idea || busy) return;
    setBusy('keep');
    setError('');
    try {
      await monstersApi.keep(open.vault, idea);
      setOwn(idea);
      setIdea(null);
      setUsed(false);
      onKept();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy('');
  };

  const shown = idea ?? own;
  return (
    <section className="table-sheet monster-sheet" aria-label={t('Stat block')}>
      <button type="button" className="secondary table-sheet-close" onClick={onClose}>{t.x('Close {name}', { name: <kbd>Esc</kbd> })}</button>
      <h2 ref={title} tabIndex={-1}>{shown?.name ?? open.name}</h2>
      {shown && (
        <div className="person">
          <p className="atlas-hint">{t('From {name}: the numbers are those of the SRD.', { name: open.name })}</p>
          <dl>
            {shown.looks && <><dt>{t('Looks')}</dt><dd>{shown.looks}</dd></>}
            {shown.behaviour && <><dt>{t('Behaviour')}</dt><dd>{shown.behaviour}</dd></>}
            {shown.trait && <><dt>{t('Trait')}</dt><dd>{shown.trait}</dd></>}
          </dl>
        </div>
      )}
      <div className="monster-actions">
        {idea ? (
          <>
            <button type="button" disabled={busy !== ''} onClick={keep}>{busy === 'keep' ? t('Saving…') : t('Keep')}</button>
            <button type="button" className="secondary" disabled={busy !== ''} onClick={() => adapt()}>{busy === 'adapt' ? t('Asking…') : t('Another')}</button>
            <button type="button" className="secondary" disabled={busy !== ''} onClick={() => setIdea(null)}>{t('Discard')}</button>
          </>
        ) : (
          <>
            {onUse && (
              <button
                type="button"
                disabled={!block}
                className={used ? 'secondary' : ''}
                onClick={() => {
                  onUse(block!.name, own);
                  setUsed(true);
                }}
              >
                {used ? t('In the notes ✓') : t('Use')}
              </button>
            )}
            {block?.sound && !own && (
              <form className="names-ask" onSubmit={adapt}>
                <input value={request} maxLength={500} disabled={busy !== ''} onChange={e => setRequest(e.target.value)} placeholder={t('It lives in the ash… (or nothing)')} aria-label={t('What it should be like here')} />
                <button type="submit" className="secondary" disabled={busy !== ''}>{busy === 'adapt' ? t('Asking…') : t('Adapt to my world')}</button>
              </form>
            )}
          </>
        )}
      </div>
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
      {block && !block.sound && <p className="studio-error" role="note">{t('This stat block is damaged in the SRD file: lines are missing, or are another monster’s. Check it before you use it.')}</p>}
      {block && <StatBlock text={block.text} />}
      {block && open.attribution && <p className="stat-licence" lang="en">{open.attribution}</p>}
    </section>
  );
}
