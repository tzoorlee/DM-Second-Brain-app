'use client';

import Link from 'next/link';
import { useState } from 'react';
import { StudioOverview, studioApi } from './api';
import { useT } from '../../i18n/lang';

const MARK = { todo: '○', 'in-progress': '●', approved: '✓' } as const;

// The last step (id 9): what's ready, a last coherence check, and the command for the design ingest
export default function SummaryStep({ overview, onChanged }: { overview: StudioOverview; onChanged: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [copied, setCopied] = useState(false);

  const check = async () => {
    setBusy(true);
    setResult('');
    try {
      const res = await studioApi.approve(9, !overview.aiAvailable);
      setResult(res.issues?.length ? t.n(res.issues.length, '{n} inconsistency found: see the chat.', '{n} inconsistencies found: see the chat.') : 'No contradictions found.');
    } catch (err) {
      setResult((err as Error).message);
    }
    setBusy(false);
    onChanged();
  };

  const copy = async () => {
    await navigator.clipboard.writeText(overview.ingestCommand);
    setCopied(true);
  };

  return (
    <section className="studio-draft studio-summary" aria-label={t('Summary')}>
      <header className="studio-draft-header">
        <h2>{t('Summary')}</h2>
      </header>
      <ul className="studio-summary-list">
        {overview.steps.filter(s => s.kind !== 'summary').map(s => (
          <li key={s.n} className={s.status}>
            {MARK[s.status]} {s.n === 0 ? t(s.title) : `${s.position}. ${t(s.title)}`}
          </li>
        ))}
      </ul>
      {overview.aiAvailable && (
        <div className="studio-approve">
          {result && <p className="studio-result ok" role="status">{t(result)}</p>}
          <button type="button" onClick={check} disabled={busy}>{busy ? t('Checking…') : t('Run the final check')}</button>
        </div>
      )}
      <h3>{t('Next: the design ingest')}</h3>
      <p>
        {overview.world
          ? t.x('Your files are in {folder}. The agent turns them into the wiki of this world. Do it in the app, where you review every page before it is written:', { folder: <code>raw/</code> })
          : t.x('Your files are in {folder}. The agent turns them into wiki pages, marked {prepared} until you play them. Do it in the app, where you review every page before it is written:', { folder: <code>raw/</code>, prepared: <em>{t('prepared')}</em> })}
      </p>
      <p><Link href="/ingest?source=design-initial" className="studio-ingest-link">{t('Ingest in the app →')}</Link></p>
      <p>{t('Or run this in a terminal, then answer its questions:')}</p>
      <pre className="studio-command">{overview.ingestCommand}</pre>
      <button type="button" className="secondary" onClick={copy}>{copied ? t('Copied') : t('Copy')}</button>
      {overview.inheritedFrom && overview.inheritedIngestCommand && (
        <>
          <h3>{t('Then, if you want: the inherited history')}</h3>
          <p>
            {t.x('The wiki of {name} is in {code}. The agent can bring it into this wiki as history the new players don\'t know yet:', { name: <strong>{overview.inheritedFrom.title}</strong>, code: <code>{`raw/setting/from-${overview.inheritedFrom.id}/`}</code> })}
          </p>
          <pre className="studio-command">{overview.inheritedIngestCommand}</pre>
          <button type="button" className="secondary" onClick={() => navigator.clipboard.writeText(overview.inheritedIngestCommand!)}>{t('Copy')}</button>
        </>
      )}
    </section>
  );
}
