'use client';

import React, { useState, useEffect, useRef } from 'react';
import WikiMarkdown from './components/WikiMarkdown';
import VaultSetup from './components/VaultSetup';
import CampaignMenu from './components/CampaignMenu';
import EntityFacts from './components/EntityFacts';
import EntityRelations from './components/EntityRelations';
import NotesPanel from './components/NotesPanel';
import { useSessionNotes } from './components/useSessionNotes';
import type { EntityLinks } from './utils/links';
import type { CampaignsInfo } from './utils/campaigns';
import { getStatusColor, getTypeColor, TYPE_LABELS } from './utils/types';

interface EntityFrontmatter {
  type?: string;
  tags?: string[];
  status?: string;
  canon_status?: string;
  first_seen?: string;
  last_updated?: string;
  pg_known?: boolean;
  faction?: string;
  location?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

interface EntitySummary {
  title: string;
  relativePath: string;
  frontmatter: EntityFrontmatter;
}

interface Entity extends EntitySummary {
  body: string;
  links?: EntityLinks;
}

type PanelId = 'wiki' | 'sheet' | 'notes';

// Answer of /api/vault: whether the configured campaign can be opened
type VaultInfo =
  | { ok: true; vaultFormat: number; warning?: string }
  | { ok: false; problem: string; message: string };

const getCanonColor = (canon?: string) => (canon === 'established' ? '#60a5fa' : 'var(--accent-gold)');

// Distinct, lowercased values of a frontmatter field across the wiki.
const distinctValues = (entities: EntitySummary[], field: 'type' | 'status' | 'canon_status') =>
  [...new Set(entities.map(e => e.frontmatter[field]?.toLowerCase()).filter((v): v is string => !!v))].sort();

const fileBaseName = (relativePath: string) => relativePath.split('/').pop()?.replace(/\.md$/, '') ?? '';

export default function Dashboard() {
  // Every page visible in the current mode (for wikilinks, autocomplete, filter options)
  const [allEntities, setAllEntities] = useState<EntitySummary[]>([]);
  // The ranked, filtered results shown in the browser
  const [results, setResults] = useState<EntitySummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [selectedCanon, setSelectedCanon] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedEntity, setSelectedEntity] = useState<Entity | null>(null);
  // Pages left by following wikilinks, for the Back button
  const [history, setHistory] = useState<string[]>([]);
  const [dmMode, setDmMode] = useState(true);
  // Which panel is shown when the screen is too narrow for all three
  const [activePanel, setActivePanel] = useState<PanelId>('wiki');
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignsInfo | null>(null);
  // "Manage campaigns…" or "+ New campaign" shows the campaign list over the dashboard
  const [managing, setManaging] = useState<false | 'list' | 'new'>(false);

  // Guards against out-of-order responses while the user is typing
  const searchRequestId = useRef(0);

  const mode = dmMode ? 'dm' : 'player';

  const fetchAllEntities = async (forMode: 'dm' | 'player' = mode) => {
    try {
      const res = await fetch(`/api/search?mode=${forMode}`);
      const data = await res.json();
      if (data.entities) {
        setAllEntities(data.entities);
        const visible = new Set(data.entities.map((e: EntitySummary) => e.relativePath));
        // Leaving DM view must not keep a now-hidden page on screen, or one step "Back"
        setSelectedEntity(prev => (prev && !visible.has(prev.relativePath) ? null : prev));
        setHistory(prev => prev.filter(p => visible.has(p)));
      }
    } catch (e: unknown) {
      console.error('Failed to fetch entities', e);
    }
  };

  const fetchResults = async () => {
    const requestId = ++searchRequestId.current;
    const params = new URLSearchParams({ q: searchQuery, mode });
    if (selectedType !== 'all') params.set('type', selectedType);
    if (selectedCanon !== 'all') params.set('canon', selectedCanon);
    if (selectedStatus !== 'all') params.set('status', selectedStatus);
    try {
      const res = await fetch(`/api/search?${params}`);
      const data = await res.json();
      if (data.entities && requestId === searchRequestId.current) {
        setResults(data.entities);
      }
    } catch (e: unknown) {
      console.error('Failed to search entities', e);
    }
  };

  // Check the campaign, then load the page list on mount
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
      if (!vaultInfo.ok) return;

      await fetchAllEntities();
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switching secrets mode changes which pages exist for links and autocomplete,
  // and what the open page may show: re-read it in the new mode
  const handleSetDmMode = async (nextDmMode: boolean) => {
    if (nextDmMode === dmMode) return;
    const nextMode = nextDmMode ? 'dm' : 'player';
    setDmMode(nextDmMode);
    fetchAllEntities(nextMode);
    if (selectedEntity && !(await loadEntity(selectedEntity.relativePath, nextMode, false))) {
      setSelectedEntity(null);
    }
  };

