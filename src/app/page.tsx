'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import VaultSetup from './components/VaultSetup';
import CampaignMenu from './components/CampaignMenu';
import EntitySheet, { getCanonColor, ModeSwitch } from './components/EntitySheet';
import { latestRequest } from './components/latest-request';
import { readMode, SecretsMode, WORLD_PLAYER_SAFE } from './components/secrets-mode';
import { fetchInMode, useWiki } from './components/useWiki';
import type { EntitySummary } from './utils/search';
import WorldNotice from './components/WorldNotice';
import NotesPanel from './components/NotesPanel';
import { useSessionNotes } from './components/useSessionNotes';
import type { CampaignsInfo } from './utils/campaigns';
import { getStatusColor, getTypeColor, TYPE_LABELS } from './utils/types';
import { useT } from './i18n/lang';

type PanelId = 'wiki' | 'sheet' | 'notes';

// Answer of /api/vault: whether the configured campaign can be opened
type VaultInfo =
  | { ok: true; vaultFormat: number; world?: boolean; warning?: string }
  | { ok: false; problem: string; message: string };

// Distinct, lowercased values of a frontmatter field across the wiki.
const distinctValues = (entities: EntitySummary[], field: 'type' | 'status' | 'canon_status') =>
  [...new Set(entities.map(e => e.frontmatter[field]?.toLowerCase()).filter((v): v is string => !!v))].sort();

