'use client';

import { useRef, useState } from 'react';
import type { NamesView } from '../../utils/names';
import type { PeopleView } from '../../utils/people';
import { fold } from '../../utils/names-format';
import { PERSON_KINDS, personKey, type Person, type PersonKind } from '../../utils/people-format';
import { namesApi, noPeople, noStock, peopleApi, some } from '../names-api';
import { useT } from '../../i18n/lang';
import { keepChoice, lastChoice } from './stock-choice';

const CHOICE_KEY = 'dm-second-brain:people';

// `names`: those the AI gave for them, when they are not from the stock. `used`: they are in the
// notes already, and stay on screen to be played.
interface Shown {
  person: Person;
  name: string;
  names?: string[];
  used: boolean;
}

const free = (v: PeopleView, group: string, kind: PersonKind) => v.groups.find(g => g.title === group)?.kinds[kind] ?? [];
// The names of the same people, whatever the capitals in the title. Some peoples have names for
// women and men and others for anyone, and the two stocks may not agree on which.
function namesFor(names: NamesView | null, group: string, kind: PersonKind): string[] {
  const kinds = names?.groups.find(g => fold(g.title) === fold(group))?.kinds ?? {};
  if (kinds[kind]?.length) return kinds[kind];
  return kind === 'Anyone' ? [...(kinds.Women ?? []), ...(kinds.Men ?? [])] : (kinds.Anyone ?? []);
}

const another = (view: PeopleView, names: NamesView | null, group: string, kind: PersonKind, not?: Person): Shown | null => {
  const all = free(view, group, kind);
  const others = not ? all.filter(p => personKey(p) !== personKey(not)) : all;
  const [person] = some(others.length ? others : all, 1);
  return person ? { person, name: some(namesFor(names, group, kind), 1)[0] ?? '', used: false } : null;
};

function start(view: PeopleView, names: NamesView | null, group: string, k?: PersonKind) {
  const kinds = view.groups.find(g => g.title === group)?.kinds ?? {};
  const kind = k && kinds[k] ? k : (PERSON_KINDS.find(x => kinds[x]) ?? 'Women');
  return { group, kind, shown: another(view, names, group, kind) };
}

interface PeoplePanelProps {
  view: PeopleView;
  // Those ready to use; null when they can't be read
  names: NamesView | null;
  // Names already given on this page
  taken: string[];
  onUse: (person: Person, name: string) => void;
  onTaken: (person: Person) => void;
  onNameTaken: (name: string) => void;
}

