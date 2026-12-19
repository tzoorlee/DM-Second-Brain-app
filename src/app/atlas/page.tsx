'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import type { AtlasAction } from '../api/atlas/route';
import { atlasApi } from '../components/atlas/api';
import { noPageYet } from '../components/studio/studio-map';
import DrawPanel, { Drawn, LOCKED } from '../components/atlas/DrawPanel';
import { knownToPlayers, mapOf, startDrawing } from '../components/atlas/drawing';
import { addRequest, Fix, fixCity, fixDungeon, fixInterior } from '../components/atlas/check-fix';
import EditPanel from '../components/atlas/EditPanel';
import GeneratePanel from '../components/atlas/GeneratePanel';
import { cardMap, choiceOfWhat } from '../components/atlas/generate-choice';
import MapForm from '../components/atlas/MapForm';
import MapView, { PARTY, Point } from '../components/atlas/MapView';
import PlaceCard from '../components/atlas/PlaceCard';
import CityMap from '../components/atlas/CityMap';
import CityPanel from '../components/atlas/CityPanel';
import InteriorMap from '../components/atlas/InteriorMap';
import InteriorPanel from '../components/atlas/InteriorPanel';
import DungeonMap from '../components/atlas/DungeonMap';
import DungeonPanel from '../components/atlas/DungeonPanel';
import DungeonRoom from '../components/atlas/DungeonRoom';
import { isDungeonChanged, OpenDungeon, useDungeon } from '../components/atlas/useDungeon';
import { saveCity, saveDungeon, saveInterior, saveRegion, showExplored } from '../components/atlas/region-picture';
import { change as changeLand } from '../components/atlas/region-edit';
import RegionMap from '../components/atlas/RegionMap';
import RegionPanel from '../components/atlas/RegionPanel';
import { isCityChanged, OpenCity, useCity } from '../components/atlas/useCity';
import { isInteriorChanged, OpenInterior, useInterior } from '../components/atlas/useInterior';
import { isChanged, Land, useRegion } from '../components/atlas/useRegion';
import { placesIn, slugOf } from '../components/atlas/geometry';
import { ModeSwitch } from '../components/EntitySheet';
import { latestRequest } from '../components/latest-request';
import { readMode, SecretsMode, WORLD_PLAYER_SAFE } from '../components/secrets-mode';
import { useWiki } from '../components/useWiki';
import Where from '../components/Where';
import VaultSetup from '../components/VaultSetup';
import type { AtlasView, ImageVersion, PinView } from '../utils/atlas';
import type { CampaignsInfo } from '../utils/campaigns';
import type { CityPlan } from '../utils/city/plan';
import { Choice, generate } from '../utils/generate/choice';
import { defaultInterior } from '../utils/interior/check';
import type { InteriorPlan } from '../utils/interior/plan';
import { defaultDungeon, Seen } from '../utils/dungeon/check';
import { DungeonPlan, DungeonPlay, THEMES_OF } from '../utils/dungeon/plan';
import type { PlayChange } from '../utils/dungeon/play';
import type { Finding } from '../utils/map-check';
import { placesDirectlyIn, placesInside } from '../utils/places';
import type { Geography } from '../utils/region/geography';
import { newSeed, type Drawing } from '../utils/watabou';
import { useT } from '../i18n/lang';

const LEAVE = 'Leave the Atlas? A map you are working on is not saved.';

type VaultInfo = { ok: true; world?: boolean } | { ok: false; problem: string; message: string };

export default function AtlasPage() {
  return (
    <Suspense>
      <Atlas />
    </Suspense>
  );
}

