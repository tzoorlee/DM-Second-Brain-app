import { draftField, withDraftField } from './api';
import DateInput from './DateInput';
import { useT } from '../../i18n/lang';

interface BasicsFormProps {
  draft: string;
  // The basics of a world: the level and the start date belong to its campaigns
  isWorld: boolean;
  // A campaign set in a world: the language and the setting are the world's
  inWorld: boolean;
  dateNames: string[];
  onChange: (draft: string) => void;
}

// Step 1: the Campaign and Setting fields as a form; it edits the draft's lines
export default function BasicsForm({ draft, isWorld, inWorld, dateNames, onChange }: BasicsFormProps) {
  const t = useT();
  const world = draftField(draft, 'World');
  const kind = /^Published/i.test(world) ? 'published' : /^Mixed/i.test(world) ? 'mixed' : world && !world.startsWith('(') ? 'homebrew' : '';
  const settingName = world.replace(/^(Published|Mixed):\s*/i, '').replace(/\s*\+\s*homebrew$/i, '');
  const value = (label: string) => {
    const v = draftField(draft, label);
    return v.startsWith('(') ? '' : v;
  };

  const set = (heading: string, label: string) => (v: string) => onChange(withDraftField(draft, heading, label, v));
  const setWorld = (nextKind: string, name: string) =>
    onChange(
      withDraftField(draft, 'Setting', 'World', nextKind === 'published' ? `Published: ${name}` : nextKind === 'mixed' ? `Mixed: ${name} + homebrew` : 'Homebrew'),
    );

  return (
    <div className="studio-form">
      <label>
        {isWorld ? t('World name') : t('Campaign name')}
        <input value={value('Name')} onChange={e => set('Campaign', 'Name')(e.target.value)} />
      </label>
      {!inWorld && <label>
        {t('Language of the wiki')}
        <input value={value('Output language')} onChange={e => set('Campaign', 'Output language')(e.target.value)} placeholder={t('English')} />
      </label>}
      {!isWorld && <label>
        {t('Starting level')}
        <input value={value('Starting level')} onChange={e => set('Campaign', 'Starting level')(e.target.value)} placeholder="1" />
      </label>}
      {!isWorld && <label>
        {t('Start date in the world')}
        <DateInput value={value('Start date in the world')} names={dateNames} onChange={set('Campaign', 'Start date in the world')} />
      </label>}
      {!inWorld && <label>
        {t('World')}
        <select value={kind} onChange={e => setWorld(e.target.value, settingName)}>
          <option value="" disabled>{t('Choose…')}</option>
          <option value="homebrew">{t('My own world (homebrew)')}</option>
          <option value="published">{t('A published setting')}</option>
          <option value="mixed">{t('A published setting with my additions')}</option>
        </select>
      </label>}
      {!inWorld && (kind === 'published' || kind === 'mixed') && (
        <>
          <label>
            {t('Setting')}
            <input value={settingName} onChange={e => setWorld(kind, e.target.value)} placeholder={t('Forgotten Realms, Sword Coast')} />
          </label>
          <label>
            {t('Sources')}
            <input value={value('Sources')} onChange={e => set('Setting', 'Sources')(e.target.value)} placeholder={t('Books and adventures you use')} />
          </label>
        </>
      )}
    </div>
  );
}
