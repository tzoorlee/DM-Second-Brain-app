'use client';

import { useEffect, useState } from 'react';
import type { NamesView } from '../../utils/names';
import type { PeopleView } from '../../utils/people';
import { personKey, type Person } from '../../utils/people-format';
import { namesApi, peopleApi } from '../names-api';
import { useT } from '../../i18n/lang';
import NamesPanel from './NamesPanel';
import PeoplePanel from './PeoplePanel';
import { keepChoice, lastChoice } from './stock-choice';

const TAB_KEY = 'dm-second-brain:names-tab';
type Tab = 'names' | 'people';

// Groups and kinds with nothing left are not offered
const without = <T, G extends { kinds: Partial<Record<string, T[]>> }>(groups: G[], gone: (item: T) => boolean): G[] => groups
  .map(g => ({ ...g, kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, list]) => [k, (list ?? []).filter(x => !gone(x))]).filter(([, list]) => list!.length)) }))
  .filter(g => Object.keys(g.kinds).length);

interface NamesBoxProps {
  onUse: (name: string) => void;
  onUsePerson: (person: Person, name: string) => void;
}

// A name, or a person to play, for someone the DM didn't prepare. In DM view only.
export default function NamesBox({ onUse, onUsePerson }: NamesBoxProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('names');
  const [names, setNames] = useState<NamesView | null>(null);
  const [people, setPeople] = useState<PeopleView | null>(null);
  // A panel begins again only when there was nothing in it
  const [begun, setBegun] = useState({ names: 0, people: 0 });
  const [errors, setErrors] = useState<Partial<Record<Tab, string>>>({});

  // One that can't be read must not take the other away
  const load = async () => {
    const [n, p] = await Promise.allSettled([namesApi.read(), peopleApi.read()]);
    if (n.status === 'fulfilled') setNames({ ...n.value, groups: without(n.value.groups, () => false) });
    if (p.status === 'fulfilled') setPeople(p.value);
    setBegun(b => ({ names: b.names + (names?.groups.length ? 0 : 1), people: b.people + (people?.groups.length ? 0 : 1) }));
    const said = (r: PromiseSettledResult<unknown>) => (r.status === 'rejected' ? (r.reason as Error).message : undefined);
    setErrors({ names: said(n), people: said(p) });
  };

  // Used, or added to the stock, in another tab of the browser
  const vault = (names ?? people)?.vault;
  useEffect(() => {
    if (!vault) return;
    const again = async () => {
      const [n, p] = await Promise.all([namesApi.read().catch(() => null), peopleApi.read().catch(() => null)]);
      // Another campaign was opened: this page still shows the old one, and its changes are refused
      if (n?.vault === vault) setNames({ ...n, groups: without(n.groups, () => false) });
      if (p?.vault === vault) setPeople(p);
    };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [vault]);

  const toggle = () => {
    setOpen(!open);
    if (open) return;
    if (!vault && lastChoice(TAB_KEY).tab === 'people') setTab('people');
    if (!names?.groups.length || !people?.groups.length) load();
  };

  const choose = (next: Tab) => {
    setTab(next);
    keepChoice(TAB_KEY, { tab: next });
  };

  const takeName = (name: string) => setNames(v => v && { ...v, groups: v.groups.map(g => ({ ...g, kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, list]) => [k, list.filter(n => n !== name)])) })) });
  const takePerson = (person: Person) => setPeople(v => v && { ...v, groups: without(v.groups, (p: Person) => personKey(p) === personKey(person)) });

  return (
    <section className="names-box" aria-label={t('Names and people')}>
      <button type="button" className="atlas-fold" aria-expanded={open} onClick={toggle}>{open ? '▾' : '▸'} {t('Names and people')}</button>
      {/* Closed or on the other tab, what was asked of the AI stays */}
      <div hidden={!open}>
        <div className="names-tabs" role="group" aria-label={t('What to look for')}>
          <button type="button" className="secondary" aria-pressed={tab === 'names'} onClick={() => choose('names')}>{t('Names')}</button>
          <button type="button" className="secondary" aria-pressed={tab === 'people'} onClick={() => choose('people')}>{t('NPCs')}</button>
        </div>
        {errors[tab] && <p className="studio-error" role="alert">{t(errors[tab])}</p>}
        <div hidden={tab !== 'names'}>
          {names && <NamesPanel key={begun.names} view={names} onUse={onUse} onTaken={takeName} />}
        </div>
        <div hidden={tab !== 'people'}>
          {people && <PeoplePanel key={begun.people} view={people} names={names} onUse={onUsePerson} onTaken={takePerson} onNameTaken={takeName} />}
        </div>
      </div>
    </section>
  );
}
