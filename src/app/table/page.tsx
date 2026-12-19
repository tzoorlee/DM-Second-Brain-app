'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import EntitySheet, { ModeSwitch } from '../components/EntitySheet';
import { latestRequest } from '../components/latest-request';
import NotesPanel from '../components/NotesPanel';
import NamesBox from '../components/table/NamesBox';
import PlanView from '../components/table/PlanView';
import { takesText } from '../components/table/takes-text';
import { fetchInMode, useWiki } from '../components/useWiki';
import { useSessionNotes } from '../components/useSessionNotes';
import Where from '../components/Where';
import VaultSetup from '../components/VaultSetup';
import type { CampaignsInfo } from '../utils/campaigns';
import { ClueMark, parsePlan, setClueMark } from '../utils/plan-format';
import type { EntitySummary } from '../utils/search';
import MonsterSheet from '../components/table/MonsterSheet';
import { nowKept, type OpenMonster } from '../components/table/MonstersPanel';
import { addMonsterNote, addName, addPerson, addRevealed, removeRevealed } from '../utils/session-notes';
import { getTypeColor } from '../utils/types';
import { useT } from '../i18n/lang';

type VaultInfo = { ok: true; world?: boolean } | { ok: false; problem: string; message: string };

interface PlanAnswer {
  session: number;
  plan: string | null;
}

