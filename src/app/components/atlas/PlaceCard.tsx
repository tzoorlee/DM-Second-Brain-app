'use client';

import { useState } from 'react';
import { cardSections } from '../../utils/place-card';
import { getStatusColor, getTypeColor } from '../../utils/types';
import EntitySheet from '../EntitySheet';
import type { Wiki } from '../useWiki';
import WikiMarkdown from '../WikiMarkdown';

interface PlaceCardProps {
  wiki: Wiki;
  // Opens the map of the place on the card; absent when it has none, or it is the open one
  onOpenMap?: () => void;
  // Absent for pages that aren't places, and for players
  onDraw?: () => void;
}

// What to tell about a place, read from its wiki page each time
export default function PlaceCard({ wiki, onOpenMap, onDraw }: PlaceCardProps) {
  const { entity, mode, history, back, linkProps } = wiki;
  // The page shown whole
  const [full, setFull] = useState<string | null>(null);
  if (!entity) return <p className="plan-note">Choose a place on the map.</p>;

  const dmMode = mode === 'dm';
  const sections = cardSections(entity.body).filter(s => dmMode || !s.secret);
  const openMap = onOpenMap && <button type="button" onClick={onOpenMap}>Open its map</button>;
  const draw = onDraw && <button type="button" className="secondary" onClick={onDraw}>Draw its map</button>;
  if (!sections.length || full === entity.relativePath) {
    return (
      <>
        <div className="atlas-actions">
          {sections.length > 0 && <button type="button" className="secondary" onClick={() => setFull(null)}>Short card</button>}
          {openMap}
          {draw}
        </div>
        <EntitySheet wiki={wiki} />
      </>
    );
  }

  const { type, status } = entity.frontmatter;
  const text = (body: string) => <WikiMarkdown body={body} title="" dmMode={dmMode} {...linkProps} />;
  return (
    <article key={entity.relativePath} className="atlas-card animate-fade-in">
      {history.length > 0 && <button type="button" className="secondary atlas-back" onClick={back}>← Back</button>}
      <div className="atlas-badges">
        {type && <span className="badge" style={{ background: getTypeColor(type), color: '#fff' }}>{type}</span>}
        {status && <span className="badge badge-outline" style={{ color: getStatusColor(status) }}>{status}</span>}
        {dmMode && entity.frontmatter.pg_known === false && <span className="badge badge-outline" style={{ color: '#f472b6' }}>Unknown to PCs</span>}
      </div>
      <h2>{entity.title}</h2>
      {sections.filter(s => !s.secret).map(s => (
        <section key={s.heading}>
          <h3>{s.heading}</h3>
          {text(s.text)}
        </section>
      ))}
      {entity.lastEvent && (
        <section>
          <h3>Last time</h3>
          {text(entity.lastEvent)}
        </section>
      )}
      {sections.filter(s => s.secret).map(s => (
        <section key={s.heading} className="atlas-secrets">
          <h3>{s.heading}</h3>
          {text(s.text)}
        </section>
      ))}
      <div className="atlas-actions">
        {openMap}
        {draw}
        <button type="button" className="secondary" onClick={() => setFull(entity.relativePath)}>Full page</button>
      </div>
    </article>
  );
}
