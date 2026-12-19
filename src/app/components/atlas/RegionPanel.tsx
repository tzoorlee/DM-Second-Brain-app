'use client';

import { useMemo, useState } from 'react';
import { inWater } from '../../utils/region/draw';
import { Area, AREA_KINDS, Geography, GROUNDS, Line, LINE_KINDS, MARKS, Place, placeKey } from '../../utils/region/geography';
import type { EntitySummary } from '../../utils/search';
import { newSeed } from '../../utils/watabou';
import { GenerateAgain } from './GeneratePanel';
import { slugOf } from './geometry';
import { addAnonymousPlace, addArea, addLine, addPlace, givePage, noPage, redo, remove, setArea, setEnd, setLine, setPlace, toFront, undo } from './region-edit';
import { isChanged, isEmpty, Land, RegionTools } from './useRegion';
import { useT } from '../../i18n/lang';

interface RegionPanelProps {
  land: Land;
  region: RegionTools;
  // The wiki's places
  places: EntitySummary[];
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  selected: string | null;
  busy: boolean;
  playersView: boolean;
  onSelect: (key: string | null) => void;
  onChange: (next: Geography) => void;
  onPlayersView: (on: boolean) => void;
  onSave: () => void;
}

const word = (kind: string) => kind.replace('-', ' ');
const title = (text: string) => text[0].toUpperCase() + text.slice(1);

function Choice({ label, value, options, name, onChange }: { label: string; value: string; options: readonly string[]; name?: (option: string) => string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <label>
      {label}
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o} value={o}>{name ? name(o) : t(word(o))}</option>)}
      </select>
    </label>
  );
}

