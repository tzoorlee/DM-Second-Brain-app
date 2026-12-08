'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import type { AtlasAction } from '../api/atlas/route';
import { atlasApi } from '../components/atlas/api';
import DrawPanel from '../components/atlas/DrawPanel';
import { mapOf, startDrawing } from '../components/atlas/drawing';
import EditPanel from '../components/atlas/EditPanel';
import MapForm from '../components/atlas/MapForm';
import MapView, { PARTY, Point } from '../components/atlas/MapView';
import PlaceCard from '../components/atlas/PlaceCard';
import { placesIn, slugOf } from '../components/atlas/geometry';
import { ModeSwitch } from '../components/EntitySheet';
import { latestRequest } from '../components/latest-request';
import { readMode, SecretsMode } from '../components/secrets-mode';
import { useWiki } from '../components/useWiki';
import VaultSetup from '../components/VaultSetup';
import type { AtlasView, ImageVersion, PinView } from '../utils/atlas';
import type { CampaignsInfo } from '../utils/campaigns';
import type { Drawing } from '../utils/watabou';

type VaultInfo = { ok: true } | { ok: false; problem: string; message: string };

export default function AtlasPage() {
  return (
    <Suspense>
      <Atlas />
    </Suspense>
  );
}

// The campaign's maps: click a place, read beside the map what to tell about it
function Atlas() {
  const params = useSearchParams();
  // How the page was opened. Kept here because the address is cleaned below.
  const [asked] = useState({ map: params.get('map'), page: params.get('page'), table: params.get('from') === 'table' });
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignsInfo | null>(null);
  const [answer, setAnswer] = useState<{ mode: SecretsMode; atlas: AtlasView } | null>(null);
  const [mapId, setMapId] = useState(asked.map);
  const [panel, setPanel] = useState<'card' | 'edit' | 'new' | 'draw'>('card');
  // Choices not yet saved with a picture, by page
  const [drafts, setDrafts] = useState<Record<string, Drawing>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [placing, setPlacing] = useState<string | null>(null);
  const [point, setPoint] = useState<Point | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requests = useRef(latestRequest());
  const edits = useRef<{ last: Promise<unknown>; waiting: number }>({ last: Promise.resolve(), waiting: 0 });

  const ready = vault?.ok === true;
  const wiki = useWiki(ready);
  const { mode, entity } = wiki;
  const dmMode = mode === 'dm';

  useEffect(() => {
    const init = async () => {
      // The address can name a page players don't know: don't leave it on a shared screen
      window.history.replaceState(null, '', asked.table ? '/atlas?from=table' : '/atlas');
      try {
        const [vaultRes, campaignsRes] = await Promise.all([fetch('/api/vault'), fetch('/api/campaigns')]);
        const info: VaultInfo = await vaultRes.json();
        setCampaigns(campaignsRes.ok ? await campaignsRes.json() : null);
        setVault(info);
        if (info.ok && asked.page) wiki.open(asked.page);
      } catch {
        setVault({ ok: false, problem: 'unreachable', message: 'The app server is not responding.' });
      }
    };
    init();
    // Once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A late answer is dropped if the mode changed meanwhile: DM maps must not show in Player Safe
  const read = async () => {
    const isLatest = requests.current.next();
    const asking = readMode();
    const current = () => isLatest() && asking === readMode();
    try {
      const atlas = await atlasApi.read(asking);
      if (current()) setAnswer({ mode: asking, atlas });
    } catch (err) {
      if (current()) setError((err as Error).message);
    }
  };

  // The DM's changes run one at a time, so the last answer is the whole truth. True when
  // the change was saved and DM view is still on.
  const edit = (request: () => Promise<AtlasView | null>): Promise<boolean> => {
    const queue = edits.current;
    // The error of one change stays while the others after it are saved
    if (!queue.waiting) setError('');
    queue.waiting++;
    setBusy(true);
    const run = async () => {
      const isLatest = requests.current.next();
      try {
        const atlas = await request();
        if (readMode() !== 'dm') return false;
        if (atlas && isLatest()) setAnswer({ mode: 'dm', atlas });
        // Something was read meanwhile, perhaps before this change
        else await read();
        return true;
      } catch (err) {
        if (readMode() === 'dm') {
          setError((err as Error).message);
          if (!isLatest()) await read();
        }
        return false;
      } finally {
        queue.waiting--;
        if (!queue.waiting) setBusy(false);
      }
    };
    const result = queue.last.then(run);
    queue.last = result;
    return result;
  };

  useEffect(() => {
    if (!ready) return;
    const init = async () => {
      await read();
    };
    init();
  }, [ready, mode]);

  if (!vault) return null;
  if (!vault.ok) return <VaultSetup problem={vault.problem} message={vault.message} campaigns={campaigns} />;

  // What was read in DM view is gone the moment Player Safe is on
  const atlas = answer && (dmMode || answer.mode === 'player') ? answer.atlas : null;
  const map = atlas?.maps.find(m => m.id === mapId) ?? atlas?.maps[0] ?? null;
  const editing = dmMode && panel === 'edit' && map !== null;
  const adding = dmMode && panel === 'new';
  const isPlace = dmMode && entity !== null && placesIn([entity]).length > 0;
  const placeMap = entity && atlas ? mapOf(entity, atlas.maps) : null;
  const draft = entity && drafts[entity.relativePath];

  const resetEditing = () => {
    setPlacing(null);
    setPoint(null);
    setSelected(null);
  };

  const show = (next: typeof panel) => {
    setPanel(next);
    resetEditing();
  };

  const openMap = (id: string) => {
    setMapId(id);
    resetEditing();
  };

  const changeMode = (next: SecretsMode) => {
    if (next === mode) return;
    setAnswer(null);
    setError('');
    show('card');
    wiki.setMode(next);
  };

  const change = (action: AtlasAction) => edit(() => atlasApi.change(action));

  // Uploads can take a while: nothing of the DM's is asked for if Player Safe is on by then
  const readAsDm = async () => (readMode() === 'dm' ? atlasApi.read('dm') : null);

  const place = async (key: string, at: Point) => {
    if (!map) return;
    const done = await change(key === PARTY ? { action: 'party', party: { map: map.id, ...at } } : { action: 'pin', id: map.id, page: key, ...at });
    if (!done) return;
    setPlacing(null);
    setPoint(null);
    setSelected(key);
  };

  const pick = (key: string) => {
    if (point) place(key, point);
    else setPlacing(p => (p === key ? null : key));
  };

  const create = async (name: string, page: string | null, file: File | null) => {
    if (!file) return;
    let id = '';
    const done = await edit(async () => {
      ({ id } = await atlasApi.create(name, page, file));
      return readAsDm();
    });
    if (!done) return;
    setMapId(id);
    show('edit');
  };

  const replaceImage = (version: ImageVersion, file: File) => {
    if (!map) return;
    edit(async () => {
      await atlasApi.replaceImage(map.id, version, file);
      return readAsDm();
    });
  };

  const draw = () => {
    if (!entity) return;
    if (!draft) setDrafts(all => ({ ...all, [entity.relativePath]: startDrawing(entity, placeMap) }));
    show('draw');
  };

  // The picture a generator drew for the place on the card. Answers its map.
  const savePicture = async (file: File) => {
    if (!entity || !draft) return null;
    const page = entity.relativePath;
    let id = placeMap?.id ?? '';
    const done = await edit(async () => {
      if (id) await atlasApi.replaceImage(id, 'dm', file, draft);
      else ({ id } = await atlasApi.create(entity.title, slugOf(page), file, draft));
      return readAsDm();
    });
    if (!done) return null;
    setDrafts(({ [page]: saved, ...others }) => (saved === draft ? others : { ...others, [page]: saved }));
    return id;
  };

  const select = (pin: PinView) => {
    if (editing) {
      setSelected(pin.page);
    } else if (pin.relativePath) {
      if (panel === 'draw') show('card');
      wiki.open(pin.relativePath);
    }
  };

  const ownMap = placeMap?.id === map?.id ? null : placeMap;

  return (
    <div className="atlas-screen">
      <header className="table-header atlas-header glass">
        <Link href={asked.table ? '/table' : '/'} className="studio-back">← {asked.table ? 'Table' : 'Dashboard'}</Link>
        <h1>Atlas</h1>
        {map && atlas && (
          <select value={map.id} onChange={e => openMap(e.target.value)} aria-label="Map">
            {atlas.maps.map(m => <option key={m.id} value={m.id}>{m.name}{m.shown === false ? ' · DM only' : ''}</option>)}
          </select>
        )}
        {map?.up && <button type="button" className="secondary" onClick={() => openMap(map.up!)}>↑ Up</button>}
        <span className="atlas-space" />
        {dmMode && atlas && (
          <>
            {map && <button type="button" className="secondary" aria-pressed={editing} onClick={() => show(editing ? 'card' : 'edit')}>{editing ? 'Done' : 'Edit'}</button>}
            <button type="button" className="secondary" aria-pressed={adding} onClick={() => show(adding ? 'card' : 'new')}>+ Map</button>
          </>
        )}
        <ModeSwitch wiki={{ ...wiki, setMode: changeMode }} />
      </header>

      <main className="panel glass atlas-main" aria-label="Map">
        {!dmMode && <div className="mode-banner">Player Safe · DM secrets are hidden</div>}
        {error && <p className="studio-error atlas-error" role="alert">{error}</p>}
        {map && atlas ? (
          <MapView
            key={`${map.id}-${mode}`}
            map={map}
            mode={mode}
            party={atlas.party}
            selected={editing ? selected : entity && slugOf(entity.relativePath)}
            editing={editing}
            point={point}
            onSelect={select}
            onSelectParty={() => editing && setSelected(PARTY)}
            onPlace={at => (placing ? place(placing, at) : setPoint(at))}
            onMove={(key, at) => place(key, at)}
          />
        ) : atlas && (
          <div className="atlas-empty">
            <h2>{dmMode ? 'No maps yet' : 'No maps to show'}</h2>
            {dmMode && <p>Add a picture from any map maker, or a photo of a drawing, then pin your wiki pages on it.</p>}
            {dmMode && !adding && <button type="button" onClick={() => show('new')}>+ Map</button>}
          </div>
        )}
      </main>

      <aside className="panel glass atlas-side" aria-label={editing || adding ? 'Edit the atlas' : 'Place'}>
        <div className="panel-content">
          {adding ? (
            <>
              <h2>New map</h2>
              <p className="atlas-hint">Only you see it until you show it to the players.</p>
              <MapForm entities={wiki.entities} withFile busy={busy} submitLabel={busy ? 'Adding…' : 'Add the map'} onSubmit={create} onCancel={() => show('card')} />
            </>
          ) : editing && atlas ? (
            <EditPanel
              key={map.id}
              map={map}
              party={atlas.party}
              entities={wiki.entities}
              busy={busy}
              selected={selected}
              placing={placing}
              point={point}
              onPick={pick}
              onChange={change}
              onImage={replaceImage}
            />
          ) : panel === 'draw' && isPlace && draft && atlas ? (
            <DrawPanel
              key={entity.relativePath}
              page={entity}
              map={placeMap}
              drawing={draft}
              onDrawing={change => setDrafts(all => ({ ...all, [entity.relativePath]: change(all[entity.relativePath] ?? draft) }))}
              busy={busy}
              onPicture={savePicture}
              onSaved={id => {
                setMapId(id);
                show('card');
              }}
              onClose={() => show('card')}
            />
          ) : (
            <PlaceCard wiki={wiki} onOpenMap={ownMap ? () => openMap(ownMap.id) : undefined} onDraw={isPlace ? draw : undefined} />
          )}
        </div>
      </aside>
    </div>
  );
}
