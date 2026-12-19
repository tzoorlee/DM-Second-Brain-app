'use client';

import { useMemo, useState } from 'react';
import { dungeonWarnings } from '../../utils/dungeon/check';
import { dungeonWarningsDrawn } from '../../utils/dungeon/draw';
import { DOWN_WAYS, DUNGEON_ROOMS, DUNGEON_SIZES, DUNGEON_STYLES, DungeonPlan, DungeonRoom, levelName, MAX_DUNGEON, roomsOf, THEMES_OF, WAY_KINDS, WayKind, wayName } from '../../utils/dungeon/plan';
import { ROOM_SIZES } from '../../utils/interior/plan';
import type { EntitySummary } from '../../utils/search';
import { newSeed } from '../../utils/watabou';
import { addLevel, addRoom, addSection, addWay, removeLevel, removeRoom, removeSection, removeWay, renameSection, setDungeon, setLevel, setRoom, setStyle, setWay } from './dungeon-edit';
import { GenerateAgain } from './GeneratePanel';
import { slugOf } from './geometry';
import { redo, undo } from './region-edit';
import { DungeonTools, isDungeonChanged, OpenDungeon } from './useDungeon';
import { useT } from '../../i18n/lang';

interface DungeonPanelProps {
  open: OpenDungeon;
  tools: DungeonTools;
  // The places inside the dungeon: a room may be one of them
  places: EntitySummary[];
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  selected: string | null;
  busy: boolean;
  playersView: boolean;
  onSelect: (key: string | null) => void;
  onChange: (next: DungeonPlan) => void;
  onPlayersView: (on: boolean) => void;
  onSave: () => void;
}

const word = (kind: string) => kind.replace(/-/g, ' ');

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

const PROBLEMS = { unreached: '⚠ no way leads here', 'same-name': '⚠ another room has this name: the page lines show for both', cramped: '⚠ no room for it here: too many rooms on this level', moved: '⚠ secret: put where there was room, away from its point' };

