'use client';

import { useEffect, useRef, useState } from 'react';
import type { MapView } from '../../utils/atlas';
import type { EntitySummary } from '../../utils/search';
import { cleanChoices, Drawing, GENERATOR_IDS, GeneratorId, GENERATORS, HINTS, MAX_PEOPLE, MAX_SEED, newSeed, watabouUrl } from '../../utils/watabou';
import type { Choice } from '../../utils/generate/choice';
import { atlasApi, IMAGE_TYPES } from './api';
import GeneratePanel from './GeneratePanel';
import { choiceFromPage } from './generate-choice';
import { wholeNumber } from './drawing';
import { useT } from '../../i18n/lang';

interface DrawPanelProps {
  page: EntitySummary;
  // The place's own map, if it has one
  map: MapView | null;
  // Kept by the Atlas: the DM leaves this panel while drawing on the website
  drawing: Drawing;
  onDrawing: (change: (d: Drawing) => Drawing) => void;
  busy: boolean;
  // Saves the picture. Answers the map's id, or null if it wasn't saved.
  onPicture: (file: File) => Promise<string | null>;
  onSaved: (id: string) => void;
  onClose: () => void;
  // For a city or a building: the app draws it, from the wiki or by hand; a building's page
  // may be drawn as a castle
  onDrawHere?: (byHand: boolean, as: Drawn) => void;
  // What the app draws here
  drawsHere?: 'city' | 'building' | 'dungeon';
  // A new map from a few choices, with no AI; or, empty, the editor with nothing in it
  onGenerate?: (choice: Choice, empty: boolean) => void;
}

// Words that elsewhere mean something else
const NOTED: Record<string, string> = { dry: 'dry##water', secret: 'secret##rooms' };
export const LOCKED = 'That map is locked: unlock it in Edit to change its drawing.';

// What a building's page is drawn as: the AI decides, or the DM
export type Drawn = 'any' | 'building' | 'castle';

interface NumberFieldProps {
  label: string;
  max: number;
  value: number | null;
  onNumber: (value: number | null) => void;
}

// The text stays as typed until the field is left, so it can be cleared and written again
function NumberField({ label, max, value, onNumber }: NumberFieldProps) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      aria-label={label}
      min={1}
      max={max}
      value={text ?? value ?? ''}
      onChange={e => {
        setText(e.target.value);
        const n = wholeNumber(e.target.value, max);
        if (n !== null || !e.target.value) onNumber(n);
      }}
      onBlur={() => setText(null)}
    />
  );
}

