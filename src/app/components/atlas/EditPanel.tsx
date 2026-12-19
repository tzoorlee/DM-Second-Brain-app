'use client';

import { ChangeEvent, useState } from 'react';
import type { AtlasAction } from '../../api/atlas/route';
import type { AtlasView, ImageVersion, MapView } from '../../utils/atlas';
import type { EntitySummary } from '../../utils/search';
import { getTypeColor } from '../../utils/types';
import type { Finding } from '../../utils/map-check';
import { IMAGE_TYPES } from './api';
import CheckBox from './CheckBox';
import type { Fix } from './check-fix';
import HistoryPanel from './HistoryPanel';
import { missingPlaces, pagesToPin, slugOf } from './geometry';
import MapForm from './MapForm';
import { PARTY, Point } from './MapView';
import { useT } from '../../i18n/lang';

interface EditPanelProps {
  map: MapView;
  party: AtlasView['party'];
  entities: EntitySummary[];
  busy: boolean;
  // The page of the chosen pin, or PARTY
  selected: string | null;
  // The page, or PARTY, that the next click on the map places
  placing: string | null;
  point: Point | null;
  onPick: (key: string) => void;
  onChange: (action: AtlasAction) => Promise<boolean>;
  onImage: (version: ImageVersion, file: File) => void;
  // For a map drawn from its land
  onLand: (then: 'edit' | 'redraw') => void;
  onCity: (then: 'edit' | 'redraw') => void;
  onInterior: (then: 'edit' | 'redraw') => void;
  onDungeon: (then: 'edit' | 'redraw') => void;
  // Entries of Map and page, corrected in the map's editor
  onFix: (findings: Finding[], how: Fix) => void;
  // The older version shown on the map, or null for now
  viewing: number | null;
  onView: (n: number | null) => void;
}