// What is on the land, with the AI's reasons, and the editor's tools
export default function RegionPanel({ land, region, places, titleOf, isHidden, selected, busy, playersView, onSelect, onChange, onPlayersView, onSave }: RegionPanelProps) {
  const t = useT();
  const [wish, setWish] = useState('');
  const [closing, setClosing] = useState(false);
  const g = land.history.now;
  const wet = useMemo(() => new Set(inWater(g, g.places.filter(p => p.mark !== 'wreck' && p.mark !== 'none'))), [g]);
  const off = land.asking || busy;
  const missing = places.filter(e => slugOf(e.relativePath) !== land.place && !g.places.some(p => p.page === slugOf(e.relativePath)));
  const step = (to: typeof undo) => region.update(land.key, l => ({ history: to(l.history) }));
  // A page gone from the wiki stays in the list: without it the land would look like nobody's
  const owners = (page: string | null) => ['', ...new Set([...(page ? [page] : []), ...places.map(e => slugOf(e.relativePath))])];
  const nameOf = (key: string) => {
    const place = g.places.find(p => placeKey(p) === key);
    return place && place.page === null ? noPage(t, place.mark) : titleOf(key);
  };
  const lineName = (l: Line) => (l.page ? titleOf(l.page) : [title(t(word(l.kind))), l.from && t('from {name}', { name: nameOf(l.from) }), l.to && t('to {name}', { name: nameOf(l.to) })].filter(Boolean).join(' '));

  const row = (key: string, name: string, kind: string, item: { guess: boolean; reason: string }, details: React.ReactNode, warning?: string) => (
    <li key={key}>
      <button type="button" className="secondary" aria-pressed={selected === key} onClick={() => onSelect(selected === key ? null : key)}>
        <span>{name}</span>
        <small>{warning ? `⚠ ${t(warning)}` : item.guess ? t('{kind} · guess', { kind }) : kind}</small>
      </button>
      {selected === key && (
        <div className="land-details">
          {item.reason && <p className="atlas-hint">{item.reason}</p>}
          {details}
          <button type="button" className="secondary" onClick={() => {
            onSelect(null);
            onChange(remove(g, key));
          }}>{t('Remove')}</button>
        </div>
      )}
    </li>
  );

  const owner = (item: Area | Line, set: (page: string | null) => void) => (
    <>
      <Choice label={t('Belongs to')} value={item.page ?? ''} options={owners(item.page)} name={p => (p ? titleOf(p) : t('No page'))} onChange={p => set(p || null)} />
      {item.page && isHidden(item.page) && <p className="atlas-hint">{t('Hidden from players, with its page.')}</p>}
    </>
  );

  return (
    <div className="atlas-edit">
      <h2>{land.name}</h2>
      {land.error && <p className="studio-error" role="alert">{t(land.error)}</p>}
      <p className="atlas-hint" role="status">
        {land.asking
          ? t('The AI is reading the wiki… it takes about half a minute.')
          : playersView
            ? t('This is what players will see.')
            : t('Drag a place. Click land or a road to choose it, then drag its points. Nothing is saved until you say so.')}
      </p>
      <div className="atlas-actions">
        <button type="button" disabled={off || isEmpty(g)} onClick={onSave}>{busy ? t('Saving…') : t('Save in the Atlas')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => (isChanged(land) || land.asking ? setClosing(true) : region.close())}>{t('Close')}</button>
      </div>
      {closing && (
        <div className="atlas-chosen">
          <span>{t('Close without saving? Your changes to the land are lost.')}</span>
          <button type="button" disabled={busy} onClick={region.close}>{t('Close')}</button>
          <button type="button" className="secondary" onClick={() => setClosing(false)}>{t('Go on')}</button>
        </div>
      )}
      <label className="atlas-check">
        <input type="checkbox" checked={playersView} disabled={off} onChange={e => onPlayersView(e.target.checked)} />
        {t('As players see it')}
      </label>

      <div className="land-tools" inert={off || playersView}>
        <div className="atlas-actions">
          <button type="button" className="secondary" disabled={!land.history.past.length} onClick={() => step(undo)}>{t('Undo')}</button>
          <button type="button" className="secondary" disabled={!land.history.future.length} onClick={() => step(redo)}>{t('Redo')}</button>
          <button type="button" className="secondary" title={t('Same land, other trees and coastlines')} onClick={() => onChange({ ...g, seed: newSeed() })}>{t('Other details')}</button>
        </div>
        <GenerateAgain current={{ map: 'region', geography: g }} changed={isChanged(land) && land.history.past.length > 0} whats={['region']} onGenerated={m => m.map === 'region' && onChange(m.geography)} />

        <h3>{t('Ask the AI')}</h3>
        {isEmpty(g) ? (
          <button type="button" onClick={() => region.ask(land, null)}>{t('Draw it from the wiki')}</button>
        ) : (
          <>
            <textarea value={wish} maxLength={2000} rows={2} onChange={e => setWish(e.target.value)} placeholder={t('Tell it what to change: the wood reaches the coast…')} aria-label={t('What the AI should change')} />
            <div className="atlas-actions">
              <button type="button" className="secondary" disabled={!wish.trim()} onClick={async () => {
                if (await region.ask(land, wish)) setWish('');
              }}>{t('Change it')}</button>
              {land.place !== null && <button type="button" className="secondary" title={t('Fit this map to its page: unnamed places get their pages, missing places are added, nothing is named that the wiki doesn\'t name')} onClick={() => region.ask(land, null, true)}>{t('Make it match the wiki')}</button>}
              <button type="button" className="secondary" disabled={!missing.length} title={t('Only places not on the map yet. The others stay where they are.')} onClick={() => region.ask(land, null)}>{t('Add what is new')}</button>
            </div>
          </>
        )}
        {land.notes.length > 0 && (
          <details>
            <summary>{t.x('Left out by the AI or the app ({n})', { n: land.notes.length })}</summary>
            <ul className="land-notes">{land.notes.map((note, i) => <li key={i}>{t(note)}</li>)}</ul>
          </details>
        )}

        <h3>{t('Places')}</h3>
        <ul className="atlas-pages land-list">
          {g.places.map((p: Place) => row(placeKey(p), nameOf(placeKey(p)), t(p.mark === 'none' ? 'name only' : word(p.mark)), p, (
            <>
              <Choice label={t('Drawn as')} value={p.mark} options={MARKS} name={m => t(m === 'none' ? 'nothing, only its name' : word(m))} onChange={mark => onChange(setPlace(g, placeKey(p), { mark: mark as Place['mark'] }))} />
              {p.page === null && p.id && missing.length > 0 && (
                <label>
                  {t('Give it a page')}
                  <select value="" onChange={e => {
                    if (!e.target.value) return;
                    onChange(givePage(g, p.id!, e.target.value));
                    onSelect(e.target.value);
                  }}>
                    <option value="">{t('Choose a page of the wiki…')}</option>
                    {missing.map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
                  </select>
                </label>
              )}
              {p.page === null && <p className="atlas-hint">{t('No page: players always see it, with no name.')}</p>}
            </>
          ), wet.has(placeKey(p)) ? 'in the water' : undefined))}
        </ul>
        {missing.length > 0 && (
          <label>
            {t('Add a place')}
            <select value="" onChange={e => {
              const page = missing.find(m => slugOf(m.relativePath) === e.target.value);
              if (!page) return;
              onChange(addPlace(g, e.target.value, page.frontmatter.type));
              onSelect(e.target.value);
            }}>
              <option value="">{t('Choose it, then drag it from the middle…')}</option>
              {missing.map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
            </select>
          </label>
        )}

        <button type="button" className="secondary" disabled={g.places.length >= 100} title={t('A village, an inn or a ruin the wiki doesn\'t name: give it a page later')} onClick={() => {
          const next = addAnonymousPlace(g, 'village');
          onChange(next);
          onSelect(placeKey(next.places[next.places.length - 1]));
        }}>{t('+ Place without a page')}</button>

        <h3>{t('Land and water')}</h3>
        <ul className="atlas-pages land-list">
          {g.areas.map(a => row(a.id, a.page ? titleOf(a.page) : title(t(word(a.kind))), t(word(a.kind)), a, (
            <>
              <Choice label={t('Kind')} value={a.kind} options={AREA_KINDS} onChange={kind => onChange(setArea(g, a.id, { kind: kind as Area['kind'] }))} />
              {owner(a, page => onChange(setArea(g, a.id, { page })))}
              {g.areas.length > 1 && <button type="button" className="secondary" onClick={() => onChange(toFront(g, a.id))}>{t('Bring to front')}</button>}
            </>
          )))}
        </ul>
        <button type="button" className="secondary" onClick={() => {
          const next = addArea(g);
          onChange(next);
          onSelect(next.areas[next.areas.length - 1].id);
        }}>{t('+ Land or water')}</button>

        <h3>{t('Roads and rivers')}</h3>
        <ul className="atlas-pages land-list">
          {g.lines.map(l => row(l.id, lineName(l), t(word(l.kind)), l, (
            <>
              <Choice label={t('Kind')} value={l.kind} options={LINE_KINDS} onChange={kind => onChange(setLine(g, l.id, { kind: kind as Line['kind'] }))} />
              {(['from', 'to'] as const).map(end => (
                <Choice key={end} label={end === 'from' ? t('From') : t('To')} value={l[end] ?? ''} options={['', ...g.places.map(placeKey)]} name={p => (p ? nameOf(p) : t('No place'))} onChange={p => onChange(setEnd(g, l.id, end, p || null))} />
              ))}
              {owner(l, page => onChange(setLine(g, l.id, { page })))}
            </>
          )))}
        </ul>
        <div className="atlas-actions">
          {LINE_KINDS.map(kind => (
            <button key={kind} type="button" className="secondary" onClick={() => {
              const next = addLine(g, kind);
              onChange(next);
              onSelect(next.lines[next.lines.length - 1].id);
            }}>+ {title(t(word(kind)))}</button>
          ))}
        </div>

        <h3>{t('The rest of the land')}</h3>
        <Choice label={t('Ground')} value={g.ground} options={GROUNDS} onChange={ground => onChange({ ...g, ground: ground as Geography['ground'] })} />
        <p className="atlas-hint">{t.x('The map is about {km} km wide.', { km: Math.round(g.km) })}</p>
      </div>
    </div>
  );
}
