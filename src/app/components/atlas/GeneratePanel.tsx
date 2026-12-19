'use client';

import { useRef, useState } from 'react';
import type { CampaignLanguage } from '../../utils/campaign-language';
import { Choice, choiceOf, generate, Generated } from '../../utils/generate/choice';
import { newSeed } from '../../utils/watabou';
import { BUILDING_SIZES, BUILDINGS, CRAFTS } from '../../utils/interior/plan';
import { GROUNDS } from '../../utils/region/geography';
import { WATER } from '../../utils/city/plan';
import { DUNGEON_SIZES, LEVELS_BY_SIZE, THEMES_OF } from '../../utils/dungeon/plan';
import { choiceOfWhat, What, WHAT_NAMES, whatOf, WHATS } from './generate-choice';
import { useT } from '../../i18n/lang';

interface GeneratePanelProps {
  value: Choice;
  onChange: (choice: Choice) => void;
  // What may be generated here: a city's card offers a village or a city, a building's a
  // building or a castle
  whats?: readonly What[];
}

const title = (s: string) => s[0].toUpperCase() + s.slice(1);

function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  const t = useT();
  return (
    <label>
      {label}
      <select value={value} onChange={e => onChange(e.target.value as T)}>
        {options.map(o => <option key={o} value={o}>{title(t(o.replace(/-/g, ' ')))}</option>)}
      </select>
    </label>
  );
}

// The few choices a map is generated from; "Any" leaves it to the seed
export default function GeneratePanel({ value, onChange, whats = WHATS }: GeneratePanelProps) {
  const t = useT();
  const what = whatOf(value);
  const either = ['any', 'yes', 'no'] as const;
  return (
    <div className="atlas-form">
      {whats.length > 1 && (
        <label>
          {t('What')}
          <select value={what} onChange={e => onChange(choiceOfWhat(e.target.value as What))}>
            {whats.map(w => <option key={w} value={w}>{t(WHAT_NAMES[w])}</option>)}
          </select>
        </label>
      )}
      {value.what === 'region' && (
        <>
          <Pick label={t('Ground')} value={value.ground} options={['any', ...GROUNDS]} onChange={ground => onChange({ ...value, ground })} />
          <Pick label={t('Coast')} value={value.coast} options={either} onChange={coast => onChange({ ...value, coast })} />
        </>
      )}
      {value.what === 'city' && (
        <>
          {what === 'city' && <Pick label={t('Size')} value={value.size} options={['town', 'small', 'medium', 'large'] as const} onChange={size => onChange({ ...value, size })} />}
          <Pick label={t('Water')} value={value.water} options={['any', ...WATER]} onChange={water => onChange({ ...value, water })} />
          {what === 'city' && <Pick label={t('Walls')} value={value.walls} options={either} onChange={walls => onChange({ ...value, walls })} />}
        </>
      )}
      {value.what === 'castle' && <Pick label={t('Moat')} value={value.moat} options={either} onChange={moat => onChange({ ...value, moat })} />}
      {value.what === 'building' && (
        <>
          <Pick label={t('Kind')} value={value.kind} options={BUILDINGS} onChange={kind => onChange({ ...value, kind, craft: kind === 'workshop' ? (value.craft ?? 'smith') : null })} />
          {value.kind === 'workshop' && <Pick label={t('Craft')} value={value.craft ?? 'smith'} options={CRAFTS} onChange={craft => onChange({ ...value, craft })} />}
          <Pick label={t('Size')} value={value.size} options={BUILDING_SIZES} onChange={size => onChange({ ...value, size })} />
        </>
      )}
      {value.what === 'dungeon' && (
        <>
          <Pick label={t('Theme')} value={value.theme} options={['any', ...THEMES_OF[value.style]]} onChange={theme => onChange({ ...value, theme })} />
          <Pick label={t('Size')} value={value.size} options={DUNGEON_SIZES} onChange={size => onChange({ ...value, size, levels: 'any' })} />
          {LEVELS_BY_SIZE[value.size][0] !== LEVELS_BY_SIZE[value.size][1] && (
            <Pick
              label={t('Levels')}
              value={String(value.levels)}
              options={['any', ...Array.from({ length: LEVELS_BY_SIZE[value.size][1] - LEVELS_BY_SIZE[value.size][0] + 1 }, (_, i) => String(LEVELS_BY_SIZE[value.size][0] + i))]}
              onChange={levels => onChange({ ...value, levels: levels === 'any' ? 'any' : (Number(levels) as 1 | 2 | 3 | 4) })}
            />
          )}
        </>
      )}
    </div>
  );
}

interface GenerateAgainProps {
  // The map on screen
  current: Generated;
  // Edited and not saved: replacing it asks first. A map just generated here never asks.
  changed: boolean;
  whats: readonly What[];
  // The campaign's, for the names of the rooms
  language?: CampaignLanguage;
  onGenerated: (made: Generated) => void;
}

// In an editor: a new map in place of this one, from choices read from the plan itself. Undo
// brings the old one back.
export function GenerateAgain({ current, changed, whats, language, onGenerated }: GenerateAgainProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>(() => choiceOf(current));
  const [asking, setAsking] = useState(false);
  const made = useRef<object | null>(null);
  const plan = current.map === 'region' ? current.geography : current.plan;
  const make = () => {
    setAsking(false);
    const next = generate(choice, newSeed(), language);
    made.current = next.map === 'region' ? next.geography : next.plan;
    onGenerated(next);
  };
  return (
    <>
      <button type="button" className="atlas-fold" aria-expanded={open} onClick={() => {
        if (!open) setChoice(choiceOf(current));
        setOpen(o => !o);
      }}>{open ? '▾' : '▸'} {t('Generate again')}</button>
      {open && (
        <>
          <GeneratePanel value={choice} onChange={setChoice} whats={whats} />
          {asking ? (
            <>
              <p className="atlas-hint">{t('This map has changes not saved: a new one takes its place. Undo brings this one back.')}</p>
              <div className="atlas-actions">
                <button type="button" onClick={make}>{t('Replace it')}</button>
                <button type="button" className="secondary" onClick={() => setAsking(false)}>{t('Cancel')}</button>
              </div>
            </>
          ) : (
            <div className="atlas-actions">
              <button type="button" className="secondary" onClick={() => (changed && plan !== made.current ? setAsking(true) : make())}>{t('Generate')}</button>
            </div>
          )}
        </>
      )}
    </>
  );
}