// The DM's screen during play: the session plan, the notes, and a search always at hand
export default function TablePage() {
  const t = useT();
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignsInfo | null>(null);
  const [answer, setAnswer] = useState<PlanAnswer | null>(null);
  const [planError, setPlanError] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [tab, setTab] = useState<'plan' | 'notes'>('plan');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EntitySummary[]>([]);
  // The query the results answer
  const [answered, setAnswered] = useState('');
  const [active, setActive] = useState(0);
  // A stat block over the plan, above a page of the wiki if one is open
  const [monster, setMonster] = useState<OpenMonster | null>(null);
  const [monstersKept, setMonstersKept] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchRequests = useRef(latestRequest());
  const planRequests = useRef(latestRequest());

  const worldOpen = vault?.ok === true && vault.world === true;
  const ready = vault?.ok === true && !worldOpen;
  const wiki = useWiki(ready, { onOpen: () => setTab('plan') });
  const notes = useSessionNotes(ready);
  const { mode } = wiki;
  const dmMode = mode === 'dm';

  useEffect(() => {
    const init = async () => {
      try {
        const [vaultRes, campaignsRes] = await Promise.all([fetch('/api/vault'), fetch('/api/campaigns')]);
        const info: VaultInfo = await vaultRes.json();
        setCampaigns(campaignsRes.ok ? await campaignsRes.json() : null);
        setVault(info);
      } catch {
        setVault({ ok: false, problem: 'unreachable', message: 'The app server is not responding.' });
      }
    };
    init();
  }, []);

  // The plan is read in DM view only, and leaves the page's memory in Player Safe
  useEffect(() => {
    if (!ready) return;
    const load = async () => {
      setPlanError('');
      if (mode !== 'dm') {
        planRequests.current.next();
        setAnswer(null);
        return;
      }
      const data = await fetchInMode<PlanAnswer>(planRequests.current, m => `/api/plan?mode=${m}`);
      if (data) setAnswer(data);
    };
    load();
  }, [ready, mode]);

  const search = useCallback(async (q: string) => {
    const data = await fetchInMode<{ entities: EntitySummary[] }>(searchRequests.current, m => `/api/search?${new URLSearchParams({ q, mode: m })}`);
    return data && data.entities.slice(0, 8);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        searchRequests.current.next();
        setResults([]);
        return;
      }
      const found = await search(query);
      if (found) {
        setResults(found);
        setAnswered(query);
        setActive(0);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [ready, query, mode, search]);

  const clearSearch = () => {
    searchRequests.current.next();
    setQuery('');
    setResults([]);
  };

  const openMonster = (next: OpenMonster) => {
    setMonster(next);
    setTab('plan');
  };
  // Back where it was opened from, on a narrow screen
  const closeMonster = () => {
    setMonster(null);
    setTab('notes');
  };

  const { close, entity } = wiki;
  // "/" goes to the search; Esc closes the results first, then the sheet
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !takesText(document.activeElement as HTMLInputElement | null)) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'Escape' && !e.defaultPrevented) {
        if (query) clearSearch();
        else if (monster) closeMonster();
        else if (entity) close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (!vault) return null;
  if (!vault.ok) return <VaultSetup problem={vault.problem} message={vault.message} campaigns={campaigns} />;
  if (worldOpen) {
    return (
      <main className="setup-screen">
        <div className="setup-card glass">
          <h1>{t('At the table')}</h1>
          <p>{t('A world has no sessions. Open one of its campaigns to play.')}</p>
          <Link href="/">{t('Back to the dashboard')}</Link>
        </div>
      </main>
    );
  }

  const pick = (page: EntitySummary) => {
    clearSearch();
    searchRef.current?.blur();
    setMonster(null);
    wiki.open(page.relativePath);
  };

  const onSearchKey = async (e: React.KeyboardEvent) => {
    // Enter typed before the results caught up: search now, then open the first
    if (e.key === 'Enter' && query.trim() && answered !== query) {
      e.preventDefault();
      const found = await search(query);
      if (found?.length) pick(found[0]);
      return;
    }
    if (!results.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(i => (i + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(results[active]);
    }
  };

  const changeMode = (next: 'dm' | 'player') => {
    setAnswer(null);
    setMonster(null);
    clearSearch();
    wiki.setMode(next);
  };

  const session = answer?.session ?? notes.sessionNum;
  const plan = dmMode && answer?.plan ? parsePlan(answer.plan) : null;
  // The recap was saved, here or in another tab
  const locked = !!answer && notes.sessionNum !== null && notes.sessionNum !== answer.session;

  const tick = async (text: string, revealed: boolean) => {
    if (!answer?.plan) return;
    const mark = (to: ClueMark) =>
      setAnswer(a => (a?.plan ? { ...a, plan: setClueMark(a.plan, text, to) ?? a.plan } : a));
    setPlanError('');
    setPending(text);
    mark(revealed ? 'revealed' : 'open');
    try {
      const res = await fetch('/api/plan/clue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: answer.session, text, mark: revealed ? 'revealed' : 'open' }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status}).`);
      notes.setNotes(n => (revealed ? addRevealed(n, text, notes.language) : removeRevealed(n, text)));
    } catch (err) {
      mark(revealed ? 'open' : 'revealed');
      setPlanError(`${t('The clue was not saved.')} ${t((err as Error).message)}`);
    }
    setPending(null);
  };

  return (
    <div className={`table-screen tab-${tab}`}>
      <header className="table-header glass">
        <Link href="/" className="studio-back">{t('← Dashboard')}</Link>
        <h1>{session !== null && t('Session {session}', { session })}</h1>
        <Where />
        <div className="table-search">
          <input
            ref={searchRef}
            type="search"
            placeholder={t('Search the wiki…  ( / )')}
            aria-label={t('Search the wiki')}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="table-results"
            aria-activedescendant={results.length ? `table-result-${active}` : undefined}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
          />
          {results.length > 0 && (
            <div id="table-results" role="listbox" className="suggestions table-results">
              {results.map((page, i) => (
                <div
                  key={page.relativePath}
                  id={`table-result-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`suggestion${i === active ? ' active' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(page)}
                >
                  <span>{page.title}</span>
                  <span style={{ color: getTypeColor(page.frontmatter.type) }}>{t(page.frontmatter.type ?? '')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <Link href="/atlas?from=table" className="campaign-studio-link">{t('Atlas')}</Link>
        <ModeSwitch wiki={{ ...wiki, setMode: changeMode }} />
      </header>

      <nav className="mobile-tabs glass" aria-label={t('Panels')}>
        {(['plan', 'notes'] as const).map(id => (
          <button key={id} type="button" className={tab === id ? undefined : 'secondary'} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {id === 'plan' ? t('Plan') : t('Notes')}
          </button>
        ))}
      </nav>

      <main className="panel glass table-plan" aria-label={t('Session plan')}>
        {!dmMode && <div className="mode-banner">{t('Player Safe · DM secrets are hidden')}</div>}
        <div className="panel-content" inert={entity !== null || monster !== null}>
          {planError && <p className="studio-error" role="alert">{planError}</p>}
          {locked && plan && <p className="plan-note">{t.x('Session {session} is saved: its plan is now read-only.', { session: answer?.session })}</p>}
          {plan ? (
            <PlanView plan={plan} pending={pending} locked={locked} onTick={tick} linkProps={wiki.linkProps} />
          ) : !dmMode ? (
            <p className="plan-note">{t('Player Safe is on: the plan is hidden.')}</p>
          ) : answer && (
            <p className="plan-note">{t.x('No plan for session {session} yet. {link}', { session: answer.session, link: <Link href="/studio?session=next">{t('Prepare it in the Studio →')}</Link> })}</p>
          )}
        </div>
        {entity && (
          <section className="table-sheet" aria-label={t('Entity sheet')} inert={monster !== null}>
            <button type="button" className="secondary table-sheet-close" onClick={close}>{t.x('Close {name}', { name: <kbd>Esc</kbd> })}</button>
            <EntitySheet wiki={wiki} from="table" />
          </section>
        )}
        {dmMode && monster && (
          <MonsterSheet
            key={`${monster.vault} ${monster.name} ${monster.own?.name ?? ''}`}
            open={monster}
            onClose={closeMonster}
            onUse={(srdName, own) => notes.setNotes(n => addMonsterNote(n, srdName, own, notes.language))}
            onKept={kept => {
              setMonster(m => nowKept(m, kept));
              setMonstersKept(n => n + 1);
            }}
          />
        )}
      </main>

      <aside className="panel glass table-notes" aria-label={t('Session note taker')}>
        {dmMode && <NamesBox onUse={name => notes.setNotes(n => addName(n, name))} onUsePerson={(person, name) => notes.setNotes(n => addPerson(n, person, name, notes.language))} onOpenMonster={openMonster} monstersStamp={monstersKept} />}
        <NotesPanel notes={notes} entities={wiki.entities} />
      </aside>
    </div>
  );
}