// The campaign's maps: click a place, read beside the map what to tell about it
function Atlas() {
  const t = useT();
  const params = useSearchParams();
  // How the page was opened. Kept here because the address is cleaned below.
  const [asked] = useState({ map: params.get('map'), page: params.get('page'), table: params.get('from') === 'table', step: Number(params.get('step')) || null });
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
  // The land being drawn, with what is chosen on it and, when asked for, the players' version
  const region = useRegion();
  const [chosen, setChosen] = useState<string | null>(null);
  const [playersLand, setPlayersLand] = useState<Geography | null>(null);
  // The same for a city
  const cities = useCity();
  const [playersCity, setPlayersCity] = useState<CityPlan | null>(null);
  // The same for a building
  const interiors = useInterior(answer?.atlas.language);
  const [playersInterior, setPlayersInterior] = useState<InteriorPlan | null>(null);
  // The same for a dungeon; and, at the table, the open dungeon map's plan, what the party
  // found, and the room clicked
  const dungeons = useDungeon(answer?.atlas.language);
  const [playersDungeon, setPlayersDungeon] = useState<Seen | null>(null);
  const [table, setTable] = useState<{ id: string; v: number; plan: DungeonPlan; play: DungeonPlay } | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [start, setStart] = useState<'picture' | 'wiki' | 'generate'>('picture');
  const fromWiki = start === 'wiki';
  // What + Map generates
  const [generating, setGenerating] = useState<Choice>(() => choiceOfWhat('city'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // An older version of the open map, shown instead of it while editing
  const [viewing, setViewing] = useState<number | null>(null);
  const requests = useRef(latestRequest());
  const edits = useRef<{ last: Promise<unknown>; waiting: number }>({ last: Promise.resolve(), waiting: 0 });

  const ready = vault?.ok === true;
  const worldOpen = vault?.ok === true && vault.world === true;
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
    // A world has nothing for players: the banner says so
    if (!ready || (worldOpen && mode !== 'dm')) return;
    const init = async () => {
      await read();
    };
    init();
  }, [ready, worldOpen, mode]);

  // Reload, close and Back ask first. Back needs an entry of its own to stop at.
  const unsaved =
    (region.land !== null && isChanged(region.land)) || (cities.city !== null && isCityChanged(cities.city)) || (interiors.inside !== null && isInteriorChanged(interiors.inside)) || (dungeons.dungeon !== null && isDungeonChanged(dungeons.dungeon));
  const stop = useRef(false);
  useEffect(() => {
    if (!unsaved) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onBack = () => {
      stop.current = false;
      if (!window.confirm(t(LEAVE))) return addStop();
      window.removeEventListener('popstate', onBack);
      window.history.back();
    };
    const addStop = () => {
      if (!stop.current) window.history.pushState(window.history.state, '', window.location.href);
      stop.current = true;
    };
    addStop();
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('popstate', onBack);
    };
  }, [unsaved, t]);

  // At the table, a dungeon map shows its plan, what the party found and the rooms to click:
  // read again when the map, or its picture, changes
  const tableMap = answer?.mode === 'dm' ? (answer.atlas.maps.find(m => m.id === mapId) ?? answer.atlas.maps[0]) : undefined;
  const tableId = tableMap?.dungeon && !tableMap.dungeon.old ? tableMap.id : null;
  const tableV = tableMap?.v ?? 0;
  useEffect(() => {
    if (!tableId) return;
    let live = true;
    atlasApi
      .readDungeon(tableId)
      .then(read => live && readMode() === 'dm' && setTable(t => (t && t.id === tableId && t.v === tableV ? { ...t, plan: read.plan } : { id: tableId, v: tableV, ...read })))
      .catch(err => live && setError((err as Error).message));
    return () => {
      live = false;
    };
  }, [tableId, tableV]);

  if (!vault) return null;
  if (!vault.ok) return <VaultSetup problem={vault.problem} message={vault.message} campaigns={campaigns} />;

  // What was read in DM view is gone the moment Player Safe is on
  const atlas = answer && (dmMode || answer.mode === 'player') ? answer.atlas : null;
  const map = atlas?.maps.find(m => m.id === mapId) ?? atlas?.maps[0] ?? null;
  // Open in DM view until it is closed, also after a moment in Player Safe
  const land = dmMode && atlas ? region.land : null;
  const city = dmMode && atlas ? cities.city : null;
  const inside = dmMode && atlas ? interiors.inside : null;
  const under = dmMode && atlas ? dungeons.dungeon : null;
  const workbench = land !== null || city !== null || inside !== null || under !== null;
  const editing = dmMode && panel === 'edit' && map !== null;
  const adding = dmMode && panel === 'new';
  const isPlace = dmMode && entity !== null && placesIn([entity]).length > 0;
  const placeMap = entity && atlas ? mapOf(entity, atlas.maps) : null;
  const draft = entity && drafts[entity.relativePath];
  // Only while editing, and only an older version of the open map
  const history = map?.history ?? [];
  const shownVersion = editing && viewing !== null && viewing !== history[history.length - 1]?.n ? history.find(v => v.n === viewing) ?? null : null;

  const resetEditing = () => {
    setViewing(null);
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
    setRoom(null);
    resetEditing();
  };

  const changeMode = (next: SecretsMode) => {
    if (next === mode) return;
    setAnswer(null);
    setError('');
    show('card');
    setPlayersLand(null);
    setPlayersCity(null);
    setPlayersInterior(null);
    setPlayersDungeon(null);
    wiki.setMode(next);
  };

  const change = async (action: AtlasAction) => {
    const done = await edit(() => atlasApi.change(action));
    if (done) setViewing(null);
    return done;
  };

  // A locked map's drawing changes only through a new version: no editor opens for it
  const isLocked = (m: { locked?: boolean } | null) => {
    if (m?.locked) setError(LOCKED);
    return m?.locked === true;
  };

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
    if (!entity || !draft || isLocked(placeMap)) return null;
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

  const openLand = (...args: Parameters<typeof region.open>) => {
    setChosen(null);
    setPlayersLand(null);
    setError('');
    cities.close();
    interiors.close();
    dungeons.close();
    return region.open(...args);
  };

  const newLand = (name: string, page: string | null) => {
    const next = openLand({ id: null, name, place: page });
    // Without a key the answer says so, and the DM can go on by hand
    region.ask(next, null);
  };

  const saveLand = async () => {
    if (!land) return;
    const { now } = land.history;
    let id = '';
    region.update(land.key, () => ({ error: '' }));
    const done = await edit(async () => {
      try {
        id = await saveRegion(land, now);
      } catch (err) {
        // Kept with the land: the DM reads it also after a moment in Player Safe
        const { message } = err as Error;
        const gone = land.id !== null && /no longer exists|picture of its own/.test(message);
        region.update(land.key, () =>
          gone ? { id: null, error: 'That map was deleted or has another picture now. Save again to keep this land as a new map.' } : { error: message },
        );
        return null;
      }
      region.close();
      return readAsDm();
    });
    if (!done || !id) return;
    setMapId(id);
    show('card');
  };

  // The land of the open map, to edit it or only to draw its pictures again
  const withLand = async (then: 'edit' | 'redraw', after?: (opened: Land) => unknown) => {
    if (!map || (then === 'edit' && isLocked(map))) return;
    const { id, name } = map;
    const place = map.place?.page ?? null;
    let geography: Geography | null = null;
    const done = await edit(async () => {
      geography = await atlasApi.readRegion(id);
      if (then === 'redraw') await saveRegion({ id, name, place }, geography);
      return readAsDm();
    });
    if (done && geography && then === 'edit') {
      const opened = openLand({ id, name, place }, geography);
      after?.(opened);
    }
  };

  const viewAsPlayers = async (on: boolean) => {
    setPlayersLand(null);
    if (!on || !land) return;
    await edit(async () => {
      const { geography } = await atlasApi.playersRegion(land.history.now);
      if (readMode() === 'dm') setPlayersLand(geography);
      return null;
    });
  };

  const openCity = (...args: Parameters<typeof cities.open>) => {
    setChosen(null);
    setPlayersCity(null);
    setError('');
    region.close();
    interiors.close();
    dungeons.close();
    return cities.open(...args);
  };

  const openInterior = (...args: Parameters<typeof interiors.open>) => {
    setChosen(null);
    setPlayersInterior(null);
    setPlayersDungeon(null);
    setError('');
    region.close();
    cities.close();
    dungeons.close();
    return interiors.open(...args);
  };

  const openDungeon = (...args: Parameters<typeof dungeons.open>) => {
    setChosen(null);
    setPlayersDungeon(null);
    setError('');
    region.close();
    cities.close();
    interiors.close();
    return dungeons.open(...args);
  };

  // A generated map in its editor, not saved yet; or, empty, the editor with nothing in it
  const openGenerated = (map: { id: string | null; name: string; place: string | null; replaces: boolean }, choice: Choice, empty = false) => {
    if (empty) {
      if (choice.what === 'region') openLand({ id: map.id, name: map.name, place: map.place });
      else if (choice.what === 'building') openInterior(map, null, defaultInterior(choice.kind, newSeed(), interiors.language));
      else if (choice.what === 'dungeon') openDungeon(map, null, defaultDungeon(choice.theme === 'any' ? THEMES_OF[choice.style][0] : choice.theme, newSeed(), choice.style, dungeons.language));
      else openCity(map, null, choice.what === 'castle' ? 'castle' : 'medium');
      return;
    }
    const made = generate(choice, newSeed(), interiors.language);
    if (made.map === 'region') openLand({ id: map.id, name: map.name, place: map.place }, undefined, made.geography);
    else if (made.map === 'city') openCity(map, null, made.plan.size, made.plan);
    else if (made.map === 'building') openInterior(map, null, made.plan);
    else openDungeon(map, null, made.plan);
  };

  // From a place's card: what it knows sets the choices; its own picture, if any, is replaced
  // only when the DM saves
  const generateHere = (choice: Choice, empty: boolean) => {
    if (!entity || isLocked(placeMap)) return;
    openGenerated(cardMap(placeMap, entity.title, slugOf(entity.relativePath)), choice, empty);
  };

  // From a building's card: its plan if it has one, else a new building or castle, from the
  // wiki or by hand. The AI may answer that the page is a castle: the city editor opens for it.
  const drawInside = async (byHand: boolean, as: Drawn = 'any') => {
    if (!entity || isLocked(placeMap)) return;
    const place = slugOf(entity.relativePath);
    if (placeMap?.city) return drawHere(byHand);
    const castle = () => {
      const next = openCity({ id: placeMap?.id ?? null, name: placeMap?.name ?? entity.title, place, replaces: placeMap !== null }, null, 'castle');
      if (!byHand) cities.ask(next, null, true, true);
    };
    if (as === 'castle' && !placeMap?.interior) return castle();
    if (placeMap?.interior) {
      let plan: InteriorPlan | null = null;
      const done = await edit(async () => {
        plan = await atlasApi.readInterior(placeMap.id);
        return null;
      });
      if (done && plan) openInterior({ id: placeMap.id, name: placeMap.name, place, replaces: false }, plan);
      return;
    }
    const next = openInterior({ id: placeMap?.id ?? null, name: placeMap?.name ?? entity.title, place, replaces: placeMap !== null });
    if (!byHand && (await interiors.ask(next, null, true)) === 'castle' && as === 'any') {
      interiors.close();
      castle();
    }
  };

  // From a dungeon's card: its plan if it has one, else a new dungeon, from the wiki or by hand
  const drawDungeonHere = async (byHand: boolean) => {
    if (!entity || isLocked(placeMap)) return;
    const place = slugOf(entity.relativePath);
    if (placeMap?.dungeon) {
      let plan: DungeonPlan | null = null;
      const done = await edit(async () => {
        plan = (await atlasApi.readDungeon(placeMap.id)).plan;
        return null;
      });
      if (done && plan) openDungeon({ id: placeMap.id, name: placeMap.name, place, replaces: false }, plan);
      return;
    }
    const next = openDungeon({ id: placeMap?.id ?? null, name: placeMap?.name ?? entity.title, place, replaces: placeMap !== null });
    if (!byHand) dungeons.ask(next, null, true);
  };

  const saveDungeonMap = async () => {
    if (!under) return;
    const { now } = under.history;
    let id = '';
    dungeons.update(under.key, () => ({ error: '' }));
    const done = await edit(async () => {
      try {
        id = await saveDungeon(under, now, under.replaces);
      } catch (err) {
        const { message } = err as Error;
        const gone = under.id !== null && /no longer exists|picture of its own/.test(message);
        dungeons.update(under.key, () =>
          gone ? { id: null, replaces: false, error: 'That map was deleted or has another picture now. Save again to keep this dungeon as a new map.' } : { error: message },
        );
        return null;
      }
      dungeons.close();
      return readAsDm();
    });
    if (!done || !id) return;
    setTable(null);
    setMapId(id);
    show('card');
  };

  // The plan of the open dungeon map, to edit it or only to draw its pictures again
  const withDungeon = async (then: 'edit' | 'redraw', after?: (opened: OpenDungeon, plan: DungeonPlan) => unknown) => {
    if (!map || (then === 'edit' && isLocked(map))) return;
    const { id, name } = map;
    const place = map.place?.page ?? null;
    let plan: DungeonPlan | null = null;
    const done = await edit(async () => {
      plan = (await atlasApi.readDungeon(id)).plan;
      if (then === 'redraw') await saveDungeon({ id, name, place }, plan);
      return readAsDm();
    });
    if (done && plan && then === 'edit') {
      const opened = openDungeon({ id, name, place, replaces: false }, plan);
      after?.(opened, plan);
    }
  };

  const viewDungeonAsPlayers = async (on: boolean) => {
    setPlayersDungeon(null);
    if (!on || !under || under.id === null) return;
    await edit(async () => {
      const { seen } = await atlasApi.playersDungeon(under.history.now, under.id);
      if (readMode() === 'dm') setPlayersDungeon(seen);
      return null;
    });
  };

  // At the table: a click on a room, and the players' picture drawn and shown at once
  const playDungeon = async (change: PlayChange, andShow: boolean) => {
    if (!map || !table || table.id !== map.id) return;
    const { id, plan } = table;
    await edit(async () => {
      const answer = await atlasApi.setPlay(id, change);
      setTable(t => (t && t.id === id ? { ...t, play: answer.play } : t));
      if (andShow) await showExplored(id, plan);
      return readAsDm();
    });
  };

  const drawExplored = async (andShow: boolean) => {
    if (!table) return;
    const { id, plan } = table;
    await edit(async () => {
      await showExplored(id, plan, andShow);
      return readAsDm();
    });
  };

  const saveInteriorMap = async () => {
    if (!inside) return;
    const { now } = inside.history;
    let id = '';
    interiors.update(inside.key, () => ({ error: '' }));
    const done = await edit(async () => {
      try {
        id = await saveInterior(inside, now, inside.replaces);
      } catch (err) {
        const { message } = err as Error;
        const gone = inside.id !== null && /no longer exists|picture of its own/.test(message);
        interiors.update(inside.key, () =>
          gone ? { id: null, replaces: false, error: 'That map was deleted or has another picture now. Save again to keep this building as a new map.' } : { error: message },
        );
        return null;
      }
      interiors.close();
      return readAsDm();
    });
    if (!done || !id) return;
    setMapId(id);
    show('card');
  };

  // The plan of the open building map, to edit it or only to draw its pictures again
  const withInterior = async (then: 'edit' | 'redraw', after?: (opened: OpenInterior, plan: InteriorPlan) => unknown) => {
    if (!map || (then === 'edit' && isLocked(map))) return;
    const { id, name } = map;
    const place = map.place?.page ?? null;
    let plan: InteriorPlan | null = null;
    const done = await edit(async () => {
      plan = await atlasApi.readInterior(id);
      if (then === 'redraw') await saveInterior({ id, name, place }, plan);
      return readAsDm();
    });
    if (done && plan && then === 'edit') {
      const opened = openInterior({ id, name, place, replaces: false }, plan);
      after?.(opened, plan);
    }
  };

  const viewInteriorAsPlayers = async (on: boolean) => {
    setPlayersInterior(null);
    setPlayersDungeon(null);
    if (!on || !inside) return;
    await edit(async () => {
      const { plan } = await atlasApi.playersInterior(inside.history.now);
      if (readMode() === 'dm') setPlayersInterior(plan);
      return null;
    });
  };

  // From a city's card: its plan if it has one, else a new city, from the wiki or by hand
  const drawHere = async (byHand: boolean) => {
    if (!entity || isLocked(placeMap)) return;
    const place = slugOf(entity.relativePath);
    if (placeMap?.city) {
      let plan: CityPlan | null = null;
      const done = await edit(async () => {
        plan = await atlasApi.readCity(placeMap.id);
        return null;
      });
      if (done && plan) openCity({ id: placeMap.id, name: placeMap.name, place, replaces: false }, plan);
      return;
    }
    const next = openCity({ id: placeMap?.id ?? null, name: placeMap?.name ?? entity.title, place, replaces: placeMap !== null });
    // Without a key the answer says so, and the DM can go on by hand
    if (!byHand) cities.ask(next, null, true);
  };

  const saveCityMap = async () => {
    if (!city) return;
    const { now } = city.history;
    let id = '';
    cities.update(city.key, () => ({ error: '' }));
    const done = await edit(async () => {
      try {
        id = await saveCity(city, now, city.replaces);
      } catch (err) {
        const { message } = err as Error;
        const gone = city.id !== null && /no longer exists|picture of its own/.test(message);
        cities.update(city.key, () =>
          gone ? { id: null, replaces: false, error: 'That map was deleted or has another picture now. Save again to keep this city as a new map.' } : { error: message },
        );
        return null;
      }
      cities.close();
      return readAsDm();
    });
    if (!done || !id) return;
    setMapId(id);
    show('card');
  };

  // The plan of the open city map, to edit it or only to draw its pictures again
  const withCity = async (then: 'edit' | 'redraw', after?: (opened: OpenCity, plan: CityPlan) => unknown) => {
    if (!map || (then === 'edit' && isLocked(map))) return;
    const { id, name } = map;
    const place = map.place?.page ?? null;
    let plan: CityPlan | null = null;
    const done = await edit(async () => {
      plan = await atlasApi.readCity(id);
      if (then === 'redraw') await saveCity({ id, name, place }, plan);
      return readAsDm();
    });
    if (done && plan && then === 'edit') {
      const opened = openCity({ id, name, place, replaces: false }, plan);
      after?.(opened, plan);
    }
  };

  const viewCityAsPlayers = async (on: boolean) => {
    setPlayersCity(null);
    if (!on || !city) return;
    await edit(async () => {
      const { plan } = await atlasApi.playersCity(city.history.now);
      if (readMode() === 'dm') setPlayersCity(plan);
      return null;
    });
  };

  // Map and page: the editor opens with the DM's choice made, not saved
  const correct = (findings: Finding[], how: Fix) => {
    const [finding] = findings;
    const { item } = finding;
    const ask = how === 'add' ? addRequest(findings) : null;
    const mark = () => setChosen(how === 'remove' ? null : item);
    if (map?.region) withLand('edit', opened => ask && region.ask(opened, ask));
    else if (map?.city) {
      withCity('edit', (opened, plan) => {
        if (ask) return cities.ask(opened, ask);
        cities.update(opened.key, c => ({ history: changeLand(c.history, fixCity(plan, finding, how)) }));
        mark();
      });
    } else if (map?.interior) {
      withInterior('edit', (opened, plan) => {
        if (ask) return interiors.ask(opened, ask);
        const floor = plan.floors.find(f => f.rooms.some(r => r.id === item))?.id ?? opened.floor;
        interiors.update(opened.key, c => ({ floor, history: changeLand(c.history, fixInterior(plan, finding, how)) }));
        mark();
      });
    } else if (map?.dungeon) {
      withDungeon('edit', (opened, plan) => {
        if (ask) return dungeons.ask(opened, ask);
        const level = plan.levels.find(l => l.sections.some(s => s.rooms.some(r => r.id === item)))?.id ?? opened.level;
        dungeons.update(opened.key, c => ({ level, history: changeLand(c.history, fixDungeon(plan, finding, how)) }));
        mark();
      });
    }
  };

  const places = placesIn(wiki.entities);
  // A Studio map whose place has no page yet: its editors offer no wiki places
  const unpaged = (id: string | null) => id !== null && noPageYet(atlas?.maps.find(m => m.id === id));
  const pagesOf = (slug: string) => wiki.entities.filter(e => slugOf(e.relativePath) === slug);
  const landProps = {
    titleOf: (slug: string) => pagesOf(slug)[0]?.title ?? `${slug} (missing)`,
    isHidden: (slug: string) => !pagesOf(slug).length || !pagesOf(slug).every(knownToPlayers),
    selected: chosen,
    onSelect: setChosen,
    onChange: (next: Geography) => {
      if (land) region.update(land.key, l => ({ history: changeLand(l.history, next) }));
    },
  };
  const cityProps = {
    ...landProps,
    onChange: (next: CityPlan) => {
      if (city) cities.update(city.key, c => ({ history: changeLand(c.history, next) }));
    },
  };

  const dungeonProps = {
    ...landProps,
    onChange: (next: DungeonPlan) => {
      if (under) dungeons.update(under.key, c => ({ history: changeLand(c.history, next) }));
    },
  };

  const interiorProps = {
    ...landProps,
    onChange: (next: InteriorPlan) => {
      if (inside) interiors.update(inside.key, c => ({ history: changeLand(c.history, next) }));
    },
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
  // Maps of places in the one on the card that no map has a pin for: the crypt under an abbey
  const innerMaps = map?.pins.find(p => p.relativePath !== null && p.relativePath === wiki.entity?.relativePath)?.inside ?? [];
  const opening = (maps: { id: string; name: string }[]) => maps.map(m => ({ name: m.name, open: () => openMap(m.id) }));

  return (
    <div className="atlas-screen">
      <header className="table-header atlas-header glass">
        <Link href={asked.table ? '/table' : '/'} className="studio-back" onClick={e => {
          if (unsaved && !window.confirm(t(LEAVE))) e.preventDefault();
        }}>← {asked.table ? t('Table') : t('Dashboard')}</Link>
        {asked.step !== null && <Link href={`/studio?step=${asked.step}`} className="studio-back">{t('← Back to the Studio')}</Link>}
        <h1>{t('Atlas')}</h1>
        <Where />
        {map && atlas && !workbench && (
          <select value={map.id} onChange={e => openMap(e.target.value)} aria-label={t('Map')}>
            {atlas.maps.map(m => <option key={m.id} value={m.id}>{m.name}{noPageYet(m) ? ` ${t('· no page yet')}` : ''}{m.locked ? ' 🔒' : ''}{m.shown === false ? ` ${t('· DM only')}` : ''}</option>)}
          </select>
        )}
        {map?.up && !workbench && <button type="button" className="secondary" onClick={() => openMap(map.up!)}>{t('↑ Up')}</button>}
        <span className="atlas-space" />
        {dmMode && atlas && !workbench && (
          <>
            {map && <button type="button" className="secondary" aria-pressed={editing} onClick={() => show(editing ? 'card' : 'edit')}>{editing ? t('Done') : t('Edit')}</button>}
            <button type="button" className="secondary" aria-pressed={adding} onClick={() => show(adding ? 'card' : 'new')}>{t('+ Map')}</button>
          </>
        )}
        <ModeSwitch wiki={{ ...wiki, setMode: changeMode }} />
      </header>

      <main className="panel glass atlas-main" aria-label={t('Map')}>
        {!dmMode && <div className="mode-banner">{worldOpen ? t(WORLD_PLAYER_SAFE) : t('Player Safe · DM secrets are hidden')}</div>}
        {error && <p className="studio-error atlas-error" role="alert">{t(error)}</p>}
        {dmMode && map?.tie && !workbench && (
          <p className="studio-map-tie atlas-tie" role="status">
            {t.x('This map is called {name}: tie it to the page {title}?', { name: map.name, title: map.tie.title })}{' '}
            <button type="button" disabled={busy} onClick={() => change({ action: 'update', id: map.id, place: map.tie!.page })}>{t('Tie')}</button>{' '}
            <button type="button" className="secondary" disabled={busy} onClick={() => change({ action: 'not-this-one', id: map.id, page: map.tie!.page })}>{t('Not this one')}</button>
          </p>
        )}
        {shownVersion && !workbench && (
          <div className="atlas-chosen atlas-version-bar" role="status">
            <span>{t.x('Version of {version}', { version: shownVersion.date || `v${shownVersion.n}` })}</span>
            <button type="button" className="secondary" onClick={() => setViewing(null)}>{t('Back to now')}</button>
          </div>
        )}
        {under ? (
          <div className="land-tools land-frame" inert={under.asking || busy}>
            <DungeonMap key={under.key} plan={under.history.now} seen={playersDungeon ?? undefined} readOnly={playersDungeon !== null} {...dungeonProps} />
          </div>
        ) : inside ? (
          <div className="land-tools land-frame" inert={inside.asking || busy}>
            <InteriorMap
              key={inside.key}
              plan={playersInterior ?? inside.history.now}
              floor={inside.floor}
              readOnly={playersInterior !== null}
              onFloor={floor => interiors.update(inside.key, () => ({ floor }))}
              {...interiorProps}
            />
          </div>
        ) : city ? (
          <div className="land-tools land-frame" inert={city.asking || busy}>
            <CityMap key={city.key} plan={playersCity ?? city.history.now} readOnly={playersCity !== null} {...cityProps} />
          </div>
        ) : land ? (
          <div className="land-tools land-frame" inert={land.asking || busy}>
            <RegionMap key={land.key} geography={playersLand ?? land.history.now} readOnly={playersLand !== null} {...landProps} />
          </div>
        ) : map && atlas && dmMode && map.dungeon && !map.dungeon.old && !editing && table?.id === map.id ? (
          <div className="land-tools land-frame interior-view">
            {map.dungeon.outdated && (
              <div className="atlas-chosen" role="status">
                <span>{map.dungeon.explored ? t('The players’ picture is not what the party found.') : t('Nothing explored yet: players would see an empty dungeon.')}</span>
                <button type="button" disabled={busy} onClick={() => drawExplored(true)}>{t('Draw it and show it')}</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => drawExplored(false)}>{t('Draw it only')}</button>
              </div>
            )}
            <DungeonMap key={map.id} plan={table.plan} play={table.play} selected={room} readOnly onSelect={setRoom} />
          </div>
        ) : map && atlas ? (
          <div className="interior-view">
            {dmMode && map.dungeon?.old && !editing && (
              <div className="atlas-chosen" role="status">
                <span>{t('This dungeon was drawn with an earlier look. Redraw it to use it at the table: what the party found is kept.')}</span>
                <button type="button" disabled={busy} onClick={() => withDungeon('redraw')}>{busy ? t('Working…') : t('Redraw')}</button>
              </div>
            )}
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
              version={shownVersion?.n ?? null}
            />
          </div>
        ) : atlas && (
          <div className="atlas-empty">
            <h2>{dmMode ? t('No maps yet') : t('No maps to show')}</h2>
            {dmMode && <p>{t('Draw one from your wiki, or add a picture from any map maker and pin your pages on it.')}</p>}
            {dmMode && !adding && <button type="button" onClick={() => show('new')}>{t('+ Map')}</button>}
          </div>
        )}
      </main>

      <aside className="panel glass atlas-side" aria-label={editing || adding || workbench ? t('Edit the atlas') : t('Place')}>
        <div className="panel-content">
          {under ? (
            <DungeonPanel
              key={under.key}
              open={under}
              tools={dungeons}
              places={unpaged(under.id) ? [] : under.place === null ? placesIn(wiki.entities) : placesInside(wiki.entities, under.place)}
              busy={busy}
              playersView={playersDungeon !== null}
              onPlayersView={viewDungeonAsPlayers}
              onSave={saveDungeonMap}
              {...dungeonProps}
            />
          ) : inside ? (
            <InteriorPanel
              key={inside.key}
              inside={inside}
              tools={interiors}
              places={unpaged(inside.id) ? [] : inside.place === null ? placesIn(wiki.entities) : placesInside(wiki.entities, inside.place)}
              busy={busy}
              playersView={playersInterior !== null}
              onPlayersView={viewInteriorAsPlayers}
              onSave={saveInteriorMap}
              {...interiorProps}
            />
          ) : city ? (
            <CityPanel
              key={city.key}
              city={city}
              tools={cities}
              places={unpaged(city.id) ? [] : city.place === null ? placesIn(wiki.entities) : city.history.now.size === 'castle' ? placesDirectlyIn(wiki.entities, city.place) : placesInside(wiki.entities, city.place)}
              lands={unpaged(city.id) ? [] : placesIn(wiki.entities)}
              busy={busy}
              playersView={playersCity !== null}
              onPlayersView={viewCityAsPlayers}
              onSave={saveCityMap}
              {...cityProps}
            />
          ) : land ? (
            <RegionPanel
              key={land.key}
              land={land}
              region={region}
              places={unpaged(land.id) ? [] : places}
              busy={busy}
              playersView={playersLand !== null}
              onPlayersView={viewAsPlayers}
              onSave={saveLand}
              {...landProps}
            />
          ) : adding ? (
            <>
              <h2>{t('New map')}</h2>
              <div className="atlas-actions" role="group" aria-label={t('Start from')}>
                <button type="button" className="secondary" aria-pressed={start === 'picture'} onClick={() => setStart('picture')}>{t('From a picture')}</button>
                <button type="button" className="secondary" aria-pressed={start === 'wiki'} onClick={() => setStart('wiki')}>{t('From the wiki')}</button>
                <button type="button" className="secondary" aria-pressed={start === 'generate'} onClick={() => setStart('generate')}>{t('Generate')}</button>
              </div>
              {fromWiki && <p className="atlas-hint">{t('The AI reads your places and proposes the land; you correct it on the map. For a region or the whole world.')}</p>}
              {start === 'generate' && <p className="atlas-hint">{t('The app draws a new map from a few choices, with no AI: each time another. Its places have no page until you give them one.')}</p>}
              <p className="atlas-hint">{t('Only you see it until you show it to the players.')}</p>
              {start === 'generate' ? (
                <>
                  <GeneratePanel value={generating} onChange={setGenerating} />
                  <MapForm
                    key="generate"
                    entities={wiki.entities}
                    withFile={false}
                    busy={busy}
                    submitLabel="Generate"
                    onSubmit={(name, page) => openGenerated({ id: null, name, place: page, replaces: false }, generating)}
                    other={{ label: 'Start empty', onSubmit: (name, page) => openGenerated({ id: null, name, place: page, replaces: false }, generating, true) }}
                    onCancel={() => show('card')}
                  />
                </>
              ) : fromWiki ? (
                <MapForm
                  key="wiki"
                  entities={wiki.entities}
                  withFile={false}
                  busy={busy}
                  submitLabel="Ask the AI"
                  onSubmit={newLand}
                  other={{ label: 'Start empty', onSubmit: (name, page) => openLand({ id: null, name, place: page }) }}
                  onCancel={() => show('card')}
                />
              ) : (
                <MapForm key="picture" entities={wiki.entities} withFile busy={busy} submitLabel={busy ? 'Adding…' : 'Add the map'} onSubmit={create} onCancel={() => show('card')} />
              )}
            </>
          ) : !editing && !adding && room && map?.dungeon && !map.dungeon.old && table?.id === map.id ? (
            <DungeonRoom
              key={`${map.id}-${room}`}
              mapId={map.id}
              page={map.place}
              plan={table.plan}
              play={table.play}
              room={room}
              busy={busy}
              links={{
                ...wiki.linkProps,
                onOpenLink: relativePath => {
                  setRoom(null);
                  wiki.open(relativePath);
                },
              }}
              titleOf={landProps.titleOf}
              onPlay={playDungeon}
              onOpenPage={slug => {
                const found = pagesOf(slug)[0];
                setRoom(null);
                if (found) wiki.open(found.relativePath);
              }}
              onClose={() => setRoom(null)}
            />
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
              onLand={then => withLand(then)}
              onCity={then => withCity(then)}
              onInterior={then => withInterior(then)}
              onDungeon={then => withDungeon(then)}
              onFix={correct}
              viewing={shownVersion?.n ?? null}
              onView={setViewing}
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
              onDrawHere={entity.frontmatter.type?.toLowerCase() === 'city' ? drawHere : entity.frontmatter.type?.toLowerCase() === 'location' ? drawInside : entity.frontmatter.type?.toLowerCase() === 'dungeon' ? drawDungeonHere : undefined}
              drawsHere={entity.frontmatter.type?.toLowerCase() === 'city' ? 'city' : entity.frontmatter.type?.toLowerCase() === 'dungeon' ? 'dungeon' : 'building'}
              onGenerate={['city', 'location', 'dungeon'].includes(entity.frontmatter.type?.toLowerCase() ?? '') ? generateHere : undefined}
            />
          ) : (
            <PlaceCard wiki={wiki} onOpenMap={ownMap ? () => openMap(ownMap.id) : undefined} inside={opening(innerMaps)} more={opening(map?.inside ?? [])} onDraw={isPlace ? draw : undefined} />
          )}
        </div>
      </aside>
    </div>
  );
}
