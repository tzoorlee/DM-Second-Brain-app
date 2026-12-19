'use client';

import { useRef, useState } from 'react';
import type { NamesView } from '../../utils/names';
import { NAME_KINDS, type NameKind } from '../../utils/names-format';
import { namesApi, noStock, some } from '../names-api';
import { useT } from '../../i18n/lang';
import { keepChoice, lastChoice } from './stock-choice';

const SHOWN = 3;
// The last group and kind chosen, in this browser
const CHOICE_KEY = 'dm-second-brain:names';

const free = (v: NamesView, group: string, kind: NameKind) => v.groups.find(g => g.title === group)?.kinds[kind] ?? [];

// The group, the kind if the group has it, and some names
function start(v: NamesView, g: string, k?: NameKind) {
  const kinds = v.groups.find(x => x.title === g)?.kinds ?? {};
  const kind = k && kinds[k] ? k : (NAME_KINDS.find(x => kinds[x]) ?? 'Women');
  return { group: g, kind, shown: some(free(v, g, kind), SHOWN) };
}

interface NamesPanelProps {
  view: NamesView;
  onUse: (name: string) => void;
  // The name leaves the stock on this page
  onTaken: (name: string) => void;
}

// A name for someone or somewhere the DM didn't prepare: three from the stock at once, or made
// to measure by the AI.
export default function NamesPanel({ view, onUse, onTaken }: NamesPanelProps) {
  const t = useT();
  const begin = () => {
    const last = lastChoice(CHOICE_KEY);
    return start(view, (view.groups.find(g => g.title === last.group) ?? view.groups[0])?.title ?? '', NAME_KINDS.find(k => k === last.kind));
  };
  const [{ group, kind, shown }, setChoice] = useState(begin);
  // There was nothing in the stock, and now there is
  if (!group && view.groups.length) setChoice(begin());
  // The names of the AI take the place of those of the stock, until the DM goes back
  const [asked, setAsked] = useState<string[] | null>(null);
  const [request, setRequest] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  // Those the AI gave for this request
  const given = useRef<{ request: string; names: string[] }>({ request: '', names: [] });

  // Other names than those on screen, as long as there are any
  const draw = (not: string[] = []) => {
    const all = free(view, group, kind);
    const others = all.filter(n => !not.includes(n));
    setChoice({ group, kind, shown: [...some(others, SHOWN), ...some(all.filter(n => not.includes(n)), Math.max(0, SHOWN - others.length))] });
    setAsked(null);
  };

  const choose = (g: string, k: NameKind) => {
    const next = start(view, g, k);
    setChoice(next);
    setAsked(null);
    keepChoice(CHOICE_KEY, { group: g, kind: next.kind });
  };

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const wanted = request.trim();
    if (!wanted || asking) return;
    if (given.current.request !== wanted) given.current = { request: wanted, names: [] };
    setAsking(true);
    setError('');
    try {
      const { names } = await namesApi.ask(view.vault, wanted, group, kind, given.current.names);
      given.current.names.push(...names);
      setAsked(names);
    } catch (err) {
      setError((err as Error).message);
    }
    setAsking(false);
  };

  const use = (name: string, button: HTMLButtonElement) => {
    // The button goes away: the keyboard stays in the list
    const item = button.closest('li');
    const near = item?.nextElementSibling ?? item?.previousElementSibling;
    (near?.querySelector('button') ?? button.closest('.names-body')?.querySelector<HTMLElement>('.names-more button, input'))?.focus();
    onUse(name);
    onTaken(name);
    setChoice(c => ({ ...c, shown: c.shown.filter(n => n !== name) }));
    setAsked(a => a && a.filter(n => n !== name));
    // The name is in the notes whatever happens: only its mark in the stock could be missing
    namesApi.use(view.vault, name).catch(err => setError((err as Error).message));
  };

  const kinds = view.groups.find(g => g.title === group)?.kinds ?? {};
  const left = free(view, group, kind);
  const names = asked ?? shown.filter(n => left.includes(n));

  return (
    <div className="names-body">
      {view.groups.length > 0 && (
        <div className="names-choice">
          <select value={group} disabled={asking} aria-label={t('People or area')} onChange={e => choose(e.target.value, kind)}>
            {[...new Set([group, ...view.groups.map(g => g.title)])].map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <select value={kind} disabled={asking} aria-label={t('Kind of name')} onChange={e => choose(group, e.target.value as NameKind)}>
            {NAME_KINDS.filter(k => kinds[k] || k === kind).map(k => <option key={k} value={k}>{t(k)}</option>)}
          </select>
        </div>
      )}
      {names.length > 0 && (
        <ul className="names-list" aria-live="polite">
          {names.map(name => (
            <li key={name}>
              <span>{name}</span>
              <button type="button" className="secondary" aria-label={t('Use {name}', { name })} onClick={e => use(name, e.currentTarget)}>{t('Use')}</button>
            </li>
          ))}
        </ul>
      )}
      {!asked && left.length === 0 && <p className="atlas-hint">{t(noStock(view.world))}</p>}
      {view.groups.length > 0 && (
        <div className="names-more">
          {asked
            ? <button type="button" className="secondary" onClick={() => draw()}>{t('Back to the stock')}</button>
            : <button type="button" className="secondary" disabled={!left.length} onClick={() => draw(shown)}>{t('Three more')}</button>}
        </div>
      )}
      <form className="names-ask" onSubmit={ask}>
        <input value={request} maxLength={500} onChange={e => setRequest(e.target.value)} placeholder={t('A dwarf innkeeper, a bit shady…')} aria-label={t('Who or what the name is for')} />
        <button type="submit" className="secondary" disabled={asking || !request.trim()}>{asking ? t('Asking…') : t('Ask the AI')}</button>
      </form>
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
    </div>
  );
}