// Pins and settings of the open map, in DM view only
export default function EditPanel({ map, party, entities, busy, selected, placing, point, onPick, onChange, onImage, onLand, onCity, onInterior, onDungeon, onFix, viewing, onView }: EditPanelProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(false);

  const q = query.trim();
  const pages = q ? pagesToPin(entities, map, q) : missingPlaces(entities, map);
  const pin = map.pins.find(p => p.page === selected);
  const placingName = placing === PARTY ? t('the Party flag') : entities.find(e => slugOf(e.relativePath) === placing)?.title;
  const place = map.place && entities.find(e => e.relativePath === map.place!.relativePath);
  const placeHidden = map.place !== null && (!place || place.frontmatter.pg_known === false);
  // A locked map's drawing changes only through a new version
  const locked = map.locked === true;

  const picture = (label: string, version: ImageVersion) => (
    <label>
      {label}
      <input
        type="file"
        accept={IMAGE_TYPES}
        disabled={busy}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImage(version, file);
        }}
      />
    </label>
  );

  return (
    <div className="atlas-edit">
      <HistoryPanel map={map} busy={busy} viewing={viewing} onView={onView} onChange={onChange} />
      {map.region && (
        <>
          {!locked && <button type="button" disabled={busy} onClick={() => onLand('edit')}>{t('Edit the land')}</button>}
          {!locked && <p className="atlas-hint">{t('Move coasts and roads, or add what is new in the wiki.')}</p>}
          {map.region.old ? (
            <div className="atlas-chosen">
              <span>{map.region.outdated ? t('The players’ picture is out of date: what they know has changed. Once redrawn, with the new look, show it to them again') : t('Drawn with an earlier look. Redraw it when you like')}{locked && !map.correctable ? t(': the old picture stays in History') : ''}.</span>
              <button type="button" disabled={busy} onClick={() => onLand('redraw')}>{busy ? t('Working…') : t('Redraw')}</button>
            </div>
          ) : map.region.outdated && (
            <div className="atlas-chosen">
              <span>{t('The players\' picture is out of date: what they know has changed. Once redrawn, show it to them again.')}</span>
              <button type="button" disabled={busy} onClick={() => onLand('redraw')}>{busy ? t('Working…') : t('Redraw it')}</button>
            </div>
          )}
        </>
      )}
      {map.city && (
        <>
          {!locked && <button type="button" disabled={busy} onClick={() => onCity('edit')}>{t('Edit the city')}</button>}
          {!locked && <p className="atlas-hint">{t('Move the square, districts, gates and places; name what players know.')}</p>}
          {map.city.old ? (
            <div className="atlas-chosen">
              <span>{map.city.outdated ? t('The players’ picture is out of date: what they know has changed. Once redrawn, with the new look, show it to them again') : t('Drawn with an earlier look. Redraw it when you like')}{locked && !map.correctable ? t(': the old picture stays in History') : ''}.</span>
              <button type="button" disabled={busy} onClick={() => onCity('redraw')}>{busy ? t('Working…') : t('Redraw')}</button>
            </div>
          ) : map.city.outdated && (
            <div className="atlas-chosen">
              <span>{t('The players\' picture is out of date: what they know has changed. Once redrawn, show it to them again.')}</span>
              <button type="button" disabled={busy} onClick={() => onCity('redraw')}>{busy ? t('Working…') : t('Redraw it')}</button>
            </div>
          )}
          {map.city.unplanned.length > 0 && (
            <p className="atlas-hint">
              {t.x('Not on the city\'s plan, so where the old picture had them: {names}. Move them, or add them in the city.', { names: map.city.unplanned.map(page => map.pins.find(p => p.page === page)?.title ?? page).join(', ') })}
            </p>
          )}
        </>
      )}
      {map.interior && (
        <>
          {!locked && <button type="button" disabled={busy} onClick={() => onInterior('edit')}>{t('Edit the building')}</button>}
          {!locked && <p className="atlas-hint">{t('Move rooms, add floors; name the rooms players know.')}</p>}
          {map.interior.old ? (
            <div className="atlas-chosen">
              <span>{map.interior.outdated ? t('The players’ picture is out of date: what they know has changed. Once redrawn, with the new look, show it to them again') : t('Drawn with an earlier look. Redraw it when you like')}{locked && !map.correctable ? t(': the old picture stays in History') : ''}.</span>
              <button type="button" disabled={busy} onClick={() => onInterior('redraw')}>{busy ? t('Working…') : t('Redraw')}</button>
            </div>
          ) : map.interior.outdated && (
            <div className="atlas-chosen">
              <span>{t('The players\' picture is out of date: what they know has changed. Once redrawn, show it to them again.')}</span>
              <button type="button" disabled={busy} onClick={() => onInterior('redraw')}>{busy ? t('Working…') : t('Redraw it')}</button>
            </div>
          )}
          {map.interior.unplanned.length > 0 && (
            <p className="atlas-hint">
              {t.x('Not in a room of the building, so where the old picture had them: {names}. Move them, or give them a room.', { names: map.interior.unplanned.map(page => map.pins.find(p => p.page === page)?.title ?? page).join(', ') })}
            </p>
          )}
        </>
      )}
      {map.dungeon && (
        <>
          {!locked && <button type="button" disabled={busy} onClick={() => onDungeon('edit')}>{t('Edit the dungeon')}</button>}
          {!locked && <p className="atlas-hint">{t('Move rooms, add ways and levels. At the table, click Done and then a room: what the party found is marked there, also on a locked map.')}</p>}
          <p className="atlas-hint">{t.x('Explored: {explored} of {rooms} rooms.', { explored: map.dungeon.explored, rooms: map.dungeon.rooms })}</p>
          {map.dungeon.old ? (
            <div className="atlas-chosen">
              <span>{t.x('Drawn with an earlier look. Redraw it to use it at the table: what the party found is kept{more}.', { more: locked && !map.correctable ? t(', and the old picture stays in History') : '' })}</span>
              <button type="button" disabled={busy} onClick={() => onDungeon('redraw')}>{busy ? t('Working…') : t('Redraw')}</button>
            </div>
          ) : map.dungeon.outdated && (
            <div className="atlas-chosen">
              <span>{t('The players\' picture is out of date. Once redrawn, show it to them again.')}</span>
              <button type="button" disabled={busy} onClick={() => onDungeon('redraw')}>{busy ? t('Working…') : t('Redraw it')}</button>
            </div>
          )}
          {map.dungeon.unplanned.length > 0 && (
            <p className="atlas-hint">
              {t.x('Not in a room of the dungeon, so where the old picture had them: {names}. Move them, or give them a room.', { names: map.dungeon.unplanned.map(page => map.pins.find(p => p.page === page)?.title ?? page).join(', ') })}
            </p>
          )}
        </>
      )}
      {map.place?.relativePath && (map.region || map.city || map.interior || map.dungeon) && (
        <CheckBox mapId={map.id} v={map.v} kind={map.city ? 'city' : 'rooms'} locked={locked} busy={busy} onFix={onFix} />
      )}
      {pin && (
        <div className="atlas-chosen">
          <strong>{pin.title}</strong>
          {map.fixed?.includes(pin.page) ? (
            <span className="atlas-hint">{t('Part of the locked drawing')}</span>
          ) : (
            <button type="button" className="secondary" disabled={busy} onClick={() => onChange({ action: 'unpin', id: map.id, page: pin.page })}>{t('Remove pin')}</button>
          )}
        </div>
      )}
      {selected === PARTY && party?.map === map.id && (
        <div className="atlas-chosen">
          <strong>{t('Party')}</strong>
          <button type="button" className="secondary" disabled={busy} onClick={() => onChange({ action: 'party', party: null })}>{t('Remove flag')}</button>
        </div>
      )}

      <h3>{t('Add a pin')}</h3>
      <p className="atlas-hint" role="status">
        {placing ? t('Click the map where {placingName} is.', { placingName: placingName ?? '' }) : point ? t('Choose the page for this point.') : t('Click the map, or choose a page first. Drag pins to move them.')}
      </p>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Search the wiki…')} aria-label={t('Search a page to pin')} />
      <ul className="atlas-pages">
        {pages.slice(0, 40).map(e => (
          <li key={e.relativePath}>
            <button type="button" className="secondary" disabled={busy} aria-pressed={placing === slugOf(e.relativePath)} onClick={() => {
              onPick(slugOf(e.relativePath));
              setQuery('');
            }}>
              <span>{e.title}</span>
              <small style={{ color: getTypeColor(e.frontmatter.type) }}>{t(e.frontmatter.type ?? '')}</small>
            </button>
          </li>
        ))}
        {!pages.length && <li className="atlas-hint">{q ? t('No page with that title.') : t('Every place is on this map.')}</li>}
      </ul>
      <button type="button" className="secondary" disabled={busy} aria-pressed={placing === PARTY} onClick={() => onPick(PARTY)}>
        {party?.map === map.id ? t('⚑ Move the Party flag') : t('⚑ Place the Party flag')}
      </button>

      <h3>{t('Players')}</h3>
      <label className="atlas-check">
        <input type="checkbox" checked={map.shown ?? false} disabled={busy} onChange={e => onChange({ action: 'update', id: map.id, shown: e.target.checked })} />
        {t('Show to players')}
      </label>
      <p className="atlas-hint">
        {map.region || map.city || map.interior ? t('Their picture is drawn without hidden places.') : t('The app can’t hide what is drawn in the picture.')} {map.hasPlayersImage ? t('Players see their own version.') : t('If it shows secrets, add a version for players.')}
      </p>
      {map.shown && placeHidden && <p className="studio-error">{t('Players don\'t see this map yet: they don\'t know the place it belongs to.')}</p>}
      {!locked && picture(t(map.hasPlayersImage ? 'Replace the players’ version' : 'Add a version for players'), 'players')}
      {!locked && map.hasPlayersImage && !map.region && !map.city && !map.interior && (
        <button type="button" className="secondary" disabled={busy} onClick={() => onChange({ action: 'remove-players-image', id: map.id })}>{t('Remove the players’ version')}</button>
      )}

      <h3>{t('This map')}</h3>
      <MapForm
        key={`${map.name}|${map.place?.page}`}
        entities={entities}
        initial={{ name: map.name, place: map.place?.page ?? null }}
        withFile={false}
        busy={busy}
        submitLabel="Save"
        onSubmit={(name, page) => onChange({ action: 'update', id: map.id, name, place: page })}
      />
      {!locked && picture(
        t(map.region ? 'Use another picture (pins stay, the land and the players’ picture are lost)' : map.city ? 'Use another picture (pins stay, the city’s plan and the players’ picture are lost)' : map.interior ? 'Use another picture (pins stay, the building’s plan and the players’ picture are lost)' : 'Replace the picture (pins stay)'),
        'dm',
      )}
      {deleting ? (
        <div className="atlas-chosen">
          <span>{map.history ? t('Delete this map, its pictures, its history and its pins? This can’t be undone. Wiki pages stay.') : t('Delete this map, its pictures and its pins? This can’t be undone. Wiki pages stay.')}</span>
          <button type="button" disabled={busy} onClick={() => onChange({ action: 'delete', id: map.id })}>{t('Delete')}</button>
          <button type="button" className="secondary" onClick={() => setDeleting(false)}>{t('Cancel')}</button>
        </div>
      ) : (
        <button type="button" className="secondary" onClick={() => setDeleting(true)}>{t('Delete this map…')}</button>
      )}
    </div>
  );
}
