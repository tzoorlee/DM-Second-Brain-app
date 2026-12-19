'use client';

import { useEffect, useRef, useState } from 'react';
import type { NamesView } from '../../utils/names';
import { parseNames } from '../../utils/names-format';
import { namesApi } from '../names-api';
import { useT } from '../../i18n/lang';

// The stock of names ready to use, under the naming conventions: the AI fills it, the DM
// corrects it. It is the file output/names.md. `approvals`: how many times the step was approved
// here, because that may change the conventions.
export default function NamesStock({ aiAvailable, approvals }: { aiAvailable: boolean; approvals: number }) {
  const t = useT();
  const [view, setView] = useState<NamesView | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'' | 'fill' | 'save'>('');
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null);

  // What is on disk, for the saves that follow one another
  const onDisk = useRef<NamesView | null>(null);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const take = (next: NamesView) => {
    onDisk.current = next;
    setView(next);
    setText(next.text ?? '');
  };

  useEffect(() => {
    const load = async () => {
      try {
        const next = await namesApi.read();
        const { older } = next;
        // After an approval only the notice: the DM may be writing
        if (onDisk.current) setView(v => v && { ...v, older });
        else take(next);
      } catch (err) {
        setResult({ kind: 'error', message: (err as Error).message });
      }
    };
    load();
  }, [approvals]);

  const dirty = view !== null && text !== view.text;
  // Ask before leaving with unsaved edits
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Saves one after another; the text stays as it is, because the DM may have written on
  const save = () => {
    const sent = text;
    const next = saving.current.catch(() => {}).then(async () => {
      const from = onDisk.current;
      if (!from || sent === from.text) return;
      const saved = await namesApi.save(from.vault, sent, from.text ?? '');
      onDisk.current = saved;
      setView(saved);
    });
    saving.current = next;
    return next;
  };

  // Like the draft: clicking another step must not lose the corrections
  const saveOnBlur = async () => {
    if (!dirty) return;
    try {
      await save();
      setResult({ kind: 'ok', message: t('Names saved.') });
    } catch (err) {
      setResult({ kind: 'error', message: (err as Error).message });
    }
  };

  // Edits are saved first, or the names the AI adds would put them aside
  const run = async (what: 'fill' | 'save') => {
    if (!view) return;
    setBusy(what);
    setResult(null);
    try {
      await save();
      if (what === 'fill') {
        const { added, ...next } = await namesApi.fill(view.vault);
        take(next);
        setResult({ kind: 'ok', message: t.n(added, '{n} name added and saved. Remove it if it doesn’t fit.', '{n} names added and saved. Remove those that don’t fit.') });
      } else setResult({ kind: 'ok', message: t('Names saved.') });
    } catch (err) {
      setResult({ kind: 'error', message: (err as Error).message });
    }
    setBusy('');
  };

  const count = parseNames(text).reduce((sum, g) => sum + Object.values(g.kinds).reduce((n, list) => n + list.length, 0), 0);
  const filled = count > 0;

  return (
    <section className="names-stock" aria-label={t('Names ready to use')}>
      <h3>{t('Names ready to use')}</h3>
      <p className="atlas-hint">{t('A stock of names that follow these conventions, for the people and places you improvise at the table. For your eyes only.')}</p>
      {view && (
        <>
          {view.older && <p className="atlas-hint" role="status">{t('The conventions changed after these names were prepared: look through them, or ask for more.')}</p>}
          {(filled || text.trim()) && <p className="field-label">{'output/names.md'} · {t.n(count, '{n} name', '{n} names')}</p>}
          <textarea
            className="names-text"
            value={text}
            rows={filled ? 12 : 4}
            readOnly={busy !== ''}
            onChange={e => {
              setText(e.target.value);
              setResult(null);
            }}
            onBlur={saveOnBlur}
            placeholder={'# Names\n\n## …\n\n### Women\n- …'}
            aria-label={t('List of names')}
            spellCheck={false}
          />
          <p className="atlas-hint">{t('One name a line, under a people or area (##) and a kind (###): Women, Men, Anyone, Places, Districts, Inns and shops. Keep the kinds in English.')}</p>
        </>
      )}
      <div className="studio-approve">
        {result && <p className={`studio-result ${result.kind}`} role="status">{result.kind === 'error' ? t(result.message) : result.message}</p>}
        <button type="button" className="secondary" disabled={!view || busy !== ''} onClick={() => run('save')}>{busy === 'save' ? t('Saving…') : t('Save names')}</button>
        <button type="button" disabled={!view || busy !== '' || !aiAvailable} onClick={() => run('fill')}>{busy === 'fill' ? t('The AI is choosing the names…') : filled ? t('More names') : t('Prepare names')}</button>
      </div>
    </section>
  );
}
