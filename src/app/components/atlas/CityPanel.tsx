'use client';

import { useMemo, useState } from 'react';
import { cityWarnings } from '../../utils/city/draw';
import { CityPlace, CityPlan, District, DISTRICT_KINDS, Gate, LANDMARKS, SIZES, Surrounding, SURROUNDINGS, WATER } from '../../utils/city/plan';
import type { EntitySummary } from '../../utils/search';
import { newSeed } from '../../utils/watabou';
import { addAnonymousCityPlace, addCityPlace, addDistrict, addGate, addSquare, addSurrounding, giveCityPage, removeItem, setCastle, setItem, setMoat } from './city-edit';
import { GenerateAgain } from './GeneratePanel';
import { slugOf } from './geometry';
import { noPage, redo, undo } from './region-edit';
import { placeKey } from '../../utils/region/geography';
import { CityTools, isCityChanged, OpenCity } from './useCity';

interface CityPanelProps {
  city: OpenCity;
  tools: CityTools;
  // The places inside the city
  places: EntitySummary[];
  // Every place of the wiki: the land around may have a page
  lands: EntitySummary[];
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  selected: string | null;
  busy: boolean;
  playersView: boolean;
  onSelect: (key: string | null) => void;
  onChange: (next: CityPlan) => void;
  onPlayersView: (on: boolean) => void;
  onSave: () => void;
}

const word = (kind: string) => kind.replace('-', ' ');

function Choice({ label, value, options, name = word, onChange }: { label: string; value: string; options: readonly string[]; name?: (option: string) => string; onChange: (value: string) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o} value={o}>{name(o)}</option>)}
      </select>
    </label>
  );
}

const SIDES: Record<string, number> = { east: 0, 'north-east': 45, north: 90, 'north-west': 135, west: 180, 'south-west': 225, south: 270, 'south-east': 315 };
const sideOf = (angle: number) => Object.entries(SIDES).reduce((best, [side, a]) => (Math.abs(((angle - a + 540) % 360) - 180) < Math.abs(((angle - SIDES[best] + 540) % 360) - 180) ? side : best), 'east');