  // Re-run the search shortly after the query or a filter changes, once a campaign is open
  useEffect(() => {
    if (!vault?.ok) return;
    const timer = setTimeout(fetchResults, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault, searchQuery, selectedType, selectedCanon, selectedStatus, dmMode]);

  // A saved recap can come with new pages
  const notes = useSessionNotes(vault?.ok === true, () => {
    fetchAllEntities();
    fetchResults();
  });

  const hasActiveFilters = searchQuery !== '' || selectedType !== 'all' || selectedCanon !== 'all' || selectedStatus !== 'all';

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedType('all');
    setSelectedCanon('all');
    setSelectedStatus('all');
  };

  const loadEntity = async (relativePath: string, forMode: 'dm' | 'player' = mode, showSheet = true) => {
    try {
      const params = new URLSearchParams({ path: relativePath, mode: forMode });
      const res = await fetch(`/api/entity?${params}`);
      const data = await res.json();
      if (!data.error) {
        setSelectedEntity(data);
        if (showSheet) setActivePanel('sheet');
        return true;
      }
    } catch (e: unknown) {
      console.error('Failed to load entity details', e);
    }
    return false;
  };

  // Picking from the list starts a fresh trail
  const handleSelectEntity = async (relativePath: string) => {
    if (await loadEntity(relativePath)) setHistory([]);
  };

  const handleOpenLink = async (relativePath: string) => {
    const from = selectedEntity?.relativePath;
    if (from === relativePath) return;
    if ((await loadEntity(relativePath)) && from) setHistory(prev => [...prev, from]);
  };

  const handleBack = async () => {
    const previous = history[history.length - 1];
    if (previous && (await loadEntity(previous))) setHistory(prev => prev.slice(0, -1));
  };

  // Match a [[target]] to a visible page by file name ("elder-maren") or title ("Elder Maren")
  const resolveWikiLink = (target: string) => {
    const clean = target.split('#')[0].trim().toLowerCase();
    const slug = clean.replace(/\s+/g, '-');
    return allEntities.find(e => fileBaseName(e.relativePath) === slug || e.title.toLowerCase() === clean)?.relativePath;
  };

  const typeOptions = distinctValues(allEntities, 'type');
  const canonOptions = distinctValues(allEntities, 'canon_status');
  const statusOptions = distinctValues(allEntities, 'status');
  const panelClass = (id: PanelId) => `panel glass${activePanel === id ? ' panel-active' : ''}`;
  // A [[slug]] with no shown name displays the page's title
  const titleFor = (relativePath: string) => allEntities.find(e => e.relativePath === relativePath)?.title;
  const linkProps = { resolveLink: resolveWikiLink, onOpenLink: handleOpenLink, titleFor };

  // Nothing to show until the campaign has been checked, or if it can't be opened
  if (!vault) return null;
  if (!vault.ok) return <VaultSetup problem={vault.problem} message={vault.message} campaigns={campaigns} />;
  if (managing) {
    return <VaultSetup campaigns={campaigns} focusNewCampaign={managing === 'new'} onBack={() => setManaging(false)} />;
  }

