'use client';

import Link from 'next/link';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import DraftPanel from '../components/studio/DraftPanel';
import SrdStep from '../components/studio/SrdStep';
import StepList from '../components/studio/StepList';
import StudioChat from '../components/studio/StudioChat';
import SummaryStep from '../components/studio/SummaryStep';
import { ITEM_BRIEFS, STEP_BRIEFS } from '../utils/studio-prompts';
import { StepWithDraft, StudioOverview, studioApi } from '../components/studio/api';

type Tab = 'steps' | 'chat' | 'draft';

const FILE_LABELS: Record<string, string> = {
  fronts: 'output/fronts.md',
  inherited: 'raw/worldbuilding/inherited-world.md',
  worldbible: 'raw/world-bible.md',
  worldbuilding: 'raw/worldbuilding/',
};

const ITEM_TITLES = { prepare: 'Prepare', interlude: 'Interlude', session: 'Plan' } as const;

export default function StudioPage() {
  const [overview, setOverview] = useState<StudioOverview | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [step, setStep] = useState<StepWithDraft | null>(null);
  const [tab, setTab] = useState<Tab>('chat');
  const [error, setError] = useState('');
  // The step on screen now: a chat that ends after the DM switched steps refreshes this one
  const currentRef = useRef<number | null>(null);

  const refresh = useCallback(async (n?: number) => {
    try {
      const next = await studioApi.overview();
      setOverview(next);
      const target = n ?? currentRef.current ?? next.steps.find(s => s.status !== 'approved')?.n ?? 1;
      currentRef.current = target;
      setCurrent(target);
      setStep(await studioApi.step(target));
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  // Open the step in the URL (?step=4), or the first one not approved yet
  useEffect(() => {
    const load = async () => {
      const params = new URLSearchParams(window.location.search);
      let target = Number(params.get('step')) || undefined;
      // ?session=next, from the table screen: the next session's plan
      if (params.get('session') === 'next') {
        try {
          target = (await studioApi.openSessionPlan()).n;
          window.history.replaceState(null, '', `/studio?step=${target}`);
        } catch (err) {
          setError((err as Error).message);
          return;
        }
      }
      await refresh(target);
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = (n: number) => {
    currentRef.current = n;
    setStep(null);
    refresh(n);
    setTab('chat');
    window.history.replaceState(null, '', `/studio?step=${n}`);
  };

  if (error) {
    return (
      <main className="setup-screen">
        <div className="setup-card glass">
          <h1>World Studio</h1>
          <div className="setup-problem" role="alert">{error}</div>
          <Link href="/">Back to the dashboard</Link>
        </div>
      </main>
    );
  }
  if (!overview || current === null) return null;

  const item = overview.items.find(i => i.n === current);
  const info = item
    ? { n: item.n, position: 0, title: item.title, kind: item.kind }
    : overview.steps.find(s => s.n === current) ?? overview.steps[0];
  const fileLabel = item
    ? item.file
    : info.kind === 'file'
      ? (current === 5 ? 'raw/house-rules.md' : 'raw/worldbuilding/starting-point.md')
      : FILE_LABELS[info.kind] ?? '';
  const readOnly = item?.status === 'ingested' || item?.status === 'played';

  let right: ReactNode = null;
  if (info.kind === 'srd') right = <SrdStep current={overview.rulesEdition} onChanged={() => refresh()} />;
  else if (info.kind === 'summary') right = <SummaryStep overview={overview} onChanged={() => refresh()} />;
  else if (step) {
    right = (
      <DraftPanel
        key={step.n}
        step={step}
        title={item ? `${ITEM_TITLES[item.kind]}: ${item.title}` : current === 0 ? info.title : `${info.position}. ${info.title}`}
        fileLabel={fileLabel}
        readOnly={readOnly}
        aiAvailable={overview.aiAvailable}
        onOpenItem={select}
        ingestCommand={item && item.status !== 'draft' ? item.ingestCommand ?? undefined : undefined}
        plan={item?.kind === 'session' && item.status !== 'ingested' ? item.status : undefined}
        onChanged={() => refresh()}
      />
    );
  }

  return (
    <div className={`studio tab-${tab}`}>
      <header className="studio-header glass">
        <Link href="/" className="studio-back">← Dashboard</Link>
        <h1>World Studio</h1>
        <span className="studio-model">
          {overview.aiAvailable ? `AI: ${item ? overview.prepModel : overview.model}` : 'AI not available'}
        </span>
      </header>
      <nav className="studio-tabs glass" aria-label="Panels">
        {(['steps', 'chat', 'draft'] as const).map(t => (
          <button key={t} type="button" className={tab === t ? undefined : 'secondary'} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === 'steps' ? 'Steps' : t === 'chat' ? 'Chat' : 'Draft'}
          </button>
        ))}
      </nav>
      <div className="studio-col studio-col-steps glass">
        <StepList
          steps={overview.steps}
          items={overview.items}
          current={current}
          hasSessions={overview.hasSessions}
          latestSession={overview.latestSession}
          onSelect={select}
        />
      </div>
      <div className="studio-col studio-col-chat glass">
        {readOnly ? (
          <p className="studio-nochat">{item?.status === 'played' ? 'This session has been played, so its plan is read-only.' : 'The agent already ingested this file, so it is read-only here. To add more, start a new preparation or interlude.'}</p>
        ) : step && info.kind !== 'srd' ? (
          <StudioChat step={step} aiAvailable={overview.aiAvailable} published={overview.published} questions={(item ? ITEM_BRIEFS[item.kind] : STEP_BRIEFS[info.n])?.questions ?? []} onChanged={() => refresh()} onOpenStep={select} />
        ) : (
          <p className="studio-nochat">{info.kind === 'srd' ? 'This step needs no chat: choose on the right.' : ''}</p>
        )}
      </div>
      <div className="studio-col studio-col-draft glass">{right}</div>
    </div>
  );
}
