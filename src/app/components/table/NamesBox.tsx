'use client';

import { useEffect, useState } from 'react';
import type { NamesView } from '../../utils/names';
import type { PeopleView } from '../../utils/people';
import { personKey, type Person } from '../../utils/people-format';
import { namesApi, peopleApi } from '../names-api';
import { useT } from '../../i18n/lang';
import MonstersPanel, { type OpenMonster } from './MonstersPanel';
import NamesPanel from './NamesPanel';
import PeoplePanel from './PeoplePanel';
import { keepChoice, lastChoice } from './stock-choice';

const TAB_KEY = 'dm-second-brain:names-tab';
type Tab = 'names' | 'people' | 'monsters';

// Groups and kinds with nothing left are not offered
const without = <T, G extends { kinds: Partial<Record<string, T[]>> }>(groups: G[], gone: (item: T) => boolean): G[] => groups
  .map(g => ({ ...g, kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, list]) => [k, (list ?? []).filter(x => !gone(x))]).filter(([, list]) => list!.length)) }))
  .filter(g => Object.keys(g.kinds).length);

interface NamesBoxProps {
  onUse: (name: string) => void;
  onUsePerson: (person: Person, name: string) => void;
  onOpenMonster: (monster: OpenMonster) => void;
  // Changes when a monster is kept
  monstersStamp: number;
}

// A name, a person to play or a monster, for someone the DM didn't prepare. In DM view only.
export default function NamesBox({ onUse, onUsePerson, onOpenMonster, monstersStamp }: NamesBoxProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('names');
  const [names, setNames] = useState<NamesView | null>(null);
  const [people, setPeople] = useState<PeopleView | null>(null);
  // Names given on this page, also those of the AI, which are not in the stock
  const [taken, setTaken] = useState<string[]>([]);
  const [errors, setErrors] = useState<Partial<Record<Tab, string>>>({});

  // One that can't be read must not take the other away. `known`: the campaign this page shows;
  // another one may have been opened since, and its stock must not arrive here.
  const load = async (known?: string) => {
    const [n, p] = await Promise.allSettled([namesApi.read(), peopleApi.read()]);
    const here = (r: PromiseSettledResult<{ vault: string }>) => r.status === 'fulfilled' && (!known || r.value.vault === known);
    if (n.status === 'fulfilled' && here(n)) setNames({ ...n.value, groups: without(n.value.groups, () => false) });
    if (p.status === 'fulfilled' && here(p)) setPeople(p.value);
    const said = (r: PromiseSettledResult<unknown>) => (r.status === 'rejected' ? (r.reason as Error).message : undefined);
    setErrors({ names: said(n), people: said(p) });
  };

  // Used, or added to the stock, in another tab of the browser
  const vault = (names ?? people)?.vault;
  useEffect(() => {
    if (!vault) return;
    const again = () => void load(vault);
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [vault]);

  const toggle = () => {
    setOpen(!open);
    if (open) return;
    const last = lastChoice(TAB_KEY).tab;
    if (!vault && (last === 'people' || last === 'monsters')) setTab(last);
    if (!names || !people) load(vault);
  };

  const choose = (next: Tab) => {
    setTab(next);
    keepChoice(TAB_KEY, { tab: next });
  };

  const takeName = (name: string) => {
    setTaken(list => [...list, name]);
    setNames(v => v && { ...v, groups: v.groups.map(g => ({ ...g, kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, list]) => [k, list.filter(n => n !== name)])) })) });
  };
  const takePerson = (person: Person) => setPeople(v => v && { ...v, groups: without(v.groups, (p: Person) => personKey(p) === personKey(person)) });

  return (
    <section className="names-box" aria-label={t('Names, NPCs and monsters')}>
      <button type="button" className="atlas-fold" aria-expanded={open} onClick={toggle}>{open ? '▾' : '▸'} {t('Names, NPCs and monsters')}</button>
      {/* Closed or on the other tab, what was asked of the AI stays */}
      <div hidden={!open}>
        <div className="names-tabs" role="group" aria-label={t('What to look for')}>
          <button type="button" className="secondary" aria-pressed={tab === 'names'} onClick={() => choose('names')}>{t('Names')}</button>
          <button type="button" className="secondary" aria-pressed={tab === 'people'} onClick={() => choose('people')}>{t('NPCs')}</button>
          <button type="button" className="secondary" aria-pressed={tab === 'monsters'} onClick={() => choose('monsters')}>{t('Monsters')}</button>
        </div>
        {errors[tab] && <p className="studio-error" role="alert">{t(errors[tab])}</p>}
        <div hidden={tab !== 'names'}>
          {names && <NamesPanel view={names} onUse={onUse} onTaken={takeName} />}
        </div>
        <div hidden={tab !== 'people'}>
          {people && <PeoplePanel view={people} names={names} taken={taken} onUse={onUsePerson} onTaken={takePerson} onNameTaken={takeName} />}
        </div>
        <div hidden={tab !== 'monsters'}>
          {vault && <MonstersPanel onOpen={onOpenMonster} stamp={monstersStamp} known={vault} />}
        </div>
      </div>
    </section>
  );
}