// Someone to play at once: one person at a time from the stock, with a name from the stock of
// names, or made to measure by the AI.
export default function PeoplePanel({ view, names, taken, onUse, onTaken, onNameTaken }: PeoplePanelProps) {
  const t = useT();
  const begin = () => {
    const last = lastChoice(CHOICE_KEY);
    return start(view, names, (view.groups.find(g => g.title === last.group) ?? view.groups[0])?.title ?? '', PERSON_KINDS.find(k => k === last.kind));
  };
  const [{ group, kind, shown }, setChoice] = useState(begin);
  // The person of the AI takes the place of the one from the stock, until the DM goes back
  const [asked, setAsked] = useState<Shown | null>(null);
  const [request, setRequest] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  // Those the AI gave for this request
  const given = useRef<{ request: string; names: string[] }>({ request: '', names: [] });

  const left = free(view, group, kind);
  const freeNames = (s: Shown) => s.names?.filter(n => !taken.includes(n)) ?? namesFor(names, group, kind);

  // There was nothing in the stock, and now there is
  if (!group && view.groups.length) setChoice(begin());
  // Used meanwhile, here or in another tab: a person or a name is never given twice
  else if (shown && !shown.used && !left.some(p => personKey(p) === personKey(shown.person))) setChoice({ group, kind, shown: another(view, names, group, kind) });
  else {
    const named = (s: Shown): Shown | null => {
      const all = freeNames(s);
      return s.used || all.includes(s.name) || (!s.name && !all.length) ? null : { ...s, name: (s.names ? all : some(all, 1))[0] ?? '' };
    };
    const renamed = shown && named(shown);
    if (renamed) setChoice({ group, kind, shown: renamed });
    const renamedAsked = asked && named(asked);
    if (renamedAsked) setAsked(renamedAsked);
  }

  const now = asked ?? shown;
  const change = (next: Shown) => (asked ? setAsked(next) : setChoice(c => ({ ...c, shown: next })));

  const choose = (g: string, k: PersonKind) => {
    const next = start(view, names, g, k);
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
      const { person, names: own } = await peopleApi.ask(view.vault, wanted, group, kind, given.current.names);
      given.current.names.push(own[0] ?? person.who);
      setAsked({ person, name: own[0] ?? '', names: own, used: false });
    } catch (err) {
      setError((err as Error).message);
    }
    setAsking(false);
  };

  const use = async () => {
    if (!now || now.used) return;
    onUse(now.person, now.name);
    change({ ...now, used: true });
    if (!asked) onTaken(now.person);
    if (now.name) onNameTaken(now.name);
    // They are in the notes whatever happens: only their mark in the stock could be missing
    try {
      if (!asked) await peopleApi.use(view.vault, personKey(now.person));
      if (now.name) await namesApi.use(view.vault, now.name);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const kinds = view.groups.find(g => g.title === group)?.kinds ?? {};
  const otherNames = now ? freeNames(now).filter(n => n !== now.name) : [];

  return (
    <div className="names-body">
      {view.groups.length > 0 && (
        <div className="names-choice">
          <select value={group} disabled={asking} aria-label={t('People or area')} onChange={e => choose(e.target.value, kind)}>
            {[...new Set([group, ...view.groups.map(g => g.title)])].map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <select value={kind} disabled={asking} aria-label={t('Kind of person')} onChange={e => choose(group, e.target.value as PersonKind)}>
            {PERSON_KINDS.filter(k => kinds[k] || k === kind).map(k => <option key={k} value={k}>{t(k)}</option>)}
          </select>
        </div>
      )}
      {now && (
        <div className="person" aria-live="polite">
          <p className="person-who">{now.name ? <><strong>{now.name}</strong>, {now.person.who}</> : <strong>{now.person.who}</strong>}</p>
          <dl>
            {now.person.looks && <><dt>{t('Looks')}</dt><dd>{now.person.looks}</dd></>}
            {now.person.manner && <><dt>{t('Manner')}</dt><dd>{now.person.manner}</dd></>}
            {now.person.wants && <><dt>{t('Wants')}</dt><dd>{now.person.wants}</dd></>}
          </dl>
        </div>
      )}
      {!now && <p className="atlas-hint">{t(noPeople(view.world))}</p>}
      {now && !now.used && !now.name && <p className="atlas-hint">{asked ? t('No name is ready for this person: give them one yourself.') : t(noStock(view.world))}</p>}
      {(now || asked) && (
        <div className="names-more">
          {now && <button type="button" className={now.used ? 'secondary' : ''} aria-disabled={now.used} onClick={use}>{now.used ? t('In the notes ✓') : t('Use')}</button>}
          {now && <button type="button" className="secondary" disabled={now.used || !otherNames.length} onClick={() => change({ ...now, name: some(otherNames, 1)[0] })}>{t('Another name')}</button>}
          {asked
            ? <button type="button" className="secondary" onClick={() => setAsked(null)}>{t('Back to the stock')}</button>
            : <button type="button" className="secondary" disabled={!left.some(p => !shown || personKey(p) !== personKey(shown.person))} onClick={() => setChoice({ group, kind, shown: another(view, names, group, kind, shown?.person) })}>{t('Another person')}</button>}
        </div>
      )}
      <form className="names-ask" onSubmit={ask}>
        <input value={request} maxLength={500} onChange={e => setRequest(e.target.value)} placeholder={t('A smuggler who has lost her ship…')} aria-label={t('Who you need')} />
        <button type="submit" className="secondary" disabled={asking || !request.trim()}>{asking ? t('Asking…') : t('Ask the AI')}</button>
      </form>
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
    </div>
  );
}
