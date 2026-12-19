'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AtlasView, MapView } from '../../utils/atlas';
import { drawCity } from '../../utils/city/draw';
import { Choice, choiceOf, generate, Generated } from '../../utils/generate/choice';
import { drawInterior } from '../../utils/interior/draw';
import { drawRegion } from '../../utils/region/draw';
import { newSeed } from '../../utils/watabou';
import { atlasApi, imageUrl } from '../atlas/api';
import { choiceOfWhat } from '../atlas/generate-choice';
import GeneratePanel from '../atlas/GeneratePanel';
import { saveCity, saveDungeon, saveInterior, saveRegion } from '../atlas/region-picture';
import { drawDungeon } from '../../utils/dungeon/draw';
import { canChange, mapKind, mapState, stepMaps } from './studio-map';
import { useT } from '../../i18n/lang';

interface StudioMapProps {
  // The step or item the maps belong to
  step: number;
  aiAvailable: boolean;
  // Changes when the page reads the steps again, after an approval among others: the maps
  // are read again
  stamp: number;
  // The map on screen: undefined until the step's maps are read, null for + Map
  selected: string | null | undefined;
  onSelect: (id: string | null) => void;
  onMaps: (maps: MapView[]) => void;
}

// What is on screen in place of the saved picture, until Keep or Discard
interface Proposal {
  // The map it is for: another map chosen meanwhile doesn't show it
  id: string;
  made: Generated;
  notes: string[];
}

const svgOf = (m: Generated) => (m.map === 'region' ? drawRegion(m.geography) : m.map === 'city' ? drawCity(m.plan) : m.map === 'dungeon' ? drawDungeon(m.plan) : drawInterior(m.plan));
const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

async function readPlan(map: MapView): Promise<Generated | null> {
  const kind = mapKind(map);
  if (kind === 'region') return { map: 'region', geography: await atlasApi.readRegion(map.id) };
  if (kind === 'city') return { map: 'city', plan: await atlasApi.readCity(map.id) };
  if (kind === 'building') return { map: 'building', plan: await atlasApi.readInterior(map.id) };
  if (kind === 'dungeon') return { map: 'dungeon', plan: (await atlasApi.readDungeon(map.id)).plan };
  return null;
}

async function save(map: { id: string | null; name: string; studio?: number; world?: boolean }, made: Generated): Promise<string> {
  const target = { ...map, place: null };
  if (made.map === 'region') return saveRegion(target, made.geography);
  if (made.map === 'city') return saveCity(target, made.plan);
  if (made.map === 'dungeon') return saveDungeon(target, made.plan);
  return saveInterior(target, made.plan);
}

const STATE_LINE = {
  open: '',
  correcting: 'Correcting version 1: no session was played since this step was approved.',
  'locked-correctable': 'Locked with the step. No session was played since: you can still correct it.',
  locked: "A session was played since: changes go into the map's history.",
  history: "A session was played since: changes go into the map's history.",
} as const;

