'use client';

import { useEffect, useRef, useState } from 'react';
import { parseNames } from '../../utils/names-format';
import { parsePeople } from '../../utils/people-format';
import { namesApi, peopleApi } from '../names-api';
import { useT } from '../../i18n/lang';

// What both stocks answer
interface View {
  text: string | null;
  older: boolean;
  vault: string;
}
interface Api {
  read: () => Promise<View>;
  fill: (vault: string) => Promise<View & { added: number }>;
  save: (vault: string, text: string, base: string) => Promise<View>;
}
type Translate = ReturnType<typeof useT>;
// In each a list of every item, whatever its group and kind
const countIn = (groups: { kinds: Partial<Record<string, unknown[]>> }[]) => groups.reduce((sum, g) => sum + Object.values(g.kinds).reduce((n, list) => n + (list?.length ?? 0), 0), 0);

const NAMES = {
  api: namesApi as Api,
  file: 'output/names.md',
  empty: '# Names\n\n## …\n\n### Women\n- …',
  count: (text: string) => countIn(parseNames(text)),
  words: (t: Translate) => ({
    title: t('Names ready to use'),
    about: t('A stock of names that follow these conventions, for the people and places you improvise at the table. For your eyes only.'),
    older: t('The conventions changed after these names were prepared: look through them, or ask for more.'),
    list: t('List of names'),
    format: t('One name a line, under a people or area (##) and a kind (###): Women, Men, Anyone, Places, Districts, Inns and shops. Keep the kinds in English.'),
    saved: t('Names saved.'),
    save: t('Save names'),
    filling: t('The AI is choosing the names…'),
    more: t('More names'),
    prepare: t('Prepare names'),
  }),
  total: (t: Translate, n: number) => t.n(n, '{n} name', '{n} names'),
  added: (t: Translate, n: number) => t.n(n, '{n} name added and saved. Remove it if it doesn’t fit.', '{n} names added and saved. Remove those that don’t fit.'),
};
const PEOPLE: typeof NAMES = {
  api: peopleApi,
  file: 'output/people.md',
  empty: '# People\n\n## …\n\n### Women\n- **…**\n  - Looks: …\n  - Manner: …\n  - Wants: …',
  count: text => countIn(parsePeople(text)),
  words: t => ({
    title: t('People ready to play'),
    about: t('A stock of people to play when the players talk to someone you didn’t prepare. They have no name: at the table the app gives them one from the names above. For your eyes only.'),
    older: t('The conventions, the tone or the style notes changed after these people were prepared: look through them, or ask for more.'),
    list: t('List of people'),
    format: t('One person under the other, under a people (##) and a kind (###): Women, Men, Anyone. Keep the kinds and the words Looks, Manner and Wants in English.'),
    saved: t('People saved.'),
    save: t('Save people'),
    filling: t('The AI is choosing the people…'),
    more: t('More people'),
    prepare: t('Prepare people'),
  }),
  total: (t, n) => t.n(n, '{n} person', '{n} people'),
  added: (t, n) => t.n(n, '{n} person added and saved. Remove them if they don’t fit.', '{n} people added and saved. Remove those that don’t fit.'),
};

interface StockProps {
  aiAvailable: boolean;
  // How many times the step was approved here, because that may change what the AI reads
  approvals: number;
}
export const NamesStock = (props: StockProps) => <Stock of={NAMES} {...props} />;
export const PeopleStock = (props: StockProps) => <Stock of={PEOPLE} {...props} />;

// A stock ready to use at the table, under the naming conventions: the AI fills it, the DM
// corrects it. It is a file in output/.
function Stock({ of, aiAvailable, approvals }: StockProps & { of: typeof NAMES }) {
  const t = useT();
  const { api } = of;
  const words = of.words(t);
  const [view, setView] = useState<View | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'' | 'fill' | 'save'>('');
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null);

  // What is on disk, for the saves that follow one another
  const onDisk = useRef<View | null>(null);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const take = (next: View) => {
    onDisk.current = next;
    setView(next);
    setText(next.text ?? '');
  };

  useEffect(() => {
    const load = async () => {
      try {
        const next = await api.read();
        const { older } = next;
        // After an approval only the notice: the DM may be writing
        if (onDisk.current) setView(v => v && { ...v, older });
        else take(next);
      } catch (err) {
        setResult({ kind: 'error', message: (err as Error).message });
      }
    };
    load();
  }, [approvals, api]);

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
      const saved = await api.save(from.vault, sent, from.text ?? '');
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
      setResult({ kind: 'ok', message: words.saved });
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
        const { added, ...next } = await api.fill(view.vault);
        take(next);
        setResult({ kind: 'ok', message: of.added(t, added) });
      } else setResult({ kind: 'ok', message: words.saved });
    } catch (err) {
      setResult({ kind: 'error', message: (err as Error).message });
    }
    setBusy('');
  };

  const count = of.count(text);
  const filled = count > 0;

  return (
    <section className="names-stock" aria-label={words.title}>
      <h3>{words.title}</h3>
      <p className="atlas-hint">{words.about}</p>
      {view && (
        <>
          {view.older && <p className="atlas-hint" role="status">{words.older}</p>}
          {(filled || text.trim()) && <p className="field-label">{of.file} · {of.total(t, count)}</p>}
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
            placeholder={of.empty}
            aria-label={words.list}
            spellCheck={false}
          />
          <p className="atlas-hint">{words.format}</p>
        </>
      )}
      <div className="studio-approve">
        {result && <p className={`studio-result ${result.kind}`} role="status">{result.kind === 'error' ? t(result.message) : result.message}</p>}
        <button type="button" className="secondary" disabled={!view || busy !== ''} onClick={() => run('save')}>{busy === 'save' ? t('Saving…') : words.save}</button>
        <button type="button" disabled={!view || busy !== '' || !aiAvailable} onClick={() => run('fill')}>{busy === 'fill' ? words.filling : filled ? words.more : words.prepare}</button>
      </div>
    </section>
  );
}