export default function Dashboard() {
  const t = useT();
  // The ranked, filtered results shown in the browser
  const [found, setFound] = useState<{ mode: SecretsMode; entities: EntitySummary[] }>({ mode: 'player', entities: [] });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [selectedCanon, setSelectedCanon] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  // Which panel is shown when the screen is too narrow for all three
  const [activePanel, setActivePanel] = useState<PanelId>('wiki');
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignsInfo | null>(null);
  // "Manage campaigns…" or "+ New campaign" shows the campaign list over the dashboard
  const [managing, setManaging] = useState<false | 'list' | 'new' | 'world'>(false);

  const ready = vault?.ok === true;
  const worldOpen = vault?.ok === true && vault.world === true;
  const wiki = useWiki(ready, { onOpen: () => setActivePanel('sheet') });
  const { mode, entities: allEntities, entity: selectedEntity } = wiki;
  const dmMode = mode === 'dm';
  // Guards against out-of-order responses while the user is typing
  const searchRequests = useRef(latestRequest());

  const fetchResults = async () => {
    const data = await fetchInMode<{ entities: EntitySummary[] }>(searchRequests.current, m => {
      const params = new URLSearchParams({ q: searchQuery, mode: m });
      if (selectedType !== 'all') params.set('type', selectedType);
      if (selectedCanon !== 'all') params.set('canon', selectedCanon);
      if (selectedStatus !== 'all') params.set('status', selectedStatus);
      return `/api/search?${params}`;
    });
    if (data) setFound({ mode: readMode(), entities: data.entities });
  };

  // Check the campaign on mount: the rest loads once it is open
  useEffect(() => {
    const init = async () => {
      let vaultInfo: VaultInfo;
      try {
        const [vaultRes, campaignsRes] = await Promise.all([fetch('/api/vault'), fetch('/api/campaigns')]);
        vaultInfo = await vaultRes.json();
        setCampaigns(campaignsRes.ok ? await campaignsRes.json() : null);
      } catch {
        vaultInfo = { ok: false, problem: 'unreachable', message: 'The app server is not responding.' };
      }
      setVault(vaultInfo);
    };
    init();
  }, []);

  // Re-run the search shortly after the query or a filter changes, once a campaign is open
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(fetchResults, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, searchQuery, selectedType, selectedCanon, selectedStatus, mode]);

  // A saved recap can come with new pages
  const notes = useSessionNotes(ready && !worldOpen, () => {
    wiki.reload();
    fetchResults();
  });

  const hasActiveFilters = searchQuery !== '' || selectedType !== 'all' || selectedCanon !== 'all' || selectedStatus !== 'all';

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedType('all');
    setSelectedCanon('all');
    setSelectedStatus('all');
  };

  // Results read in DM view are gone the moment Player Safe is on
  const results = found.mode === 'dm' && !dmMode ? [] : found.entities;
  const typeOptions = distinctValues(allEntities, 'type');
  const canonOptions = distinctValues(allEntities, 'canon_status');
  const statusOptions = distinctValues(allEntities, 'status');
  const panelClass = (id: PanelId) => `panel glass${activePanel === id ? ' panel-active' : ''}`;
  // Nothing to show until the campaign has been checked, or if it can't be opened
  if (!vault) return null;
  if (!vault.ok) return <VaultSetup problem={vault.problem} message={vault.message} campaigns={campaigns} />;
  if (managing) {
    return <VaultSetup campaigns={campaigns} focus={managing === 'list' ? undefined : managing} onBack={() => setManaging(false)} />;
  }

  return (
    <div className="dashboard-grid">
      {/* Shown only on narrow screens, where one panel fits at a time */}
      <nav className="mobile-tabs glass" aria-label={t('Panels')}>
        {([['wiki', t('📖 Wiki')], ['sheet', t('🛡️ Sheet')], ['notes', worldOpen ? t('🌍 World') : t('✍️ Notes')]] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={activePanel === id ? undefined : 'secondary'}
            aria-pressed={activePanel === id}
            onClick={() => setActivePanel(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* COLUMN 1: WIKI BROWSER */}
      <section className={panelClass('wiki')} aria-label={t('Campaign wiki')}>
        <div className="panel-header">
          <CampaignMenu info={campaigns} onManage={(view) => setManaging(view)} />
        </div>
        {vault.warning && <div className="vault-warning" role="note">{t(vault.warning)}</div>}
        {dmMode && campaigns?.active?.world && !worldOpen && <WorldNotice onFollowed={() => { wiki.reload(); fetchResults(); }} />}
        <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <input
              type="search"
              placeholder={t('Search lore, characters, cities...')}
              aria-label={t('Search the wiki')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              aria-label={t('Filter by type')}
              style={{ fontSize: '12px', padding: '6px' }}
            >
              <option value="all">{t('All Types')}</option>
              {typeOptions.map(type => (
                <option key={type} value={type}>{t(TYPE_LABELS[type] ?? type)}</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                value={selectedCanon}
                onChange={(e) => setSelectedCanon(e.target.value)}
                aria-label={t('Filter by canon status')}
                style={{ fontSize: '12px', padding: '6px' }}
                title={t('prepared = designed, still malleable · established = confirmed in play')}
              >
                <option value="all">{t('Any Canon')}</option>
                {canonOptions.map(canon => (
                  <option key={canon} value={canon}>{t(canon)}</option>
                ))}
              </select>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                aria-label={t('Filter by status')}
                style={{ fontSize: '12px', padding: '6px' }}
              >
                <option value="all">{t('Any Status')}</option>
                {statusOptions.map(status => (
                  <option key={status} value={status}>{t(status)}</option>
                ))}
              </select>
            </div>
            <div className="result-meta">
              <span aria-live="polite">{t.n(results.length, '{n} page', '{n} pages')}</span>
              {hasActiveFilters && (
                <button type="button" className="link-button" onClick={clearFilters}>
                  {t('Clear filters')}
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {results.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', marginTop: '20px' }}>
                {worldOpen && !dmMode ? t(WORLD_PLAYER_SAFE) : hasActiveFilters ? t('No pages match these filters.') : t('The wiki is empty so far.')}
              </div>
            ) : (
              results.map((entity) => {
                const { type, status, canon_status: canon } = entity.frontmatter;
                return (
                  <button
                    key={entity.relativePath}
                    type="button"
                    onClick={() => wiki.open(entity.relativePath)}
                    className={`result-item${selectedEntity?.relativePath === entity.relativePath ? ' selected' : ''}`}
                    style={{ borderLeft: `4px solid ${getTypeColor(type)}` }}
                  >
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontWeight: 600, fontSize: '14px' }}>{entity.title}</span>
                      <span className="badge" style={{ background: getTypeColor(type), color: '#fff' }}>
                        {t(type || 'unknown')}
                      </span>
                    </span>
                    {(status || canon) && (
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', gap: '6px' }}>
                        {status && <span style={{ color: getStatusColor(status) }}>{t(status)}</span>}
                        {status && canon && <span aria-hidden="true">·</span>}
                        {canon && <span style={{ color: getCanonColor(canon) }}>{t(canon)}</span>}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* COLUMN 2: ENTITY VIEWER */}
      <section className={panelClass('sheet')} aria-label={t('Entity sheet')}>
        <div className="panel-header" style={{ gap: '12px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '18px', color: '#c084fc' }}>{t('🛡️ Entity Sheet')}</h2>
          <Link href="/atlas" className="campaign-studio-link" style={{ marginLeft: 'auto' }}>{t('Atlas')}</Link>
          <ModeSwitch wiki={wiki} />
        </div>
        {!dmMode && <div className="mode-banner">{worldOpen ? t(WORLD_PLAYER_SAFE) : t('Player Safe · DM secrets are hidden')}</div>}
        <div className="panel-content" style={{ padding: '24px' }}>
          {selectedEntity ? (
            <EntitySheet wiki={wiki} from="dashboard" />
          ) : (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', textAlign: 'center', gap: '8px' }}>
              <span style={{ fontSize: '48px' }} aria-hidden="true">⚔️</span>
              <h3>{t('No Entity Selected')}</h3>
              <p style={{ fontSize: '13px' }}>{t('Pick a page from the wiki list')}<br />{t('or search for a name to begin.')}</p>
            </div>
          )}
        </div>
      </section>

      {/* COLUMN 3: LIVE NOTE TAKER */}
      {worldOpen ? (
        <section className={panelClass('notes')} aria-label={t('The world')}>
          <div className="panel-header"><h2 style={{ fontSize: '18px' }}>{t('🌍 The world')}</h2></div>
          <div className="panel-content world-panel">
            <p>{t('A world has no sessions and no players: it is yours alone. Its campaigns are where people play.')}</p>
            <Link href="/studio" className="studio-ingest-link">{t('Shape it in the World Studio →')}</Link>
            <Link href="/atlas" className="studio-ingest-link">{t('Draw its maps in the Atlas →')}</Link>
            <Link href="/ingest" className="studio-ingest-link">{t('Turn the design into wiki pages →')}</Link>
          </div>
        </section>
      ) : (
        <section className={panelClass('notes')} aria-label={t('Session note taker')}>
          <NotesPanel notes={notes} entities={allEntities}>
            <Link href="/table" className="campaign-studio-link">{t('At the table')}</Link>
          </NotesPanel>
        </section>
      )}
    </div>
  );
}
