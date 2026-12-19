import Link from 'next/link';
import { getStatusColor, getTypeColor } from '../utils/types';
import EntityFacts from './EntityFacts';
import EntityRelations from './EntityRelations';
import type { Wiki } from './useWiki';
import WikiMarkdown from './WikiMarkdown';
import { useT } from '../i18n/lang';

export const getCanonColor = (canon?: string) => (canon === 'established' ? '#60a5fa' : 'var(--accent-gold)');

// DM View / Player Safe
export function ModeSwitch({ wiki: { mode, setMode } }: { wiki: Wiki }) {
  const t = useT();
  const dmMode = mode === 'dm';
  return (
    <div role="group" aria-label={t('Secrets mode')} style={{ display: 'flex', gap: '4px' }}>
      <button
        type="button"
        aria-pressed={dmMode}
        className={dmMode ? undefined : 'secondary'}
        onClick={() => setMode('dm')}
        style={{ fontSize: '12px', padding: '5px 10px' }}
        title={t('Show everything, DM secrets included')}
      >
        {t('👁️ DM View')}
      </button>
      <button
        type="button"
        aria-pressed={!dmMode}
        className={dmMode ? 'secondary' : undefined}
        onClick={() => setMode('player')}
        style={{ fontSize: '12px', padding: '5px 10px', ...(dmMode ? {} : { background: 'var(--accent-teal)' }) }}
        title={t('Hide secrets: safe to share the screen with players')}
      >
        {t('🕶️ Player Safe')}
      </button>
    </div>
  );
}

// The open wiki page, on the dashboard, at the table, in the Atlas and in the Studio's
// brief. With `from`, a page that is on a map links to it, and the Atlas leads back there.
export default function EntitySheet({ wiki: { mode, entity, history, back, linkProps }, from }: { wiki: Wiki; from?: 'dashboard' | 'table' }) {
  const t = useT();
  if (!entity) return null;
  const dmMode = mode === 'dm';
  return (
    <article key={entity.relativePath} className="animate-fade-in">
      {history.length > 0 && (
        <button type="button" className="secondary" onClick={back} style={{ fontSize: '12px', padding: '4px 10px', marginBottom: '16px' }}>
          {t('← Back')}
        </button>
      )}

      {/* Header Info */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        {entity.frontmatter.type && (
          <span className="badge" style={{ background: getTypeColor(entity.frontmatter.type), color: '#fff' }}>
            {t(entity.frontmatter.type)}
          </span>
        )}
        {entity.frontmatter.status && (
          <span className="badge badge-outline" style={{ color: getStatusColor(entity.frontmatter.status) }}>
            {t(entity.frontmatter.status)}
          </span>
        )}
        {entity.frontmatter.canon_status && (
          <span
            className="badge badge-outline"
            style={{ color: getCanonColor(entity.frontmatter.canon_status) }}
            title={entity.frontmatter.canon_status === 'established' ? t('Confirmed in play: fixed') : t('Designed but not played yet: still malleable')}
          >
            {t(entity.frontmatter.canon_status)}
          </span>
        )}
        {dmMode && entity.frontmatter.pg_known === false && (
          <span className="badge badge-outline" style={{ color: '#f472b6' }} title="pg_known: false">
            {t('Unknown to PCs')}
          </span>
        )}
        {from && entity.map && (
          <Link href={`/atlas?${new URLSearchParams({ map: entity.map, page: entity.relativePath, from })}`} className="campaign-studio-link">
            {t('On the map')}
          </Link>
        )}
      </div>

      {/* Entity Title */}
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '32px', fontWeight: 800, lineHeight: 1.15, marginBottom: '10px', color: 'var(--text-primary)' }}>
        {entity.title}
      </h1>

      <EntityFacts frontmatter={entity.frontmatter} links={entity.links} onOpenLink={linkProps.onOpenLink} />

      {Array.isArray(entity.frontmatter.tags) && entity.frontmatter.tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
          {entity.frontmatter.tags.map(tag => (
            <span key={tag} className="tag-chip">#{tag}</span>
          ))}
        </div>
      )}

      {/* Entity Body content */}
      <WikiMarkdown body={entity.body} title={entity.title} dmMode={dmMode} {...linkProps} />
      <EntityRelations type={entity.frontmatter.type} links={entity.links} onOpenLink={linkProps.onOpenLink} />
    </article>
  );
}