// The dungeon's levels, sections, rooms and ways, with the AI's reasons, and the editor's tools
export default function DungeonPanel({ open, tools, places, titleOf, isHidden, selected, busy, playersView, onSelect, onChange, onPlayersView, onSave }: DungeonPanelProps) {
  const t = useT();
  const [wish, setWish] = useState('');
  const [closing, setClosing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [wayTo, setWayTo] = useState('');
  const p = open.history.now;
  const warnings = useMemo(() => {
    const out = new Map<string, string>();
    for (const w of [...dungeonWarnings(p), ...dungeonWarningsDrawn(p)]) if (!out.has(w.id)) out.set(w.id, PROBLEMS[w.problem]);
    return out;
  }, [p]);
  const off = open.asking || busy;
  const level = p.levels.find(l => l.id === open.level) ?? p.levels[0];
  const levelIndex = p.levels.indexOf(level);
  const rooms = roomsOf(p);
  const used = new Set(rooms.flatMap(r => (r.page ? [r.page] : [])));
  const step = (to: typeof undo) => tools.update(open.key, c => ({ history: to(c.history) }));
  const toLevel = (id: string) => tools.update(open.key, () => ({ level: id }));
  const nameOf = (id: string) => {
    const r = rooms.find(q => q.id === id);
    return r ? r.name || t(word(r.kind)) : id;
  };

  const ways = (r: DungeonRoom) => {
    const mine = p.ways.filter(w => w.from === r.id || w.to === r.id);
    const at = p.levels.findIndex(l => l.sections.some(s => s.rooms.some(q => q.id === r.id)));
    const others = rooms.filter(q => q.id !== r.id && Math.abs(p.levels.findIndex(l => l.id === q.level) - at) <= 1);
    const target = others.find(q => q.id === wayTo);
    const kinds: readonly WayKind[] = target ? (target.level === rooms.find(q => q.id === r.id)!.level ? ['door', 'corridor'] : DOWN_WAYS) : WAY_KINDS;
    return (
      <>
        <h4>{t('Ways')}</h4>
        <ul className="land-notes">
          {mine.map(w => (
            <li key={w.id}>
              {t.x('to {name}', { name: nameOf(w.from === r.id ? w.to : w.from) })}{' '}
              <select aria-label={t('Kind of way')} value={w.kind} onChange={e => onChange(setWay(p, w.id, { kind: e.target.value as WayKind }))}>
                {(DOWN_WAYS.includes(w.kind) ? DOWN_WAYS : (['door', 'corridor'] as WayKind[])).map(k => <option key={k} value={k}>{t(wayName(p.style, k))}</option>)}
              </select>{' '}
              <label className="atlas-check">
                <input type="checkbox" checked={w.secret} onChange={e => onChange(setWay(p, w.id, { secret: e.target.checked }))} />
                {t('secret')}
              </label>{' '}
              <button type="button" className="secondary" onClick={() => onChange(removeWay(p, w.id))}>{t('Remove')}</button>
            </li>
          ))}
        </ul>
        {others.length > 0 && p.ways.length < MAX_DUNGEON.ways && (
          <div className="atlas-actions">
            <select aria-label={t('A way to')} value={wayTo} onChange={e => setWayTo(e.target.value)}>
              <option value="">{t('A way to…')}</option>
              {others.map(q => <option key={q.id} value={q.id}>{q.name || t(word(q.kind))}{q.level !== level.id ? ` (${t(levelName(p.levels.findIndex(l => l.id === q.level)))})` : ''}</option>)}
            </select>
            {target &&
              kinds.map(k => (
                <button key={k} type="button" className="secondary" onClick={() => {
                  onChange(addWay(p, r.id, target.id, k));
                  setWayTo('');
                }}>{t(wayName(p.style, k))}</button>
              ))}
          </div>
        )}
      </>
    );
  };

  const row = (r: DungeonRoom, sections: { id: string; name: string }[]) => (
    <li key={r.id}>
      <button type="button" className="secondary" aria-pressed={selected === r.id} onClick={() => onSelect(selected === r.id ? null : r.id)}>
        <span>{r.page ? titleOf(r.page) : r.name || t(word(r.kind))}</span>
        <small>{warnings.has(r.id) ? t(warnings.get(r.id)!) : `${t(word(r.kind))}, ${t(`${r.size}##detail`)}${r.entrance && r.kind !== 'entrance' ? `, ${t('entrance')}` : ''}${r.secret ? `, ${t('secret##f')}` : ''}${r.guess ? ` · ${t('guess')}` : ''}`}</small>
      </button>
      {selected === r.id && (
        <div className="land-details">
          {r.reason && <p className="atlas-hint">{r.reason}</p>}
          <label>
            {t('Name')}
            <input value={r.name} maxLength={MAX_DUNGEON.name} onChange={e => onChange(setRoom(p, r.id, { name: e.target.value }))} />
          </label>
          <p className="atlas-hint">{t('At the table, the lines of the page with this name show beside the map.')}</p>
          <Choice label={t('Kind')} value={r.kind} options={DUNGEON_ROOMS} onChange={kind => onChange(setRoom(p, r.id, { kind: kind as DungeonRoom['kind'] }))} />
          <Choice label={t('Size')} value={r.size} options={ROOM_SIZES} onChange={size => onChange(setRoom(p, r.id, { size: size as DungeonRoom['size'] }))} />
          {sections.length > 1 && (
            <Choice label={t('Section')} value={level.sections.find(s => s.rooms.some(q => q.id === r.id))?.id ?? ''} options={sections.map(s => s.id)} name={id => sections.find(s => s.id === id)?.name || t('Unnamed section')} onChange={section => onChange(setRoom(p, r.id, { section }))} />
          )}
          {levelIndex === 0 && (
            <label className="atlas-check">
              <input type="checkbox" checked={r.entrance} onChange={e => onChange(setRoom(p, r.id, { entrance: e.target.checked }))} />
              {t('The way in from outside')}
            </label>
          )}
          <label className="atlas-check">
            <input type="checkbox" checked={r.secret} onChange={e => onChange(setRoom(p, r.id, { secret: e.target.checked }))} />
            {t('Secret: reached by secret ways, nothing of it for players until found')}
          </label>
          <label>
            {t('Its page')}
            <select value={r.page ?? ''} onChange={e => onChange(setRoom(p, r.id, { page: e.target.value || null }))}>
              <option value="">{t('None')}</option>
              {places
                .filter(e => slugOf(e.relativePath) !== open.place && (slugOf(e.relativePath) === r.page || !used.has(slugOf(e.relativePath))))
                .map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
            </select>
          </label>
          {r.page && isHidden(r.page) && <p className="atlas-hint">{t('Hidden from players: no pin for them.')}</p>}
          {ways(r)}
          {level.sections.flatMap(s => s.rooms).length > 1 && (
            <button type="button" className="secondary" onClick={() => {
              onSelect(null);
              onChange(removeRoom(p, r.id));
            }}>{t('Remove this room')}</button>
          )}
        </div>
      )}
    </li>
  );

  return (
    <div className="atlas-edit">
      <h2>{open.name}</h2>
      {open.error && <p className="studio-error" role="alert">{t(open.error)}</p>}
      {open.notDungeon && (
        <div className="atlas-chosen">
          <span>{t(open.notDungeon)}</span>
          <button type="button" className="secondary" onClick={() => tools.update(open.key, () => ({ notDungeon: null }))}>{t('Start by hand')}</button>
        </div>
      )}
      <p className="atlas-hint" role="status">
        {open.asking
          ? t('The AI is reading the wiki… it takes about a minute.')
          : playersView
            ? t('This is what players see now: the rooms the party explored, and the start of the ways out of them.')
            : t('Drag a room by its name, or its dot: corridors follow. Nothing is saved until you say so.')}
      </p>
      {replacing ? (
        <div className="atlas-chosen">
          <span>{t.x('Replace the picture of “{name}” with this dungeon? Pins of the rooms with a page move to them; the others stay where they are, to check.', { name: open.name })}</span>
          <button type="button" disabled={off} onClick={() => {
            setReplacing(false);
            onSave();
          }}>{t('Replace')}</button>
          <button type="button" className="secondary" onClick={() => setReplacing(false)}>{t('Cancel')}</button>
        </div>
      ) : (
        <div className="atlas-actions">
          <button type="button" disabled={off} onClick={() => (open.replaces ? setReplacing(true) : onSave())}>{busy ? t('Saving…') : t('Save in the Atlas')}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => (isDungeonChanged(open) || open.asking ? setClosing(true) : tools.close())}>{t('Close')}</button>
        </div>
      )}
      {closing && (
        <div className="atlas-chosen">
          <span>{t('Close without saving? Your changes to the dungeon are lost.')}</span>
          <button type="button" disabled={busy} onClick={tools.close}>{t('Close')}</button>
          <button type="button" className="secondary" onClick={() => setClosing(false)}>{t('Go on')}</button>
        </div>
      )}
      <label className="atlas-check">
        <input type="checkbox" checked={playersView} disabled={off || open.id === null} onChange={e => onPlayersView(e.target.checked)} />
        {t('As players see it now')}
      </label>

      <div className="land-tools" inert={off || playersView}>
        <div className="atlas-actions">
          <button type="button" className="secondary" disabled={!open.history.past.length} onClick={() => step(undo)}>{t('Undo')}</button>
          <button type="button" className="secondary" disabled={!open.history.future.length} onClick={() => step(redo)}>{t('Redo')}</button>
          <button type="button" className="secondary" title={t('Same rooms, other furniture and corridors')} onClick={() => onChange(setDungeon(p, { seed: newSeed() }))}>{t('Other details')}</button>
        </div>
        <GenerateAgain current={{ map: 'dungeon', plan: p }} changed={isDungeonChanged(open) && open.history.past.length > 0} whats={['dungeon', 'cave']} onGenerated={m => m.map === 'dungeon' && onChange(m.plan)} />

        {open.place !== null ? (
          <>
            <h3>{t('Ask the AI')}</h3>
            <textarea value={wish} maxLength={2000} rows={2} onChange={e => setWish(e.target.value)} placeholder={t('Tell it what to change: a flooded level below…')} aria-label={t('What the AI should change')} />
            <div className="atlas-actions">
              <button type="button" className="secondary" disabled={!wish.trim()} onClick={async () => {
                if (await tools.ask(open, wish)) setWish('');
              }}>{t('Change it')}</button>
              <button type="button" className="secondary" title={t('Fit this dungeon to its page: rooms named as the page names them, missing rooms added')} onClick={() => tools.ask(open, null, false, true)}>{t('Make it match the wiki')}</button>
              <button type="button" className="secondary" title={t('A new dungeon from the wiki, in place of this one')} onClick={() => tools.ask(open, null, true)}>{t('Start again from the wiki')}</button>
            </div>
          </>
        ) : (
          <p className="atlas-hint">{t('This map has no page: give it one under “This map” to ask the AI.')}</p>
        )}
        {open.notes.length > 0 && (
          <details>
            <summary>{t.x('Left out by the AI or the app ({n})', { n: open.notes.length })}</summary>
            <ul className="land-notes">{open.notes.map((note, i) => <li key={i}>{t(note)}</li>)}</ul>
          </details>
        )}

        <div className="atlas-actions interior-floors" role="tablist" aria-label={t('Levels')}>
          {p.levels.map((l, i) => (
            <button key={l.id} type="button" role="tab" className="secondary" aria-selected={l.id === level.id} onClick={() => toLevel(l.id)}>
              {t(levelName(i))}{l.secret ? ` ${t('(secret)')}` : ''}
            </button>
          ))}
        </div>
        {level.sections.map(s => (
          <div key={s.id}>
            <label>
              {t('Section')}
              <input value={s.name} maxLength={MAX_DUNGEON.name} placeholder={t('Unnamed section')} onChange={e => onChange(renameSection(p, s.id, e.target.value))} />
            </label>
            <ul className="atlas-pages land-list">{s.rooms.map(r => row(r, level.sections))}</ul>
            {rooms.length < MAX_DUNGEON.rooms && (
              <label>
                {t('Add a room here')}
                <select value="" onChange={e => {
                  const next = addRoom(p, s.id, e.target.value as DungeonRoom['kind'], tools.language);
                  onChange(next);
                  onSelect(roomsOf(next).at(-1)!.id);
                }}>
                  <option value="">{t('Choose it, then drag it from the middle…')}</option>
                  {DUNGEON_ROOMS.map(k => <option key={k} value={k}>{t(word(k))}</option>)}
                </select>
              </label>
            )}
            {level.sections.length > 1 && <button type="button" className="secondary" onClick={() => onChange(removeSection(p, s.id))}>{t('Remove this section (its rooms stay)')}</button>}
          </div>
        ))}
        <div className="atlas-actions">
          <button type="button" className="secondary" onClick={() => onChange(addSection(p, level.id, tools.language))}>{t('Add a section')}</button>
          {levelIndex > 0 && (
            <button type="button" className="secondary" onClick={() => {
              onSelect(null);
              toLevel(p.levels[0].id);
              onChange(removeLevel(p, level.id));
            }}>{t('Remove this level')}</button>
          )}
        </div>
        {levelIndex > 0 && (
          <label className="atlas-check">
            <input type="checkbox" checked={level.secret} onChange={e => onChange(setLevel(p, level.id, e.target.checked))} />
            {t('Secret level: reached only by secret ways')}
          </label>
        )}

        <h3>{t('The whole dungeon')}</h3>
        <Choice label={t('Style')} value={p.style} options={DUNGEON_STYLES} name={s => t(s === 'cave' ? 'A cave' : 'Built by masons')} onChange={style => onChange(setStyle(p, style as DungeonPlan['style']))} />
        <Choice label={t('Theme')} value={p.theme} options={THEMES_OF[p.style]} onChange={theme => onChange(setDungeon(p, { theme: theme as DungeonPlan['theme'] }))} />
        <Choice label={t('Size')} value={p.size} options={DUNGEON_SIZES} onChange={size => onChange(setDungeon(p, { size: size as DungeonPlan['size'] }))} />
        {p.levels.length < MAX_DUNGEON.levels && (
          <button type="button" className="secondary" onClick={() => {
            const next = addLevel(p, tools.language);
            onChange(next);
            toLevel(next.levels.at(-1)!.id);
          }}>{t('Add a level below')}</button>
        )}
        <p className="atlas-hint">
          <a href="/atlas/symbols" target="_blank" rel="noreferrer">{t('See every symbol')}</a>
        </p>
      </div>
    </div>
  );
}