// The Map tab of a Studio step: maps drawn next to the draft, kept in the Atlas
export default function StudioMap({ step, aiAvailable, stamp, selected, onSelect, onMaps }: StudioMapProps) {
  const t = useT();
  const [view, setView] = useState<AtlasView | null>(null);
  const [proposed, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  // + Map
  const [name, setName] = useState('');
  const [choice, setChoice] = useState<Choice>(choiceOfWhat(step === 3 ? 'region' : 'city'));
  const [world, setWorld] = useState(false);

  const reload = useCallback(async () => {
    try {
      const next = await atlasApi.read('dm');
      setView(next);
      onMaps(stepMaps(next, step));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [step, onMaps]);

  // A map changed in the Atlas, in another tab, is read again on coming back
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  // Read on opening, and again when approving the step locks its maps
  useEffect(() => {
    const again = async () => {
      await reload();
    };
    again();
  }, [stamp, reload]);

  const maps = useMemo(() => (view ? stepMaps(view, step) : []), [view, step]);
  const map = maps.find(m => m.id === selected) ?? null;

  // A map deleted in the Atlas, or none chosen yet: the first one, or + Map
  useEffect(() => {
    if (view && selected !== null && !map) onSelect(maps[0]?.id ?? null);
  }, [view, selected, map, maps, onSelect]);

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    run('Generating…', async () => {
      const id = await save({ id: null, name: name.trim(), studio: step, world: choice.what === 'region' && world }, generate(choice, newSeed(), view?.language));
      setName('');
      setWorld(false);
      await reload();
      onSelect(id);
    });
  };

  const another = (m: MapView) =>
    run('Generating…', async () => {
      const now = await readPlan(m);
      if (now) setProposal({ id: m.id, made: generate(choiceOf(now), newSeed(), view?.language), notes: [] });
    });

  const match = (m: MapView) =>
    run('Asking the AI…', async () => {
      const now = await readPlan(m);
      if (!now) return;
      if (now.map === 'region') {
        const idea = await atlasApi.matchRegionDraft(step, m.name, now.geography);
        setProposal({ id: m.id, made: { map: 'region', geography: idea.geography }, notes: [...idea.dropped, ...idea.skipped.map(s => `${s.page}: ${s.why}`)] });
      } else if (now.map === 'city') {
        const idea = await atlasApi.matchCityDraft(step, m.name, now.plan);
        setProposal({ id: m.id, made: { map: 'city', plan: idea.plan }, notes: idea.dropped });
      } else if (now.map === 'building') {
        const idea = await atlasApi.matchInteriorDraft(step, m.name, now.plan);
        if (!idea.plan) throw new Error(idea.notBuilding ?? idea.castle ?? 'The AI could not draw this building.');
        setProposal({ id: m.id, made: { map: 'building', plan: idea.plan }, notes: idea.dropped });
      } else {
        const idea = await atlasApi.matchDungeonDraft(step, m.name, now.plan);
        if (!idea.plan) throw new Error(idea.notDungeon ?? 'The AI could not draw this dungeon.');
        setProposal({ id: m.id, made: { map: 'dungeon', plan: idea.plan }, notes: idea.dropped });
      }
    });

  const keep = (m: MapView, p: Proposal) =>
    run('Saving…', async () => {
      await save({ id: m.id, name: m.name }, p.made);
      setProposal(null);
      await reload();
    });

  const act = (label: string, action: Parameters<typeof atlasApi.change>[0]) =>
    run(label, async () => {
      setView(await atlasApi.change(action));
      await reload();
    });

  if (!view || selected === undefined) return <div className="studio-map">{error && <p className="studio-error" role="alert">{t(error)}</p>}</div>;

  if (!map) {
    return (
      <form className="studio-map studio-map-new" onSubmit={create}>
        <h2>{t('A new map for this step')}</h2>
        <p className="atlas-hint">{t('The app draws it from a few choices, with no AI. It is kept in the Atlas, hidden from players, with no page until the ingest writes one.')}</p>
        <div className="atlas-form">
          <label>
            {t('Name')}
            <input value={name} maxLength={100} onChange={e => setName(e.target.value)} placeholder={t('Ashford')} autoFocus />
          </label>
        </div>
        <GeneratePanel value={choice} onChange={setChoice} />
        {choice.what === 'region' && (
          <label className="studio-map-check">
            <input type="checkbox" checked={world} onChange={e => setWorld(e.target.checked)} />{' '}{t('This is the whole world')}
          </label>
        )}
        {error && <p className="studio-error" role="alert">{t(error)}</p>}
        <div className="studio-map-buttons">
          <button type="submit" disabled={!name.trim() || busy !== ''}>{t(busy) || t('Generate')}</button>
          {maps.length > 0 && <button type="button" className="secondary" onClick={() => onSelect(maps[0].id)}>{t('Cancel')}</button>}
        </div>
      </form>
    );
  }

  const state = mapState(map);
  const free = canChange(state);
  // A proposal for another map, or for one locked meanwhile, is not shown
  const proposal = proposed?.id === map.id && free ? proposed : null;
  const drawn = mapKind(map) !== null;
  return (
    <div className="studio-map">
      <div className="studio-map-picture">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={proposal ? svgUrl(svgOf(proposal.made)) : imageUrl(map, 'dm')} alt={t('Map of {name}', { name: map.name })} />
      </div>
      {proposal ? (
        <div className="studio-map-proposal">
          {proposal.notes.length > 0 && (
            <ul className="atlas-hint">
              {proposal.notes.map(n => <li key={n}>{t(n)}</li>)}
            </ul>
          )}
          <div className="studio-map-buttons">
            <button type="button" disabled={busy !== ''} onClick={() => keep(map, proposal)}>{t(busy) || t('Keep')}</button>
            <button type="button" className="secondary" disabled={busy !== ''} onClick={() => setProposal(null)}>{t('Discard')}</button>
          </div>
        </div>
      ) : (
        <div className="studio-map-buttons">
          {free && drawn && <button type="button" className="secondary" disabled={busy !== ''} onClick={() => another(map)}>{t('Another')}</button>}
          {free && drawn && (
            <button type="button" className="secondary" disabled={busy !== '' || !aiAvailable} title={aiAvailable ? t('Fit this map to what the draft says about it') : t('AI not available')} onClick={() => match(map)}>
              {t('Make it match the draft')}
            </button>
          )}
          {state === 'locked-correctable' && <button type="button" className="secondary" disabled={busy !== ''} onClick={() => act('Unlocking…', { action: 'unlock', id: map.id })}>{t('Change map')}</button>}
          {state === 'correcting' && <button type="button" disabled={busy !== ''} onClick={() => act('Saving…', { action: 'finish-correction', id: map.id })}>{t('Finish correction')}</button>}
          {state === 'correcting' && <button type="button" className="secondary" disabled={busy !== ''} onClick={() => act('Cancelling…', { action: 'cancel', id: map.id })}>{t('Cancel changes')}</button>}
          <a className="studio-map-atlas" href={`/atlas?${new URLSearchParams({ map: map.id, step: String(step) })}`} target="_blank" rel="noreferrer">{t('Edit in the Atlas ↗')}</a>
          {busy && <span className="atlas-hint">{t(busy)}</span>}
        </div>
      )}
      {STATE_LINE[state] && <p className="atlas-hint">{t(STATE_LINE[state])}</p>}
      {map.tie && (
        <p className="studio-map-tie">
          {t.x('This map is called {name}: tie it to the page {title}?', { name: map.name, title: map.tie.title })}{' '}
          <button type="button" disabled={busy !== ''} onClick={() => act('Tying…', { action: 'update', id: map.id, place: map.tie!.page })}>{t('Tie')}</button>{' '}
          <button type="button" className="secondary" disabled={busy !== ''} onClick={() => act('Saving…', { action: 'not-this-one', id: map.id, page: map.tie!.page })}>{t('Not this one')}</button>
        </p>
      )}
      {error && <p className="studio-error" role="alert">{t(error)}</p>}
    </div>
  );
}
