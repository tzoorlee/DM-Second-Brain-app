'use client';

import { useEffect, useRef, useState } from 'react';
import type { NamesView } from '../../utils/names';
import { NAME_KINDS, type NameKind } from '../../utils/names-format';
import { namesApi, noStock, some } from '../names-api';
import { useT } from '../../i18n/lang';

const SHOWN = 3;
// The last group and kind chosen, in this browser
const CHOICE_KEY = 'dm-second-brain:names';

const lastChoice = (): { group?: string; kind?: string } => {
  try {
    return JSON.parse(localStorage.getItem(CHOICE_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

// Groups with nothing left are not offered
const readStock = async () => {
  const view = await namesApi.read();
  return { ...view, groups: view.groups.filter(g => Object.keys(g.kinds).length) };
};
const free = (v: NamesView, group: string, kind: NameKind) => v.groups.find(g => g.title === group)?.kinds[kind] ?? [];

// A name for someone the DM didn't prepare: three from the stock at once, or made to measure
// by the AI. In DM view only.
export default function NamesBox({ onUse }: { onUse: (name: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<NamesView | null>(null);
  const [group, setGroup] = useState('');
  const [kind, setKind] = useState<NameKind>('Women');
  const [shown, setShown] = useState<string[]>([]);
  // The names of the AI take the place of those of the stock, until the DM goes back
  const [asked, setAsked] = useState<string[] | null>(null);
  const [request, setRequest] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  // Those the AI gave for this request
  const given = useRef<{ request: string; names: string[] }>({ request: '', names: [] });

  // Other names than those on screen, as long as there are any
  const draw = (v: NamesView, g: string, k: NameKind, not: string[] = []) => {
    const all = free(v, g, k);
    const others = all.filter(n => !not.includes(n));
    setShown([...some(others, SHOWN), ...some(all.filter(n => not.includes(n)), Math.max(0, SHOWN - others.length))]);
    setAsked(null);
  };

  const choose = (v: NamesView, g: string, k: NameKind | undefined) => {
    const kinds = v.groups.find(x => x.title === g)?.kinds ?? {};
    const now = k && kinds[k] ? k : (NAME_KINDS.find(x => kinds[x]) ?? 'Women');
    setGroup(g);
    setKind(now);
    draw(v, g, now);
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify({ group: g, kind: now }));
    } catch {
      // Storage can be unavailable: the choice lasts as long as the page
    }
  };

  // Names used, or added to the stock, in another tab
  const vault = view?.vault;
  useEffect(() => {
    if (!vault) return;
    const again = async () => {
      const next = await readStock().catch(() => null);
      // Another campaign was opened: this page still shows the old one, and its changes are refused
      if (next?.vault === vault) setView(next);
    };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [vault]);

  const toggle = async () => {
    setOpen(!open);
    if (open || view?.groups.length) return;
    setError('');
    try {
      const full = await readStock();
      setView(full);
      const last = lastChoice();
      const first = full.groups.find(g => g.title === last.group) ?? full.groups[0];
      if (first) choose(full, first.title, NAME_KINDS.find(k => k === last.kind));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const wanted = request.trim();
    if (!wanted || asking || !view) return;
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
    if (!view) return;
    // The button goes away: the keyboard stays in the list
    const item = button.closest('li');
    const near = item?.nextElementSibling ?? item?.previousElementSibling;
    (near?.querySelector('button') ?? button.closest('.names-body')?.querySelector<HTMLElement>('.names-more button, input'))?.focus();
    onUse(name);
    setView(v => v && { ...v, groups: v.groups.map(g => ({ ...g, kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, names]) => [k, names.filter(n => n !== name)])) })) });
    setShown(s => s.filter(n => n !== name));
    setAsked(a => a && a.filter(n => n !== name));
    // The name is in the notes whatever happens: only its mark in the stock could be missing
    namesApi.use(view.vault, name).catch(err => setError((err as Error).message));
  };

  const kinds = view?.groups.find(g => g.title === group)?.kinds ?? {};
  const left = view ? free(view, group, kind) : [];
  const names = asked ?? shown.filter(n => left.includes(n));

  return (
    <section className="names-box" aria-label={t('Names')}>
      <button type="button" className="atlas-fold" aria-expanded={open} onClick={toggle}>{open ? '▾' : '▸'} {t('Names')}</button>
      {open && (
        <div className="names-body">
          {view && view.groups.length > 0 && (
            <div className="names-choice">
              <select value={group} disabled={asking} aria-label={t('People or area')} onChange={e => choose(view, e.target.value, kind)}>
                {view.groups.map(g => <option key={g.title} value={g.title}>{g.title}</option>)}
              </select>
              <select value={kind} disabled={asking} aria-label={t('Kind of name')} onChange={e => choose(view, group, e.target.value as NameKind)}>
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
          {view && !asked && left.length === 0 && <p className="atlas-hint">{t(noStock(view.world))}</p>}
          {view && view.groups.length > 0 && (
            <div className="names-more">
              {asked
                ? <button type="button" className="secondary" onClick={() => draw(view, group, kind)}>{t('Back to the stock')}</button>
                : <button type="button" className="secondary" disabled={!left.length} onClick={() => draw(view, group, kind, shown)}>{t('Three more')}</button>}
            </div>
          )}
          {view && (
            <form className="names-ask" onSubmit={ask}>
              <input value={request} maxLength={500} onChange={e => setRequest(e.target.value)} placeholder={t('A dwarf innkeeper, a bit shady…')} aria-label={t('Who or what the name is for')} />
              <button type="submit" className="secondary" disabled={asking || !request.trim()}>{asking ? t('Asking…') : t('Ask the AI')}</button>
            </form>
          )}
          {error && <p className="studio-error" role="alert">{t(error)}</p>}
        </div>
      )}
    </section>
  );
}
