'use client';

import { useMemo, useRef, useState } from 'react';
import { cityWarnings } from '../../utils/city/draw';
import { CityPlace, CityPlan, District, DISTRICT_KINDS, Gate, LANDMARKS, SIZES, Surrounding, SURROUNDINGS, WATER } from '../../utils/city/plan';
import type { NamesView } from '../../utils/names';
import { nameKey } from '../../utils/names-format';
import type { EntitySummary } from '../../utils/search';
import { newSeed } from '../../utils/watabou';
import { namesApi, noStock, some } from '../names-api';
import { addAnonymousCityPlace, addCityPlace, addDistrict, addGate, addSquare, addSurrounding, giveCityPage, removeItem, setCastle, setItem, setMoat } from './city-edit';
import { GenerateAgain } from './GeneratePanel';
import { slugOf } from './geometry';
import { change, noPage, redo, undo } from './region-edit';
import { placeKey } from '../../utils/region/geography';
import { CityTools, isCityChanged, OpenCity } from './useCity';
import { useT } from '../../i18n/lang';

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

const SIDES: Record<string, number> = { east: 0, 'north-east': 45, north: 90, 'north-west': 135, west: 180, 'south-west': 225, south: 270, 'south-east': 315 };
const sideOf = (angle: number) => Object.entries(SIDES).reduce((best, [side, a]) => (Math.abs(((angle - a + 540) % 360) - 180) < Math.abs(((angle - SIDES[best] + 540) % 360) - 180) ? side : best), 'east');

