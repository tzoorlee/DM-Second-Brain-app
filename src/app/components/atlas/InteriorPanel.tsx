'use client';

import { useMemo, useState } from 'react';
import { interiorWarnings } from '../../utils/interior/draw';
import { BUILDING_SIZES, BUILDINGS, CRAFTS, InteriorPlan, Level, LEVEL_NAMES, LEVELS, MAX_INTERIOR, Room, ROOM_KINDS, ROOM_SIZES } from '../../utils/interior/plan';
import type { EntitySummary } from '../../utils/search';
import { newSeed } from '../../utils/watabou';
import { GenerateAgain } from './GeneratePanel';
import { slugOf } from './geometry';
import { addFloor, addRoom, removeFloor, removeRoom, setBuilding, setFloor, setRoom } from './interior-edit';
import { redo, undo } from './region-edit';
import { InteriorTools, isInteriorChanged, OpenInterior } from './useInterior';

interface InteriorPanelProps {
  inside: OpenInterior;
  tools: InteriorTools;
  // The places inside the building: a room may be one of them
  places: EntitySummary[];
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  selected: string | null;
  busy: boolean;
  playersView: boolean;
  onSelect: (key: string | null) => void;
  onChange: (next: InteriorPlan) => void;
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

// The building's floors and rooms, with the AI's reasons, and the editor's tools
export default function InteriorPanel({ inside, tools, places, titleOf, isHidden, selected, busy, playersView, onSelect, onChange, onPlayersView, onSave }: InteriorPanelProps) {
  const [wish, setWish] = useState('');
  const [closing, setClosing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const p = inside.history.now;
  const cramped = useMemo(() => new Set(interiorWarnings(p).map(w => w.id)), [p]);
  const off = inside.asking || busy;
  const floor = p.floors.find(f => f.id === inside.floor) ?? p.floors.find(f => f.level === 'ground')!;
  const used = new Set(p.floors.flatMap(f => f.rooms.flatMap(r => (r.page ? [r.page] : []))));
  const step = (to: typeof undo) => tools.update(inside.key, c => ({ history: to(c.history) }));
  const toFloor = (id: string) => tools.update(inside.key, () => ({ floor: id }));
  const missingLevels = LEVELS.filter(l => !p.floors.some(f => f.level === l));

  const row = (r: Room) => (
    <li key={r.id}>
      <button type="button" className="secondary" aria-pressed={selected === r.id} onClick={() => onSelect(selected === r.id ? null : r.id)}>
        <span>{r.page ? titleOf(r.page) : r.name || word(r.kind)}</span>
        <small>{cramped.has(r.id) ? '⚠ too small: too many rooms for this floor' : `${word(r.kind)}, ${r.size}${r.secret ? ', secret' : ''}${r.guess ? ' · guess' : ''}`}</small>
      </button>
      {selected === r.id && (
        <div className="land-details">
          {r.reason && <p className="atlas-hint">{r.reason}</p>}
          <label>
            Name
            <input value={r.name} maxLength={MAX_INTERIOR.name} onChange={e => onChange(setRoom(p, r.id, { name: e.target.value }))} />
          </label>
          <label className="atlas-check">
            <input type="checkbox" checked={r.known} onChange={e => onChange(setRoom(p, r.id, { known: e.target.checked }))} />
            Players know its name
          </label>
          <Choice label="Kind" value={r.kind} options={ROOM_KINDS} onChange={kind => onChange(setRoom(p, r.id, { kind: kind as Room['kind'] }))} />
          <Choice label="Size" value={r.size} options={ROOM_SIZES} onChange={size => onChange(setRoom(p, r.id, { size: size as Room['size'] }))} />
          <label className="atlas-check">
            <input type="checkbox" checked={r.secret} onChange={e => onChange(setRoom(p, r.id, { secret: e.target.checked }))} />
            Secret: reached by a secret door, not in the players&apos; picture
          </label>
          <label>
            Its page
            <select value={r.page ?? ''} onChange={e => onChange(setRoom(p, r.id, { page: e.target.value || null }))}>
              <option value="">None</option>
              {places
                .filter(e => slugOf(e.relativePath) !== inside.place && (slugOf(e.relativePath) === r.page || !used.has(slugOf(e.relativePath))))
                .map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
            </select>
          </label>
          {r.page && isHidden(r.page) && <p className="atlas-hint">Hidden from players: no pin for them.</p>}
          {floor.rooms.length > 1 && (
            <button type="button" className="secondary" onClick={() => {
              onSelect(null);
              onChange(removeRoom(p, r.id));
            }}>Remove</button>
          )}
        </div>
      )}
    </li>
  );

  return (
    <div className="atlas-edit">
      <h2>{inside.name}</h2>
      {inside.error && <p className="studio-error" role="alert">{inside.error}</p>}
      {inside.notBuilding && (
        <div className="atlas-chosen">
          <span>{inside.notBuilding}</span>
          <button type="button" className="secondary" onClick={() => tools.update(inside.key, () => ({ notBuilding: null }))}>Start by hand</button>
        </div>
      )}
      <p className="atlas-hint" role="status">
        {inside.asking
          ? 'The AI is reading the wiki… it takes about a minute.'
          : playersView
            ? 'This is what players will see: no secret rooms or floors, and only the names they know.'
            : 'Drag a room’s name: the walls follow. Nothing is saved until you say so.'}
      </p>
      {replacing ? (
        <div className="atlas-chosen">
          <span>Replace the picture of “{inside.name}” with this building? Pins of the rooms with a page move to them; the others stay where they are, to check.</span>
          <button type="button" disabled={off} onClick={() => {
            setReplacing(false);
            onSave();
          }}>Replace</button>
          <button type="button" className="secondary" onClick={() => setReplacing(false)}>Cancel</button>
        </div>
      ) : (
        <div className="atlas-actions">
          <button type="button" disabled={off} onClick={() => (inside.replaces ? setReplacing(true) : onSave())}>{busy ? 'Saving…' : 'Save in the Atlas'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => (isInteriorChanged(inside) || inside.asking ? setClosing(true) : tools.close())}>Close</button>
        </div>
      )}
      {closing && (
        <div className="atlas-chosen">
          <span>Close without saving? Your changes to the building are lost.</span>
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
          <button type="button" className="secondary" disabled={!inside.history.past.length} onClick={() => step(undo)}>Undo</button>
          <button type="button" className="secondary" disabled={!inside.history.future.length} onClick={() => step(redo)}>Redo</button>
          <button type="button" className="secondary" title="Same rooms, other furniture and shapes" onClick={() => onChange(setBuilding(p, { seed: newSeed() }))}>Other details</button>
        </div>
        <GenerateAgain current={{ map: 'building', plan: p }} changed={isInteriorChanged(inside) && inside.history.past.length > 0} whats={['building']} onGenerated={m => m.map === 'building' && onChange(m.plan)} />

        {inside.place !== null ? (
          <>
          <h3>Ask the AI</h3>
          <textarea value={wish} maxLength={2000} rows={2} onChange={e => setWish(e.target.value)} placeholder="Tell it what to change: a stable behind…" aria-label="What the AI should change" />
          <div className="atlas-actions">
            <button type="button" className="secondary" disabled={!wish.trim()} onClick={async () => {
              if (await tools.ask(inside, wish)) setWish('');
            }}>Change it</button>
            <button type="button" className="secondary" title="Fit this map to its page: unnamed places get their pages, missing places are added, nothing is named that the wiki doesn't name" onClick={() => tools.ask(inside, null, false, true)}>Make it match the wiki</button>
            <button type="button" className="secondary" title="A new building from the wiki, in place of this one" onClick={() => tools.ask(inside, null, true)}>Start again from the wiki</button>
          </div>
          </>
        ) : (
          <p className="atlas-hint">This map has no page: give it one under “This map” to ask the AI.</p>
        )}
        {inside.notes.length > 0 && (
          <details>
            <summary>Left out by the AI or the app ({inside.notes.length})</summary>
            <ul className="land-notes">{inside.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
          </details>
        )}

        <h3>{LEVEL_NAMES[floor.level]}</h3>
        <ul className="atlas-pages land-list">{floor.rooms.map(row)}</ul>
        {floor.rooms.length < MAX_INTERIOR.rooms && (
          <label>
            Add a room
            <select value="" onChange={e => {
              const next = addRoom(p, floor.id, e.target.value as Room['kind']);
              onChange(next);
              onSelect(next.floors.find(f => f.id === floor.id)!.rooms.at(-1)!.id);
            }}>
              <option value="">Choose it, then drag it from the middle…</option>
              {ROOM_KINDS.map(k => <option key={k} value={k}>{word(k)}</option>)}
            </select>
          </label>
        )}
        {floor.level !== 'ground' && (
          <>
            <label className="atlas-check">
              <input type="checkbox" checked={floor.secret} onChange={e => onChange(setFloor(p, floor.id, e.target.checked))} />
              Secret floor: reached by a trapdoor, not in the players&apos; picture
            </label>
            <button type="button" className="secondary" onClick={() => {
              onSelect(null);
              toFloor(p.floors.find(f => f.level === 'ground')!.id);
              onChange(removeFloor(p, floor.id));
            }}>Remove this floor</button>
          </>
        )}

        <h3>The whole building</h3>
        <Choice label="Kind" value={p.kind} options={BUILDINGS} onChange={kind => onChange(setBuilding(p, { kind: kind as InteriorPlan['kind'] }))} />
        {p.kind === 'workshop' && <Choice label="Craft" value={p.craft ?? 'other'} options={CRAFTS} onChange={craft => onChange(setBuilding(p, { craft: craft as InteriorPlan['craft'] }))} />}
        <Choice label="Size" value={p.size} options={BUILDING_SIZES} onChange={size => onChange(setBuilding(p, { size: size as InteriorPlan['size'] }))} />
        {missingLevels.length > 0 && p.floors.length < MAX_INTERIOR.floors && (
          <label>
            Add a floor
            <select value="" onChange={e => {
              const level = e.target.value as Level;
              const next = addFloor(p, level);
              onChange(next);
              const added = next.floors.find(f => f.level === level);
              if (added) toFloor(added.id);
            }}>
              <option value="">Choose it…</option>
              {missingLevels.map(l => <option key={l} value={l}>{LEVEL_NAMES[l]}</option>)}
            </select>
          </label>
        )}
        <p className="atlas-hint">
          <a href="/atlas/symbols" target="_blank" rel="noreferrer">See every symbol</a>
        </p>
      </div>
    </div>
  );
}
