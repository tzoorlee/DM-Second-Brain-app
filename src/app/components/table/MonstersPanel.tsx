'use client';

import { useEffect, useState } from 'react';
import type { MonstersView, OwnMonster } from '../../utils/monsters';
import type { Monster } from '../../utils/monsters-format';
import { italianName, searchable } from '../../utils/monster-names';
import { fold } from '../../utils/names-format';
import { crValue, MONSTER_TYPES } from '../../utils/srd-monsters';
import { monstersApi } from '../names-api';
import { useT } from '../../i18n/lang';

const SHOWN = 40;

// A monster to open: its stat block, and how it is here when it is one of the DM's
export interface OpenMonster {
  name: string;
  own: OwnMonster | null;
  vault: string;
  attribution: string;
}

// The stat block open when one was adapted from it and kept becomes the DM's own
export const nowKept = (open: OpenMonster | null, kept: Monster): OpenMonster | null =>
  (open && !open.own && open.name === kept.from ? { ...open, own: { ...kept, inWorld: false } } : open);

interface MonstersPanelProps {
  onOpen: (monster: OpenMonster) => void;
  // Changes when a monster is kept, or the rules are downloaded: the list is read again
  stamp: number;
  // The campaign the page shows, when it is known
  known?: string;
}

// The search among the monsters of the SRD and the DM's own. No AI.
export default function MonstersPanel({ onOpen, stamp, known }: MonstersPanelProps) {
  const t = useT();
  const [view, setView] = useState<MonstersView | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [cr, setCr] = useState('');
  const [type, setType] = useState('');

  const vault = known ?? view?.vault;
  useEffect(() => {
    let on = true;
    const load = async () => {
      try {
        const next = await monstersApi.read();
        if (!on) return;
        // Another campaign was opened in another tab: its monsters must not arrive here
        if (vault && next.vault !== vault) return setError('Another campaign was opened meanwhile.');
        setView(next);
        setError('');
      } catch (err) {
        if (on) setError((err as Error).message);
      }
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      on = false;
      window.removeEventListener('focus', load);
    };
  }, [stamp, vault]);

  if (!view) return error ? <p className="studio-error" role="alert">{t(error)}</p> : null;
  if (!view.srd.length) {
    return (
      <p className="atlas-hint">
        {view.world === null
          ? t('There are no SRD monsters here: download the rules in the World Studio, step Rules reference (SRD).')
          : t('There are no SRD monsters here: open the world and download the rules in its World Studio, step Rules reference (SRD).')}
      </p>
    );
  }

  const bySrd = new Map(view.srd.map(m => [fold(m.name), m]));
  const all = [
    ...view.own.map(own => ({ own, name: own.name, srd: bySrd.get(fold(own.from)) ?? null, words: `${fold(own.name)} ${searchable(own.from)}` })),
    ...view.srd.map(srd => ({ own: null, name: srd.name, srd, words: searchable(srd.name) })),
  ];
  const wanted = fold(query).split(' ').filter(Boolean);
  const asked = wanted.length > 0 || !!cr || !!type;
  // Called just so, then beginning so, then the others
  const rank = (m: (typeof all)[number]) => {
    const names = [m.name, italianName(m.srd?.name ?? '') ?? ''].map(fold);
    const q = wanted.join(' ');
    if (!q) return 2;
    return names.includes(q) ? 0 : names.some(n => n.startsWith(q)) ? 1 : 2;
  };
  const found = all
    .filter(m => (asked || m.own) && wanted.every(w => m.words.includes(w)) && (!cr || m.srd?.cr === cr) && (!type || m.srd?.type === type))
    .sort((a, b) => Number(!a.own) - Number(!b.own) || rank(a) - rank(b) || a.name.localeCompare(b.name));
  const crs = [...new Set(view.srd.flatMap(m => m.cr ?? []))].sort((a, b) => crValue(a) - crValue(b));
  const types = MONSTER_TYPES.filter(x => view.srd.some(m => m.type === x));
  const italian = (english: string) => {
    const name = t.lang === 'it' ? italianName(english) : null;
    return name && fold(name) !== fold(english) ? name : null;
  };

  return (
    <div className="names-body">
      <input type="search" value={query} maxLength={80} onChange={e => setQuery(e.target.value)} placeholder={t('Skeleton, wolf, guard…')} aria-label={t('Search the monsters')} />
      <div className="names-choice">
        <select value={cr} aria-label={t('Challenge rating')} onChange={e => setCr(e.target.value)}>
          <option value="">{t('Any CR')}</option>
          {crs.map(c => <option key={c} value={c}>{t('CR {cr}', { cr: c })}</option>)}
        </select>
        <select value={type} aria-label={t('Type of monster')} onChange={e => setType(e.target.value)}>
          <option value="">{t('Any type')}</option>
          {types.map(x => <option key={x} value={x}>{t(x)}</option>)}
        </select>
      </div>
      {found.length > 0 && (
        <ul className="monster-list">
          {found.slice(0, SHOWN).map(m => (
            <li key={`${m.own ? (m.own.inWorld ? 'world' : 'own') : 'srd'} ${m.name}`}>
              <button type="button" className="secondary" onClick={() => onOpen({ name: m.own?.from ?? m.name, own: m.own, vault: view.vault, attribution: view.attribution })}>
                <span>
                  <strong>{m.name}</strong>
                  {m.own ? <small>{t('yours, from {name}', { name: m.own.from })}</small> : italian(m.name) && <small>{italian(m.name)}</small>}
                </span>
                <small>{!m.srd ? t('not in this SRD') : !m.srd.sound ? t('damaged') : `${t('CR {cr}', { cr: m.srd.cr! })}${m.srd.type ? ` · ${t(m.srd.type)}` : ''}`}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {found.length > SHOWN && <p className="atlas-hint">{t('{n} more: narrow the search.', { n: found.length - SHOWN })}</p>}
      {asked && !found.length && <p className="atlas-hint">{t('No monster like this in the SRD.')}</p>}
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
    </div>
  );
}