// What the city is built around, with the AI's reasons, and the editor's tools
export default function CityPanel({ city, tools, places, lands, titleOf, isHidden, selected, busy, playersView, onSelect, onChange, onPlayersView, onSave }: CityPanelProps) {
  const t = useT();
  const [wish, setWish] = useState('');
  const [closing, setClosing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  // Read when the first name is asked for
  const stock = useRef<NamesView | null>(null);
  const [fromStock, setFromStock] = useState<ReadonlySet<string>>(new Set());
  const [noName, setNoName] = useState({ id: '', why: '' });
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
        <small>{warning ? `⚠ ${t(warning)}` : item.guess ? t('{kind} · guess', { kind }) : kind}</small>
      </button>
      {selected === key && (
        <div className="land-details">
          {item.reason && <p className="atlas-hint">{item.reason}</p>}
          {details}
          {!(p.squares.length === 1 && key === p.squares[0].id) && (
            <button type="button" className="secondary" onClick={() => {
              onSelect(null);
              onChange(removeItem(p, key));
            }}>{t('Remove')}</button>
          )}
        </div>
      )}
    </li>
  );

  // A name from the stock, in place of none or of another from there
  const nameFromStock = async (item: District | Gate, kind: 'Districts' | 'Places') => {
    setNoName({ id: '', why: '' });
    try {
      const { groups, world } = (stock.current ??= await namesApi.read());
      const here = new Set([...p.districts, ...p.gates].map(i => nameKey(i.name)));
      const [name] = some(groups.flatMap(g => g.kinds[kind] ?? []).filter(n => n.length <= 60 && !here.has(nameKey(n))), 1);
      if (!name) return setNoName({ id: item.id, why: noStock(world) });
      setFromStock(s => new Set([...s, name]));
      tools.update(city.key, c => {
        const now = c.history.now;
        // The DM may have written one while the stock was read
        if ([...now.districts, ...now.gates].find(i => i.id === item.id)?.name !== item.name) return {};
        return { history: change(c.history, setItem(now, item.id, { name })) };
      });
    } catch (err) {
      setNoName({ id: item.id, why: (err as Error).message });
    }
  };

  // A name players hear only once the DM says so
  const named = (item: District | Gate, kind: 'Districts' | 'Places') => (
    <>
      <label>
        {t('Name')}
        <input value={item.name} maxLength={60} onChange={e => onChange(setItem(p, item.id, { name: e.target.value }))} />
      </label>
      {(!item.name || fromStock.has(item.name)) && <button type="button" className="secondary" onClick={() => nameFromStock(item, kind)}>{item.name ? t('Another name') : t('A name from the stock')}</button>}
      {noName.id === item.id && <p className="atlas-hint" role="alert">{t(noName.why)}</p>}
      <label className="atlas-check">
        <input type="checkbox" checked={item.known} onChange={e => onChange(setItem(p, item.id, { known: e.target.checked }))} />
        {t('Known to players')}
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
      {city.error && <p className="studio-error" role="alert">{t(city.error)}</p>}
      <p className="atlas-hint" role="status">
        {city.asking
          ? t('The AI is reading the wiki… it takes about a minute.')
          : playersView
            ? t('This is what players will see: no hidden places, and only the names they know.')
            : castle
              ? t('Drag a gate or a building: the wall and the courtyard are built around them. Nothing is saved until you say so.')
              : t('Drag the square, a district’s name, a gate or a place: the city is built around them. Nothing is saved until you say so.')}
      </p>
      {replacing ? (
        <div className="atlas-chosen">
          <span>{t.x('Replace the picture of “{name}” with this city? Pins of the places on it move to their buildings; the others stay where they are, to check.', { name: city.name })}</span>
          <button type="button" disabled={off} onClick={() => {
            setReplacing(false);
            onSave();
          }}>{t('Replace')}</button>
          <button type="button" className="secondary" onClick={() => setReplacing(false)}>{t('Cancel')}</button>
        </div>
      ) : (
        <div className="atlas-actions">
          <button type="button" disabled={off} onClick={() => (city.replaces ? setReplacing(true) : onSave())}>{busy ? t('Saving…') : t('Save in the Atlas')}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => (isCityChanged(city) || city.asking ? setClosing(true) : tools.close())}>{t('Close')}</button>
        </div>
      )}
      {closing && (
        <div className="atlas-chosen">
          <span>{t('Close without saving? Your changes to the city are lost.')}</span>
          <button type="button" disabled={busy} onClick={tools.close}>{t('Close')}</button>
          <button type="button" className="secondary" onClick={() => setClosing(false)}>{t('Go on')}</button>
        </div>
      )}
      <label className="atlas-check">
        <input type="checkbox" checked={playersView} disabled={off} onChange={e => onPlayersView(e.target.checked)} />
        {t('As players see it')}
      </label>

      <div className="land-tools" inert={off || playersView}>
        <div className="atlas-actions">
          <button type="button" className="secondary" disabled={!city.history.past.length} onClick={() => step(undo)}>{t('Undo')}</button>
          <button type="button" className="secondary" disabled={!city.history.future.length} onClick={() => step(redo)}>{t('Redo')}</button>
          <button type="button" className="secondary" title={t('Same city, other streets and houses')} onClick={() => onChange({ ...p, seed: newSeed() })}>{t('Other details')}</button>
        </div>
        <GenerateAgain current={{ map: 'city', plan: p }} changed={isCityChanged(city) && city.history.past.length > 0} whats={['village', 'city', 'castle']} onGenerated={m => m.map === 'city' && onChange(m.plan)} />

        {city.place !== null ? (
          <>
          <h3>{t('Ask the AI')}</h3>
          <textarea value={wish} maxLength={2000} rows={2} onChange={e => setWish(e.target.value)} placeholder={t('Tell it what to change: a harbour to the east…')} aria-label={t('What the AI should change')} />
          <div className="atlas-actions">
            <button type="button" className="secondary" disabled={!wish.trim()} onClick={async () => {
              if (await tools.ask(city, wish)) setWish('');
            }}>{t('Change it')}</button>
            <button type="button" className="secondary" title={t('Fit this map to its page: unnamed places get their pages, missing places are added, nothing is named that the wiki doesn\'t name')} onClick={() => tools.ask(city, null, false, false, true)}>{t('Make it match the wiki')}</button>
            <button type="button" className="secondary" disabled={!missing.length} title={t('Only places not on the map yet. The others stay where they are.')} onClick={() => tools.ask(city, null)}>{t('Add what is new')}</button>
            <button type="button" className="secondary" title={t('A new city from the wiki, in place of this one')} onClick={() => tools.ask(city, null, true)}>{t('Start again from the wiki')}</button>
          </div>
          </>
        ) : (
          <p className="atlas-hint">{t('This map has no page: give it one under “This map” to ask the AI.')}</p>
        )}
        {city.notes.length > 0 && (
          <details>
            <summary>{t.x('Left out by the AI or the app ({n})', { n: city.notes.length })}</summary>
            <ul className="land-notes">{city.notes.map((note, i) => <li key={i}>{t(note)}</li>)}</ul>
          </details>
        )}

        <h3>{t('Places')}</h3>
        <ul className="atlas-pages land-list">
          {p.places.map((q: CityPlace) => row(placeKey(q), q.page ? titleOf(q.page) : noPage(t, q.landmark), t(q.landmark === 'none' ? 'pin only' : word(q.landmark)), q, (
            <>
              <Choice label={t('Drawn as')} value={q.landmark} options={LANDMARKS} name={m => t(m === 'none' ? 'nothing, only its pin' : word(m))} onChange={landmark => onChange(setItem(p, placeKey(q), { landmark: landmark as CityPlace['landmark'] }))} />
              {q.page === null && q.id && missing.length > 0 && (
                <label>
                  {t('Give it a page')}
                  <select value="" onChange={e => {
                    if (!e.target.value) return;
                    onChange(giveCityPage(p, q.id!, e.target.value));
                    onSelect(e.target.value);
                  }}>
                    <option value="">{t('Choose a page of the wiki…')}</option>
                    {missing.map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
                  </select>
                </label>
              )}
              {q.page === null && <p className="atlas-hint">{t('No page: players always see it.')}</p>}
              {q.page !== null && isHidden(q.page) && <p className="atlas-hint">{castle ? t('Hidden from players: their picture has no building here.') : t('Hidden from players: their picture has ordinary houses here.')}</p>}
              {castle && (q.landmark === 'keep' || q.landmark === 'tower') && <p className="atlas-hint">{t('To draw its inside, open its own page.')}</p>}
            </>
          ), warnings.get(placeKey(q))))}
        </ul>
        {castle && !p.places.some(q => q.landmark === 'keep') && <p className="atlas-hint">{t('The keep has no page: add one located in this castle to draw its inside.')}</p>}
        <p className="atlas-hint">
          <a href="/atlas/symbols" target="_blank" rel="noreferrer">{t('See every symbol')}</a>
        </p>
        {missing.length > 0 && (
          <label>
            {t('Add a place')}
            <select value="" onChange={e => {
              const page = missing.find(m => slugOf(m.relativePath) === e.target.value);
              if (page) add(addCityPlace(p, e.target.value, page.frontmatter.type), e.target.value);
            }}>
              <option value="">{t('Choose it, then drag it from the middle…')}</option>
              {missing.map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
            </select>
          </label>
        )}

        <button type="button" className="secondary" disabled={p.places.length >= 100} title={t('A temple, an inn or a house the wiki doesn\'t name: give it a page later')} onClick={() => {
          const next = addAnonymousCityPlace(p, castle ? 'hall' : 'house');
          add(next, placeKey(next.places[next.places.length - 1]));
        }}>{t('+ Place without a page')}</button>

        <h3>{t('Around')}</h3>
        <ul className="atlas-pages land-list">
          {p.surroundings.map((l: Surrounding) => row(l.id, l.page ? titleOf(l.page) : t(word(l.kind)), `${t(word(l.kind))}, ${t(`${l.size}##detail`)}`, l, (
            <>
              <Choice label={t('Kind')} value={l.kind} options={SURROUNDINGS} onChange={kind => onChange(setItem(p, l.id, { kind: kind as Surrounding['kind'] }))} />
              <Choice label={t('Size')} value={l.size} options={['small', 'large']} onChange={size => onChange(setItem(p, l.id, { size: size as Surrounding['size'] }))} />
              <label>
                {t('Its page')}
                <select value={l.page ?? ''} onChange={e => onChange(setItem(p, l.id, { page: e.target.value || null }))}>
                  <option value="">{t('None')}</option>
                  {lands
                    .filter(e => slugOf(e.relativePath) !== city.place && (slugOf(e.relativePath) === l.page || !onMap(slugOf(e.relativePath))))
                    .map(e => <option key={e.relativePath} value={slugOf(e.relativePath)}>{e.title}</option>)}
                </select>
              </label>
              {l.page && isHidden(l.page) && <p className="atlas-hint">{t('Hidden from players: their picture has plain land here.')}</p>}
            </>
          ), warnings.get(l.id)))}
        </ul>
        <label>
          {t('Add land around')}
          <select value="" onChange={e => {
            const next = addSurrounding(p, e.target.value as Surrounding['kind']);
            if (next !== p) add(next, next.surroundings[next.surroundings.length - 1].id);
          }}>
            <option value="">{t('Choose it, then drag it…')}</option>
            {SURROUNDINGS.map(k => <option key={k} value={k}>{t(word(k))}</option>)}
          </select>
        </label>

        {!castle && (
        <>
        <h3>{village ? t('Districts (a village needs none)') : t('Districts')}</h3>
        <ul className="atlas-pages land-list">
          {p.districts.map(d => row(d.id, d.name || t('A district'), d.outside ? `${t(word(d.kind))}, ${t('outside')}` : t(word(d.kind)), d, (
            <>
              {named(d, 'Districts')}
              <Choice label={t('Kind')} value={d.kind} options={DISTRICT_KINDS} onChange={kind => onChange(setItem(p, d.id, { kind: kind as District['kind'] }))} />
              <label className="atlas-check">
                <input type="checkbox" checked={d.outside} onChange={e => onChange(setItem(p, d.id, { outside: e.target.checked }))} />
                {t('Outside the walls')}
              </label>
            </>
          )))}
        </ul>
        <button type="button" className="secondary" onClick={() => {
          const next = addDistrict(p);
          add(next, next.districts[next.districts.length - 1].id);
        }}>{t('+ District')}</button>
        </>
        )}

        <h3>{village ? t('Roads in and the open space') : castle ? t('Gates and the courtyard') : t('Gates and squares')}</h3>
        <ul className="atlas-pages land-list">
          {p.gates.map(g => row(g.id, g.name || (village ? t('A road in') : t('A gate')), village ? t('road in') : t('gate'), g, (
            <>
              {named(g, 'Places')}
              {g.road && <p className="atlas-hint">{t.x('On the road of {title}.', { title: titleOf(g.road) })}</p>}
            </>
          )))}
          {p.squares.map((s, i) => row(s.id, i ? t('Square {n}', { n: i + 1 }) : village ? t('The open space') : castle ? t('The courtyard') : t('Main square'), t('square'), s, null))}
        </ul>
        <div className="atlas-actions">
          <button type="button" className="secondary" onClick={() => {
            const next = addGate(p);
            add(next, next.gates[next.gates.length - 1].id);
          }}>{village ? t('+ Road in') : t('+ Gate')}</button>
          {!castle && (
            <button type="button" className="secondary" onClick={() => {
              const next = addSquare(p);
              add(next, next.squares[next.squares.length - 1].id);
            }}>{t('+ Square')}</button>
          )}
        </div>

        <h3>{castle ? t('The whole castle') : t('The whole city')}</h3>
        <Choice label={t('Size')} value={p.size} options={SIZES} onChange={size => onChange(size === 'castle' || castle ? setCastle({ ...p, size: size as CityPlan['size'] }, size === 'castle') : { ...p, size: size as CityPlan['size'] })} />
        {castle ? (
          <label className="atlas-check">
            <input type="checkbox" checked={p.moat === true} onChange={e => onChange(setMoat(p, e.target.checked))} />
            {t('Moat')}
          </label>
        ) : (
          <label className="atlas-check">
            <input type="checkbox" checked={p.walls} onChange={e => onChange({ ...p, walls: e.target.checked })} />
            {t('Walls')}
          </label>
        )}
        <Choice label={t('Water')} value={p.water.kind} options={WATER} onChange={kind => onChange({ ...p, water: { ...p.water, kind: kind as CityPlan['water']['kind'] } })} />
        {p.water.kind !== 'none' && (
          <>
            <Choice
              label={p.water.kind === 'river' ? t('The river comes from the') : t('The sea is to the')}
              value={sideOf(p.water.angle)}
              options={Object.keys(SIDES)}
              onChange={side => onChange({ ...p, water: { ...p.water, angle: SIDES[side] } })}
            />
            {p.water.kind === 'coast' && (
              <label className="atlas-check">
                <input type="checkbox" checked={p.water.river === true} onChange={e => onChange({ ...p, water: { kind: 'coast', angle: p.water.angle, harbour: p.water.harbour, ...(e.target.checked ? { river: true } : {}) } })} />
                {t('A river flows into it')}
              </label>
            )}
            {p.water.kind === 'coast' && p.size !== 'village' && (
              <label className="atlas-check">
                <input type="checkbox" checked={p.water.harbour} onChange={e => onChange({ ...p, water: { ...p.water, harbour: e.target.checked } })} />
                {t('Harbour')}
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
}
