'use client';

import { SourceInfo } from './api';
import { useT } from '../../i18n/lang';
import { sourceTitle } from '../../i18n/source-title';

const MARKS: Record<SourceInfo['status'], string> = { 'not-ingested': '○', 'in-progress': '◐', ingested: '✓', 'invalid-name': '!' };
const LABELS: Record<SourceInfo['status'], string> = {
  'not-ingested': 'Not ingested',
  'in-progress': 'In progress',
  ingested: 'Ingested',
  'invalid-name': 'To fix',
};

interface SourceListProps {
  sources: SourceInfo[];
  current: string | null;
  onSelect: (id: string) => void;
}

function Group({ title, sources, current, onSelect, empty }: SourceListProps & { title: string; empty: string }) {
  const t = useT();
  return (
    <>
      <h2>{title}</h2>
      {sources.length === 0 ? (
        <p className="studio-step-usage">{empty}</p>
      ) : (
        <ol>
          {sources.map(s => (
            <li key={s.id}>
              <button
                type="button"
                className={`studio-step ${s.status === 'ingested' ? 'approved' : s.status}${s.id === current ? ' current' : ''}`}
                aria-current={s.id === current ? 'step' : undefined}
                onClick={() => onSelect(s.id)}
                disabled={s.status === 'invalid-name'}
              >
                <span className="studio-step-mark" aria-hidden="true">{MARKS[s.status]}</span>
                <span className="studio-step-title">
                  {sourceTitle(t, s.title)}
                  <span className="studio-step-usage">{s.status === 'invalid-name' ? t(s.note ?? '') : t(LABELS[s.status])}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

// Sessions, interludes and design material, each its own queue
export default function SourceList({ sources, current, onSelect }: SourceListProps) {
  const t = useT();
  const facts = sources.filter(s => s.kind === 'facts');
  return (
    <nav className="studio-steps" aria-label={t('What to ingest')}>
      {facts.length > 0 && <Group title={t('Facts of the world')} sources={facts} current={current} onSelect={onSelect} empty="" />}
      <Group
        title={t('Sessions')}
        sources={sources.filter(s => s.kind === 'session')}
        current={current}
        onSelect={onSelect}
        empty={t('No recaps in raw/sessions/ yet. Save one from the dashboard.')}
      />
      <Group
        title={t('Interludes')}
        sources={sources.filter(s => s.kind === 'interlude')}
        current={current}
        onSelect={onSelect}
        empty={t('No interludes yet. Write them in the World Studio.')}
      />
      <Group
        title={t('Design')}
        sources={sources.filter(s => s.kind.startsWith('design'))}
        current={current}
        onSelect={onSelect}
        empty={t('No design files in raw/worldbuilding/ yet. Write them in the World Studio.')}
      />
    </nav>
  );
}