  return (
    <div className="dashboard-grid">
      {/* Shown only on narrow screens, where one panel fits at a time */}
      <nav className="mobile-tabs glass" aria-label="Panels">
        {([['wiki', '📖 Wiki'], ['sheet', '🛡️ Sheet'], ['notes', '✍️ Notes']] as const).map(([id, label]) => (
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
      <section className={panelClass('wiki')} aria-label="Campaign wiki">
        <div className="panel-header">
          <CampaignMenu info={campaigns} onManage={(view) => setManaging(view)} />
        </div>
        {vault.warning && <div className="vault-warning" role="note">{vault.warning}</div>}
        <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <input
              type="search"
              placeholder="Search lore, characters, cities..."
              aria-label="Search the wiki"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              aria-label="Filter by type"
              style={{ fontSize: '12px', padding: '6px' }}
            >
              <option value="all">All Types</option>
              {typeOptions.map(type => (
                <option key={type} value={type}>{TYPE_LABELS[type] ?? type}</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                value={selectedCanon}
                onChange={(e) => setSelectedCanon(e.target.value)}
                aria-label="Filter by canon status"
                style={{ fontSize: '12px', padding: '6px' }}
                title="prepared = designed, still malleable · established = confirmed in play"
              >
                <option value="all">Any Canon</option>
                {canonOptions.map(canon => (
                  <option key={canon} value={canon}>{canon}</option>
                ))}
              </select>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                aria-label="Filter by status"
                style={{ fontSize: '12px', padding: '6px' }}
              >
                <option value="all">Any Status</option>
                {statusOptions.map(status => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </div>
            <div className="result-meta">
              <span aria-live="polite">{results.length} {results.length === 1 ? 'page' : 'pages'}</span>
              {hasActiveFilters && (
                <button type="button" className="link-button" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {results.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', marginTop: '20px' }}>
                {hasActiveFilters ? 'No pages match these filters.' : 'The wiki is empty so far.'}
              </div>
            ) : (
              results.map((entity) => {
                const { type, status, canon_status: canon } = entity.frontmatter;
                return (
                  <button
                    key={entity.relativePath}
                    type="button"
                    onClick={() => handleSelectEntity(entity.relativePath)}
                    className={`result-item${selectedEntity?.relativePath === entity.relativePath ? ' selected' : ''}`}
                    style={{ borderLeft: `4px solid ${getTypeColor(type)}` }}
                  >
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontWeight: 600, fontSize: '14px' }}>{entity.title}</span>
                      <span className="badge" style={{ background: getTypeColor(type), color: '#fff' }}>
                        {type || 'unknown'}
                      </span>
                    </span>
                    {(status || canon) && (
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', gap: '6px' }}>
                        {status && <span style={{ color: getStatusColor(status) }}>{status}</span>}
                        {status && canon && <span aria-hidden="true">·</span>}
                        {canon && <span style={{ color: getCanonColor(canon) }}>{canon}</span>}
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
      <section className={panelClass('sheet')} aria-label="Entity sheet">
        <div className="panel-header" style={{ gap: '12px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '18px', color: '#c084fc' }}>🛡️ Entity Sheet</h2>
          <div role="group" aria-label="Secrets mode" style={{ display: 'flex', gap: '4px' }}>
            <button
              type="button"
              aria-pressed={dmMode}
              className={dmMode ? undefined : 'secondary'}
              onClick={() => handleSetDmMode(true)}
              style={{ fontSize: '12px', padding: '5px 10px' }}
              title="Show everything, DM secrets included"
            >
              👁️ DM View
            </button>
            <button
              type="button"
              aria-pressed={!dmMode}
              className={dmMode ? 'secondary' : undefined}
              onClick={() => handleSetDmMode(false)}
              style={{ fontSize: '12px', padding: '5px 10px', ...(dmMode ? {} : { background: 'var(--accent-teal)' }) }}
              title="Hide secrets: safe to share the screen with players"
            >
              🕶️ Player Safe
            </button>
          </div>
        </div>
        {!dmMode && <div className="mode-banner">Player Safe · DM secrets are hidden</div>}
        <div className="panel-content" style={{ padding: '24px' }}>
          {selectedEntity ? (
            <article key={selectedEntity.relativePath} className="animate-fade-in">
              {history.length > 0 && (
                <button type="button" className="secondary" onClick={handleBack} style={{ fontSize: '12px', padding: '4px 10px', marginBottom: '16px' }}>
                  ← Back
                </button>
              )}

              {/* Header Info */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                {selectedEntity.frontmatter.type && (
                  <span className="badge" style={{ background: getTypeColor(selectedEntity.frontmatter.type), color: '#fff' }}>
                    {selectedEntity.frontmatter.type}
                  </span>
                )}
                {selectedEntity.frontmatter.status && (
                  <span className="badge badge-outline" style={{ color: getStatusColor(selectedEntity.frontmatter.status) }}>
                    {selectedEntity.frontmatter.status}
                  </span>
                )}
                {selectedEntity.frontmatter.canon_status && (
                  <span
                    className="badge badge-outline"
                    style={{ color: getCanonColor(selectedEntity.frontmatter.canon_status) }}
                    title={selectedEntity.frontmatter.canon_status === 'established' ? 'Confirmed in play: fixed' : 'Designed but not played yet: still malleable'}
                  >
                    {selectedEntity.frontmatter.canon_status}
                  </span>
                )}
                {dmMode && selectedEntity.frontmatter.pg_known === false && (
                  <span className="badge badge-outline" style={{ color: '#f472b6' }} title="pg_known: false">
                    Unknown to PCs
                  </span>
                )}
              </div>

              {/* Entity Title */}
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '32px', fontWeight: 800, lineHeight: 1.15, marginBottom: '10px', color: 'var(--text-primary)' }}>
                {selectedEntity.title}
              </h1>

              <EntityFacts frontmatter={selectedEntity.frontmatter} links={selectedEntity.links} onOpenLink={handleOpenLink} />

              {Array.isArray(selectedEntity.frontmatter.tags) && selectedEntity.frontmatter.tags.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
                  {selectedEntity.frontmatter.tags.map(tag => (
                    <span key={tag} className="tag-chip">#{tag}</span>
                  ))}
                </div>
              )}

              {/* Entity Body content */}
              <WikiMarkdown body={selectedEntity.body} title={selectedEntity.title} dmMode={dmMode} {...linkProps} />
              <EntityRelations type={selectedEntity.frontmatter.type} links={selectedEntity.links} onOpenLink={handleOpenLink} />
            </article>
          ) : (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', textAlign: 'center', gap: '8px' }}>
              <span style={{ fontSize: '48px' }} aria-hidden="true">⚔️</span>
              <h3>No Entity Selected</h3>
              <p style={{ fontSize: '13px' }}>Pick a page from the wiki list<br />or search for a name to begin.</p>
            </div>
          )}
        </div>
      </section>

      {/* COLUMN 3: LIVE NOTE TAKER */}
      <section className={panelClass('notes')} aria-label="Session note taker">
        <NotesPanel notes={notes} entities={allEntities} />
      </section>
    </div>
  );
}
