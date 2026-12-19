'use client';

import { useState } from 'react';
import DateInput from './DateInput';
import { ItemSummary, StepSummary, studioApi } from './api';
import { T, useT } from '../../i18n/lang';
import { sourceTitle } from '../../i18n/source-title';

const MARK = { todo: '○', 'in-progress': '●', approved: '✓' } as const;
const ITEM_KIND = { prepare: 'Prepare', interlude: 'Interlude', session: 'Session plan' } as const;
const ITEM_MARK = { prepare: '✎', interlude: '⌛', session: '⚔' } as const;
const ITEM_STATUS = { draft: 'draft', written: 'written — ready to ingest', ingested: 'ingested ✓', played: 'played' } as const;

interface StepListProps {
  steps: StepSummary[];
  items: ItemSummary[];
  current: number;
  isWorld: boolean;
  canAddWhen: boolean;
  canPrepare: boolean;
  dateNames: string[];
  latestSession: string | null;
  onSelect: (n: number) => void;
}

const tokens = (t: T, usage: StepSummary['usage']) =>
  usage.input + usage.output > 0 ? t('{input} in · {output} out tokens', { input: t.num(usage.input), output: t.num(usage.output) }) : '';

export default function StepList({ steps, items, current, isWorld, canAddWhen, canPrepare, dateNames, latestSession, onSelect }: StepListProps) {
  const t = useT();
  const [form, setForm] = useState<'prepare' | 'interlude' | null>(null);
  const [title, setTitle] = useState('');
  const [dateInWorld, setDateInWorld] = useState('');
  const [afterSession, setAfterSession] = useState(latestSession ?? '');
  const [error, setError] = useState('');

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError('');
    try {
      const { n } = await studioApi.createItem({ kind: form, title, ...(form === 'interlude' ? { dateInWorld, afterSession } : {}) });
      setForm(null);
      setTitle('');
      setDateInWorld('');
      onSelect(n);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  // Saved as it is, the step joins the list
  const addWhen = async () => {
    setError('');
    try {
      await studioApi.update(13, { draft: (await studioApi.step(13)).draft });
      onSelect(13);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const openSession = async () => {
    setForm(null);
    setError('');
    try {
      onSelect((await studioApi.openSessionPlan()).n);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const open = (kind: 'prepare' | 'interlude') => {
    setForm(form === kind ? null : kind);
    setAfterSession(latestSession ?? '');
    setError('');
  };

  return (
    <nav className="studio-steps" aria-label={t('Studio steps')}>
      <ol>
        {steps.map(step => (
          <li key={step.n}>
            <button
              type="button"
              className={`studio-step${step.n === current ? ' current' : ''} ${step.status}`}
              aria-current={step.n === current ? 'step' : undefined}
              onClick={() => onSelect(step.n)}
            >
              <span className="studio-step-mark" aria-label={t(step.status)}>{MARK[step.status]}</span>
              <span className="studio-step-title">
                {step.n === 0 ? t(step.title) : `${step.position}. ${t(step.title)}`}
                {tokens(t, step.usage) && <span className="studio-step-usage">{tokens(t, step.usage)}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {canAddWhen && <button type="button" className="link-button studio-add-when" onClick={addWhen}>{t('+ This campaign takes place at another time')}</button>}

      <div className="studio-later">
        <div className="studio-later-buttons">
          {!isWorld && <button type="button" onClick={openSession}>{t('+ Session')}</button>}
          <button type="button" disabled={!canPrepare} aria-expanded={form === 'prepare'} onClick={() => open('prepare')}>{t('+ Prepare')}</button>
          {!isWorld && <button type="button" disabled={!canPrepare} aria-expanded={form === 'interlude'} onClick={() => open('interlude')}>{t('+ Interlude')}</button>}
        </div>
        {!canPrepare && <p>{isWorld ? t('+ Prepare adds to the world once its design has been ingested.') : t('+ Prepare and + Interlude are available after your first session.')}</p>}
        {error && !form && <p className="studio-error" role="alert">{t(error)}</p>}
        {form && (
          <form className="studio-item-form" onSubmit={create}>
            <label>
              {form === 'prepare' ? t('What are you preparing?') : t('What happened off-screen?')}
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder={form === 'prepare' ? t('The Frozen North') : t('The burning of Ashford')} autoFocus />
            </label>
            {form === 'interlude' && (
              <>
                <label>
                  {t('When, in the world')}
                  <DateInput value={dateInWorld} names={dateNames} onChange={setDateInWorld} />
                </label>
                <label>
                  {t('After session')}
                  <input value={afterSession} onChange={e => setAfterSession(e.target.value)} placeholder="session-14" />
                </label>
              </>
            )}
            {error && <p className="studio-error" role="alert">{t(error)}</p>}
            <button type="submit" disabled={!title.trim()}>{t('Start')}</button>
          </form>
        )}
        {items.length > 0 && (
          <ol className="studio-items">
            {[...items].reverse().map(item => (
              <li key={item.n}>
                <button
                  type="button"
                  className={`studio-step${item.n === current ? ' current' : ''} ${item.status}`}
                  aria-current={item.n === current ? 'step' : undefined}
                  onClick={() => onSelect(item.n)}
                >
                  <span className="studio-step-mark" aria-hidden="true">{ITEM_MARK[item.kind]}</span>
                  <span className="studio-step-title">
                    {item.kind === 'session' ? sourceTitle(t, item.title) : item.title}
                    <span className="studio-step-usage">{t(ITEM_KIND[item.kind])} · {item.kind === 'session' && item.status === 'written' ? t('ready') : t(ITEM_STATUS[item.status])}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </nav>
  );
}