// Opens a Watabou generator filled in for a place, and takes the picture exported there
export default function DrawPanel({ page, map, drawing, onDrawing, busy, onPicture, onSaved, onClose, onDrawHere, drawsHere = 'city', onGenerate }: DrawPanelProps) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  // Where the app draws the place, Watabou is folded away
  const [withWatabou, setWithWatabou] = useState(false);
  const showWatabou = !onDrawHere || withWatabou;
  const drawnHere = drawsHere === 'city' ? !!map?.city : drawsHere === 'dungeon' ? !!map?.dungeon : !!map?.interior || !!map?.city;
  const [as, setAs] = useState<Drawn>('any');
  // The Generate panel, its choices from what the card knows
  const [choice, setChoice] = useState<Choice | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const { generator, choices } = drawing;
  const { groups, extras, people } = GENERATORS[generator];
  const set = (change: Partial<Drawing>) => onDrawing(d => ({ ...d, ...change }));
  const choose = (without: string[], choice: string) => set({ choices: [...choices.filter(c => !without.includes(c)), ...(choice ? [choice] : [])] });

  const suggest = async () => {
    setAsking(true);
    setError('');
    setReason('');
    try {
      const { reason, ...idea } = await atlasApi.suggest(page.relativePath);
      if (!open.current) return;
      // A number the DM wrote stays if the page gives none
      onDrawing(d => ({ ...d, ...idea, people: idea.people ?? d.people }));
      setReason(reason);
    } catch (err) {
      if (open.current) setError((err as Error).message);
    } finally {
      if (open.current) setAsking(false);
    }
  };

  const save = async (picture: File) => {
    const id = await onPicture(picture);
    // The DM may be drawing another place by now
    if (id && open.current) onSaved(id);
  };

  const take = (picture: File | undefined) => {
    if (busy) return;
    setError(picture ? '' : 'That is not a file: export the map, then drop the saved picture.');
    if (!picture) return;
    if (map) setFile(picture);
    else save(picture);
  };

  if (map?.locked) {
    return (
      <div className="atlas-edit">
        <h2>{t.x('Draw {title}', { title: page.title })}</h2>
        <p className="atlas-hint">{t(LOCKED)}</p>
        <button type="button" className="secondary" onClick={onClose}>{t('Close')}</button>
      </div>
    );
  }

  return (
    <div className="atlas-edit">
      <h2>{t.x('Draw {title}', { title: page.title })}</h2>
      {onDrawHere && (
        <>
          <h3>{t('Here, from the wiki')}</h3>
          <p className="atlas-hint">
            {drawsHere === 'dungeon'
              ? drawnHere
                ? t('This dungeon is drawn here: open it to move rooms, ways and levels.')
                : t('The AI reads the page and proposes the levels, rooms and ways, named as the page names them; the app draws them as built rooms or as a cave, and you move what is wrong. At the table, click a room to see what the page says about it.')
              : drawnHere
              ? drawsHere === 'city'
                ? t('This map is drawn here: open it to move districts, gates and places.')
                : map?.city
                  ? t('This castle is drawn here: open it to move its gates and buildings.')
                  : t('This map is drawn here: open it to move rooms and floors.')
              : drawsHere === 'city'
                ? t('The AI places the square, the districts, the gates and your places; the app builds the city around them, and you move what is wrong.')
                : as === 'castle'
                  ? t('The AI places the gate and the buildings located in the castle; the app builds the wall, the towers and the courtyard, and you move what is wrong.')
                  : t('The AI reads the page and proposes the floors and rooms; the app draws walls, doors, stairs and furniture, and you move what is wrong. A castle is drawn from above.')}
            {map && !drawnHere ? ` ${t('Saving replaces the picture of this map; pins stay.')}` : ''}
          </p>
          {drawsHere === 'building' && !drawnHere && (
            <label>
              {t('It is')}
              <select value={as} onChange={e => setAs(e.target.value as Drawn)}>
                <option value="any">{t('Let the AI decide')}</option>
                <option value="building">{t('A building')}</option>
                <option value="castle">{t('A castle')}</option>
              </select>
            </label>
          )}
          <div className="atlas-actions">
            <button type="button" disabled={busy} onClick={() => onDrawHere(false, as)}>{drawnHere ? (drawsHere === 'city' ? t('Edit the city') : drawsHere === 'dungeon' ? t('Edit the dungeon') : map?.city ? t('Edit the castle') : t('Edit the building')) : t('Draw it here')}</button>
            {!drawnHere && (onGenerate ? (
              <button type="button" className="secondary" disabled={busy} aria-expanded={choice !== null} onClick={() => setChoice(c => (c ? null : choiceFromPage(page.frontmatter.type, as)))}>{t('Generate')}</button>
            ) : (
              <button type="button" className="secondary" disabled={busy} onClick={() => onDrawHere(true, as)}>{t('Start by hand')}</button>
            ))}
          </div>
          {!drawnHere && onGenerate && choice && (
            <>
              <p className="atlas-hint">{t('The app draws it from a few choices, with no AI. Its places have no page: give them one in the editor, or ask the AI to make it match the wiki.')}</p>
              <GeneratePanel value={choice} onChange={setChoice} whats={drawsHere === 'city' ? ['village', 'city'] : drawsHere === 'dungeon' ? ['dungeon', 'cave'] : ['building', 'castle']} />
              <div className="atlas-actions">
                <button type="button" disabled={busy} onClick={() => onGenerate(choice, false)}>{t('Generate')}</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => onGenerate(choice, true)}>{t('Start empty')}</button>
              </div>
            </>
          )}
          <button type="button" className="atlas-fold" aria-expanded={withWatabou} onClick={() => setWithWatabou(w => !w)}>
            {withWatabou ? '▾' : '▸'} {t('Or with Watabou')}
          </button>
        </>
      )}
      {showWatabou && (
        <>
        <p className="atlas-hint">{t('Choose what it is like, open it in Watabou\'s generator, then bring the picture back here.')}</p>
        <button type="button" className="secondary" disabled={asking} onClick={suggest}>{asking ? t('Reading the page…') : t('✨ Suggest from the wiki')}</button>
        {reason && <p className="atlas-hint" role="status">{reason}</p>}
        {error && <p className="studio-error" role="alert">{t(error)}</p>}

        <label>
          {t('Generator')}
          <select
            value={generator}
            onChange={e => {
              const next = e.target.value as GeneratorId;
              set({ generator: next, choices: cleanChoices(next, choices) });
            }}
          >
            {GENERATOR_IDS.map(id => <option key={id} value={id}>{t(GENERATORS[id].label)}</option>)}
          </select>
        </label>
        <label>
          {t('Name on the map')}
          <input value={drawing.name} maxLength={100} onChange={e => set({ name: e.target.value })} />
        </label>
        <p className="atlas-hint">{t('Watabou\'s website receives this name and the choices below. Leave it empty for a secret place.')}</p>
        {people && (
          <label>
            {t('People')}
            <NumberField label={t('People')} max={MAX_PEOPLE} value={drawing.people} onNumber={n => set({ people: n })} />
          </label>
        )}
        <div className="atlas-choices">
          {groups.map(g => (
            <label key={`${generator}-${g.label}`}>
              {t(g.label)}
              <select value={choices.find(c => g.options.includes(c)) ?? ''} onChange={e => choose(g.options, e.target.value)}>
                <option value="">{generator === 'city' ? t('None') : t('Any')}</option>
                {g.options.map(o => <option key={o} value={o}>{t(HINTS[o] ?? NOTED[o] ?? o)}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="atlas-choices">
          {extras.map(x => (
            <label key={`${generator}-${x}`} className="atlas-check">
              <input type="checkbox" checked={choices.includes(x)} onChange={e => choose([x], e.target.checked ? x : '')} />
              {t(HINTS[x] ?? x)}
            </label>
          ))}
        </div>
        <label>
          {t('Seed')}
          <span className="atlas-seed">
            <NumberField label={t('Seed')} max={MAX_SEED} value={drawing.seed} onNumber={n => n && set({ seed: n })} />
            <button type="button" className="secondary" onClick={() => set({ seed: newSeed() })}>{t('Another')}</button>
          </span>
        </label>
        <a className="atlas-open" href={watabouUrl(drawing)} target="_blank" rel="noopener noreferrer">{t('Open in Watabou ↗')}</a>

        <h3>{t('Bring the picture back')}</h3>
        <p className="atlas-hint">{t('There, right-click the map and export it as PNG.')}</p>
        {generator === 'city' && <p className="atlas-hint">{t('The district names are invented by the generator: you can hide them from the same menu.')}</p>}
        {generator === 'dungeon' && (
          <p className="atlas-hint">{t('The story and the room notes are invented by the generator: hide them from the same menu first.')}</p>
        )}
        {file && map ? (
          <div className="atlas-chosen">
            <span>{t.x('Replace the picture of “{name}” with {file}? Pins stay.', { name: map.name, file: file.name })} {map.hasPlayersImage ? t('Players keep their own version.') : t('Players won’t see the map until you show it again.')}</span>
            <button type="button" disabled={busy} onClick={() => save(file)}>{t('Replace')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setFile(null)}>{t('Cancel')}</button>
          </div>
        ) : (
          <label
            className={`atlas-drop${over ? ' over' : ''}`}
            onDragOver={e => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={e => {
              e.preventDefault();
              setOver(false);
              take(e.dataTransfer.files[0]);
            }}
          >
            {busy ? t('Saving…') : t('Drop the picture here, or choose it')}
            <input
              type="file"
              accept={IMAGE_TYPES}
              disabled={busy}
              onChange={e => {
                const picture = e.target.files?.[0];
                e.target.value = '';
                if (picture) take(picture);
              }}
            />
          </label>
        )}
        </>
      )}
      <button type="button" className="secondary" onClick={onClose}>{t('Close')}</button>
    </div>
  );
}
