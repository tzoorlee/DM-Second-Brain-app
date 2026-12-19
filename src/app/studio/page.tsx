'use client';

import Link from 'next/link';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import Where from '../components/Where';
import DraftPanel from '../components/studio/DraftPanel';
import SrdStep from '../components/studio/SrdStep';
import StudioMap from '../components/studio/StudioMap';
import StepList from '../components/studio/StepList';
import StudioChat from '../components/studio/StudioChat';
import SummaryStep from '../components/studio/SummaryStep';
import type { MapView } from '../utils/atlas';
import { hasMaps } from '../utils/map-steps';
import { briefFor } from '../utils/studio-prompts';
import { StepWithDraft, StudioOverview, studioApi } from '../components/studio/api';
import { useT } from '../i18n/lang';
import { sourceTitle } from '../i18n/source-title';

type Tab = 'steps' | 'chat' | 'draft';

const FILE_LABELS: Record<string, string> = {
  calendar: 'raw/worldbuilding/calendar.md',
  fronts: 'output/fronts.md',
  inherited: 'raw/worldbuilding/inherited-world.md',
  worldbible: 'raw/world-bible.md',
  worldbuilding: 'raw/worldbuilding/',
};

const ITEM_TITLES = { prepare: 'Prepare', interlude: 'Interlude', session: 'Plan' } as const;

export default function StudioPage() {
  const t = useT();
  const [overview, setOverview] = useState<StudioOverview | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [step, setStep] = useState<StepWithDraft | null>(null);
  const [tab, setTab] = useState<Tab>('chat');
  const [error, setError] = useState('');
  // Counts the reads of the steps: an approval, a write or a chat turn reads the maps again
  const [refreshes, setRefreshes] = useState(0);
  // The chat column shows the chat or, in steps with maps, the map of the step
  const [column, setColumn] = useState<'chat' | 'map'>('chat');
  // The map on screen: undefined until the step's maps are read, null for + Map
  const [mapId, setMapId] = useState<string | null | undefined>(undefined);
  const [maps, setMaps] = useState<MapView[]>([]);
  const onMaps = useCallback((list: MapView[]) => {
    setMaps(list);
    setMapId(id => (id === undefined ? list[0]?.id ?? null : id));
  }, []);
  // The step on screen now: a chat that ends after the DM switched steps refreshes this one
  const currentRef = useRef<number | null>(null);

  const refresh = useCallback(async (n?: number) => {
    try {
      const next = await studioApi.overview();
      setOverview(next);
      setRefreshes(r => r + 1);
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
    setColumn('chat');
    setMapId(undefined);
    setMaps([]);
    window.history.replaceState(null, '', `/studio?step=${n}`);
  };

  if (error) {
    return (
      <main className="setup-screen">
        <div className="setup-card glass">
          <h1>{t('World Studio')}</h1>
          <div className="setup-problem" role="alert">{t(error)}</div>
          <Link href="/">{t('Back to the dashboard')}</Link>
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
  const closed = info.kind === 'worldbuilding' && overview.worldbuildingClosed;
  const readOnly = closed || item?.status === 'ingested' || item?.status === 'played';
  const withMaps = !readOnly && hasMaps(current, item?.kind);

  let right: ReactNode = null;
  if (info.kind === 'srd') right = <SrdStep current={overview.rulesEdition} onChanged={() => refresh()} />;
  else if (info.kind === 'summary') right = <SummaryStep overview={overview} onChanged={() => refresh()} />;
  else if (step) {
    right = (
      <DraftPanel
        key={step.n}
        step={step}
        title={item ? `${t(ITEM_TITLES[item.kind])}: ${item.kind === 'session' ? sourceTitle(t, item.title) : item.title}` : current === 0 ? t(info.title) : `${info.position}. ${t(info.title)}`}
        fileLabel={fileLabel}
        readOnly={readOnly}
        aiAvailable={overview.aiAvailable}
        isWorld={overview.world}
        inWorld={overview.inWorld}
        dateNames={overview.dateNames}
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
        <Link href="/" className="studio-back">{t('← Dashboard')}</Link>
        <h1>{t('World Studio')}</h1>
        <Where />
        <span className="studio-model">
          {overview.aiAvailable ? t('AI: {model}', { model: item ? overview.prepModel : overview.model }) : t('AI not available')}
        </span>
      </header>
      <nav className="studio-tabs glass" aria-label={t('Panels')}>
        {(['steps', 'chat', 'draft'] as const).map(id => (
          <button key={id} type="button" className={tab === id ? undefined : 'secondary'} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {id === 'steps' ? t('Steps') : id === 'chat' ? t('Chat') : t('Draft')}
          </button>
        ))}
      </nav>
      <div className="studio-col studio-col-steps glass">
        <StepList
          steps={overview.steps}
          items={overview.items}
          current={current}
          isWorld={overview.world}
          canAddWhen={overview.canAddWhen}
          canPrepare={overview.canPrepare}
          dateNames={overview.dateNames}
          latestSession={overview.latestSession}
          onSelect={select}
        />
      </div>
      <div className="studio-col studio-col-chat glass">
        {withMaps && (
          <div className="studio-map-switch">
            <button type="button" className={column === 'chat' ? undefined : 'secondary'} aria-pressed={column === 'chat'} onClick={() => setColumn('chat')}>{t('Chat')}</button>
            <label className={column === 'map' ? 'studio-map-pick on' : 'studio-map-pick'}>
              <select
                aria-label={t('Map')}
                value={column === 'map' ? mapId ?? 'new' : ''}
                onFocus={() => setColumn('map')}
                onChange={e => {
                  setColumn('map');
                  setMapId(e.target.value === 'new' ? null : e.target.value);
                }}
                onClick={() => setColumn('map')}
              >
                {column !== 'map' && <option value="">{t('Map')}{maps.length ? ` (${maps.length})` : ''}</option>}
                {maps.map(m => <option key={m.id} value={m.id}>{t.x('Map: {name}', { name: m.name })}</option>)}
                <option value="new">{t('+ Map')}</option>
              </select>
            </label>
          </div>
        )}
        {withMaps && column === 'map' ? (
          <StudioMap step={current} aiAvailable={overview.aiAvailable} stamp={refreshes} selected={mapId} onSelect={setMapId} onMaps={onMaps} />
        ) : readOnly ? (
          <p className="studio-nochat">{closed ? t('This world is already in its wiki. To add to it or correct it, use + Prepare.') : item?.status === 'played' ? t('This session has been played, so its plan is read-only.') : t('The agent already ingested this file, so it is read-only here. To add more, start a new preparation or interlude.')}</p>
        ) : step && info.kind !== 'srd' ? (
          <StudioChat step={step} aiAvailable={overview.aiAvailable} published={overview.published} questions={briefFor(info.n, item?.kind ?? null, overview.world, overview.inWorld)?.questions ?? []} onChanged={() => refresh()} onOpenStep={select} />
        ) : (
          <p className="studio-nochat">{info.kind === 'srd' ? t('This step needs no chat: choose on the right.') : ''}</p>
        )}
      </div>
      <div className="studio-col studio-col-draft glass">{right}</div>
    </div>
  );
}