// What the city is built around, with the AI's reasons, and the editor's tools
export default function CityPanel({ city, tools, places, lands, titleOf, isHidden, selected, busy, playersView, onSelect, onChange, onPlayersView, onSave }: CityPanelProps) {
  const [wish, setWish] = useState('');
  const [closing, setClosing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const p = city.history.now;
  const warnings = useMemo(() => new Map(cityWarnings(p).map(w => [w.id, w.problem === 'water' ? 'in the water' : w.problem === 'dry' ? 'no water near' : 'outside the walls'])), [p]);
  const off = city.asking || busy;
  const onMap = (page: string) => p.places.some(q => q.page === page) || p.surroundings.some(l => l.page === page);
  const missing = places.filter(e => slugOf(e.relativePath) !== city.place && !onMap(slugOf(e.relativePath)));
  const village = p.size === 'village';
  const castle = p.size === 'castle';
  const step = (to: typeof undo) => tools.update(city.key, c => ({ history: to(c.history) }));

  const row = (key: string, name: string, kind: string, item: { guess: boolean; reason: string }, details: React.ReactNode, warning?: string) => (
    <li key={key}>
      <button type="button" className="secondary" aria-pressed={selected === key} onClick={() => onSelect(selected === key ? null : key)}>
        <span>{name}</span>
        <small>{warning ? `⚠ ${warning}` : item.guess ? `${word(kind)} · guess` : word(kind)}</small>
      </button>
      {selected === key && (
        <div className="land-details">
          {item.reason && <p className="atlas-hint">{item.reason}</p>}
          {details}
          {!(p.squares.length === 1 && key === p.squares[0].id) && (
            <button type="button" className="secondary" onClick={() => {
              onSelect(null);
              onChange(removeItem(p, key));
            }}>Remove</button>
          )}
        </div>
      )}
    </li>
  );

  // A name players hear only once the DM says so
  const named = (item: District | Gate) => (
    <>
      <label>
        Name
        <input value={item.name} maxLength={60} onChange={e => onChange(setItem(p, item.id, { name: e.target.value }))} />
      </label>
      <label className="atlas-check">
        <input type="checkbox" checked={item.known} onChange={e => onChange(setItem(p, item.id, { known: e.target.checked }))} />
        Known to players
      </label>
    </>
  );

  const add = (next: CityPlan, id: string) => {
    onChange(next);
    onSelect(id);
  };

  return (
    <div className="atlas-edit">
      <h2>{city.name}</h2>
      {city.error && <p className="studio-error" role="alert">{city.error}</p>}
      <p className="atlas-hint" role="status">
        {city.asking
          ? 'The AI is reading the wiki… it takes about a minute.'
          : playersView
            ? 'This is what players will see: no hidden places, and only the names they know.'
            : castle
              ? 'Drag a gate or a building: the wall and the courtyard are built around them. Nothing is saved until you say so.'
              : 'Drag the square, a district’s name, a gate or a place: the city is built around them. Nothing is saved until you say so.'}
      </p>
      {replacing ? (
        <div className="atlas-chosen">
          <span>Replace the picture of “{city.name}” with this city? Pins of the places on it move to their buildings; the others stay where they are, to check.</span>
          <button type="button" disabled={off} onClick={() => {
            setReplacing(false);
            onSave();
          }}>Replace</button>
          <button type="button" className="secondary" onClick={() => setReplacing(false)}>Cancel</button>
        </div>
      ) : (
        <div className="atlas-actions">
          <button type="button" disabled={off} onClick={() => (city.replaces ? setReplacing(true) : onSave())}>{busy ? 'Saving…' : 'Save in the Atlas'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => (isCityChanged(city) || city.asking ? setClosing(true) : tools.close())}>Close</button>
        </div>
      )}
      {closing && (
        <div className="atlas-chosen">
          <span>Close without saving? Your changes to the city are lost.</span>
          <button type="button" disabled={busy} onClick={tools.close}>Close</button>
          <button type="button" className="secondary" onClick={() => setClosing(false)}>Go on</button>
        </div>
      )}
      <label className="atlas-check">
        <input type="checkbox" checked={playersView} disabled={off} onChange={e => onPlayersView(e.target.checked)} />
        As players see it
      </label>

      <div className="land-tools" inert={off || playersView}>
        <div className="atlas-actions">
          <button type="button" className="secondary" disabled={!city.history.past.length} onClick={() => step(undo)}>Undo</button>
          <button type="button" className="secondary" disabled={!city.history.future.length} onClick={() => step(redo)}>Redo</button>
          <button type="button" className="secondary" title="Same city, other streets and houses" onClick={() => onChange({ ...p, seed: newSeed() })}>Other details</button>
        </div>
        <GenerateAgain current={{ map: 'city', plan: p }} changed={isCityChanged(city) && city.history.past.length > 0} whats={['village', 'city', 'castle']} onGenerated={m => m.map === 'city' && onChange(m.plan)} />

        {city.place !== null ? (
          <>
          <h3>Ask the AI</h3>
          <textarea value={wish} maxLength={2000} rows={2} onChange={e => setWish(e.target.value)} placeholder="Tell it what to change: a harbour to the east…" aria-label="What the AI should change" />
          <div className="atlas-actions">
            <button type="button" className="secondary" disabled={!wish.trim()} onClick={async () => {
              if (await tools.ask(city, wish)) setWish('');
            }}>Change it</button>
            <button type="button" className="secondary" title="Fit this map to its page: unnamed places get their pages, missing places are added, nothing is named that the wiki doesn't name" onClick={() => tools.ask(city, null, false, false, true)}>Make it match the wiki</button>
            <button type="button" className="secondary" disabled={!missing.length} title="Only places not on the map yet. The others stay where they are." onClick={() => tools.ask(city, null)}>Add what is new</button>
            <button type="button" className="secondary" title="A new city from the wiki, in place of this one" onClick={() => tools.ask(city, null, true)}>Start again from the wiki</button>
          </div>
          </>
        ) : (
          <p className="atlas-hint">This map has no page: give it one under “This map” to ask the AI.</p>
        )}
        {city.notes.length > 0 && (
          <details>
            <summary>Left out by the AI or the app ({city.notes.length})</summary>
            <ul className="land-notes">{city.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
          </details>
        )}

        <h3>Places</h3>
        <ul className="atlas-pages land-list">
          {p.places.map((q: CityPlace) => row(placeKey(q), q.page ? titleOf(q.page) : noPage(q.landmark), q.landmark === 'none' ? 'pin only' : q.landmark, q, (
            <>
              <Choice label="Drawn as" value={q.landmark} options={LANDMARKS} name={m => (m === 'none' ? 'nothing, only its pin' : m.replace('-', ' '))} onChange={landmark => onChange(setItem(p, placeKey(q), { landmark: landmark as CityPlace['landmark'] }))} />
              {q.page === null && q.id && missing.length > 0 && (
                <label>
                  Give it a page
                  <select value="" onChange={e => {
                    if (!e.target.value) return;
                    onChange(giveCityPage(p, q.id!, e.target.value));
                    onSelect(e.target.value);
                  }}>
                    <option value="">Choose a page of the wiki…</option>
                    {missing.map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
                  </select>
                </label>
              )}
              {q.page === null && <p className="atlas-hint">No page: players always see it.</p>}
              {q.page !== null && isHidden(q.page) && <p className="atlas-hint">{castle ? 'Hidden from players: their picture has no building here.' : 'Hidden from players: their picture has ordinary houses here.'}</p>}
              {castle && (q.landmark === 'keep' || q.landmark === 'tower') && <p className="atlas-hint">To draw its inside, open its own page.</p>}
            </>
          ), warnings.get(placeKey(q))))}
        </ul>
        {castle && !p.places.some(q => q.landmark === 'keep') && <p className="atlas-hint">The keep has no page: add one located in this castle to draw its inside.</p>}
        <p className="atlas-hint">
          <a href="/atlas/symbols" target="_blank" rel="noreferrer">See every symbol</a>
        </p>
        {missing.length > 0 && (
          <label>
            Add a place
            <select value="" onChange={e => {
              const page = missing.find(m => slugOf(m.relativePath) === e.target.value);
              if (page) add(addCityPlace(p, e.target.value, page.frontmatter.type), e.target.value);
            }}>
              <option value="">Choose it, then drag it from the middle…</option>
              {missing.map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
            </select>
          </label>
        )}

        <button type="button" className="secondary" disabled={p.places.length >= 100} title="A temple, an inn or a house the wiki doesn't name: give it a page later" onClick={() => {
          const next = addAnonymousCityPlace(p, castle ? 'hall' : 'house');
          add(next, placeKey(next.places[next.places.length - 1]));
        }}>+ Place without a page</button>

        <h3>Around</h3>
        <ul className="atlas-pages land-list">
          {p.surroundings.map((l: Surrounding) => row(l.id, l.page ? titleOf(l.page) : word(l.kind), `${l.kind}, ${l.size}`, l, (
            <>
              <Choice label="Kind" value={l.kind} options={SURROUNDINGS} onChange={kind => onChange(setItem(p, l.id, { kind: kind as Surrounding['kind'] }))} />
              <Choice label="Size" value={l.size} options={['small', 'large']} onChange={size => onChange(setItem(p, l.id, { size: size as Surrounding['size'] }))} />
              <label>
                Its page
                <select value={l.page ?? ''} onChange={e => onChange(setItem(p, l.id, { page: e.target.value || null }))}>
                  <option value="">None</option>
                  {lands
                    .filter(e => slugOf(e.relativePath) !== city.place && (slugOf(e.relativePath) === l.page || !onMap(slugOf(e.relativePath))))
                    .map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
                </select>
              </label>
              {l.page && isHidden(l.page) && <p className="atlas-hint">Hidden from players: their picture has plain land here.</p>}
            </>
          ), warnings.get(l.id)))}
        </ul>
        <label>
          Add land around
          <select value="" onChange={e => {
            const next = addSurrounding(p, e.target.value as Surrounding['kind']);
            if (next !== p) add(next, next.surroundings[next.surroundings.length - 1].id);
          }}>
            <option value="">Choose it, then drag it…</option>
            {SURROUNDINGS.map(k => <option key={k} value={k}>{word(k)}</option>)}
          </select>
        </label>

        {!castle && (
        <>
        <h3>{village ? 'Districts (a village needs none)' : 'Districts'}</h3>
        <ul className="atlas-pages land-list">
          {p.districts.map(d => row(d.id, d.name || 'A district', d.outside ? `${d.kind}, outside` : d.kind, d, (
            <>
              {named(d)}
              <Choice label="Kind" value={d.kind} options={DISTRICT_KINDS} onChange={kind => onChange(setItem(p, d.id, { kind: kind as District['kind'] }))} />
              <label className="atlas-check">
                <input type="checkbox" checked={d.outside} onChange={e => onChange(setItem(p, d.id, { outside: e.target.checked }))} />
                Outside the walls
              </label>
            </>
          )))}
        </ul>
        <button type="button" className="secondary" onClick={() => {
          const next = addDistrict(p);
          add(next, next.districts[next.districts.length - 1].id);
        }}>+ District</button>
        </>
        )}

        <h3>{village ? 'Roads in and the open space' : castle ? 'Gates and the courtyard' : 'Gates and squares'}</h3>
        <ul className="atlas-pages land-list">
          {p.gates.map(g => row(g.id, g.name || (village ? 'A road in' : 'A gate'), village ? 'road in' : 'gate', g, (
            <>
              {named(g)}
              {g.road && <p className="atlas-hint">On the road of {titleOf(g.road)}.</p>}
            </>
          )))}
          {p.squares.map((s, i) => row(s.id, i ? `Square ${i + 1}` : village ? 'The open space' : castle ? 'The courtyard' : 'Main square', 'square', s, null))}
        </ul>
        <div className="atlas-actions">
          <button type="button" className="secondary" onClick={() => {
            const next = addGate(p);
            add(next, next.gates[next.gates.length - 1].id);
          }}>{village ? '+ Road in' : '+ Gate'}</button>
          {!castle && (
            <button type="button" className="secondary" onClick={() => {
              const next = addSquare(p);
              add(next, next.squares[next.squares.length - 1].id);
            }}>+ Square</button>
          )}
        </div>

        <h3>{castle ? 'The whole castle' : 'The whole city'}</h3>
        <Choice label="Size" value={p.size} options={SIZES} onChange={size => onChange(size === 'castle' || castle ? setCastle({ ...p, size: size as CityPlan['size'] }, size === 'castle') : { ...p, size: size as CityPlan['size'] })} />
        {castle ? (
          <label className="atlas-check">
            <input type="checkbox" checked={p.moat === true} onChange={e => onChange(setMoat(p, e.target.checked))} />
            Moat
          </label>
        ) : (
          <label className="atlas-check">
            <input type="checkbox" checked={p.walls} onChange={e => onChange({ ...p, walls: e.target.checked })} />
            Walls
          </label>
        )}
        <Choice label="Water" value={p.water.kind} options={WATER} onChange={kind => onChange({ ...p, water: { ...p.water, kind: kind as CityPlan['water']['kind'] } })} />
        {p.water.kind !== 'none' && (
          <>
            <Choice
              label={p.water.kind === 'river' ? 'The river comes from the' : 'The sea is to the'}
              value={sideOf(p.water.angle)}
              options={Object.keys(SIDES)}
              onChange={side => onChange({ ...p, water: { ...p.water, angle: SIDES[side] } })}
            />
            {p.water.kind === 'coast' && (
              <label className="atlas-check">
                <input type="checkbox" checked={p.water.river === true} onChange={e => onChange({ ...p, water: { kind: 'coast', angle: p.water.angle, harbour: p.water.harbour, ...(e.target.checked ? { river: true } : {}) } })} />
                A river flows into it
              </label>
            )}
            {p.water.kind === 'coast' && p.size !== 'village' && (
              <label className="atlas-check">
                <input type="checkbox" checked={p.water.harbour} onChange={e => onChange({ ...p, water: { ...p.water, harbour: e.target.checked } })} />
                Harbour
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
}
