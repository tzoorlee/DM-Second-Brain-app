// Shown instead of the dashboard when no campaign can be opened, or when the DM
// picks "Manage campaigns…" in the dashboard.

import CampaignPicker from './CampaignPicker';
import type { CampaignsInfo } from '../utils/campaigns';
import { useT } from '../i18n/lang';
import LanguageChoice from './LanguageChoice';

const TEMPLATE_URL = 'https://github.com/tzoorlee/DM-Second-Brain';

// Problems fixed by editing .env.local: the setup instructions apply
const CONFIG_PROBLEMS = ['not-configured', 'not-found', 'not-a-vault', 'campaigns-dir-not-found', 'campaigns-dir-unreadable'];

interface VaultSetupProps {
  problem?: string;
  message?: string;
  campaigns: CampaignsInfo | null;
  // Set when opened from the dashboard
  onBack?: () => void;
  // Opened with "+ New campaign" or "+ New world": put the cursor in that name field
  focus?: 'new' | 'world';
}

export default function VaultSetup({ problem, message, campaigns, onBack, focus }: VaultSetupProps) {
  const t = useT();
  const needsAppUpdate = problem === 'unsupported-format';
  const templateLink = <a href={TEMPLATE_URL} target="_blank" rel="noreferrer">{t('DM-Second-Brain template')}</a>;
  const updateText = (
    <p>
      {t.x('This campaign was made with a newer version of the {templateLink}. To keep its secrets safe, the app won\'t read it until it supports that format. Pull the latest version of the app and restart it.', { templateLink })}
    </p>
  );

  if (campaigns?.mode === 'campaigns-dir') {
    return (
      <main className="setup-screen">
        <div className="setup-card glass animate-fade-in">
          <LanguageChoice />
          <div className="setup-heading">
            <h1>{t('Worlds and campaigns')}</h1>
            {onBack && (
              <button type="button" className="secondary" onClick={onBack}>
                {t('Back to the dashboard')}
              </button>
            )}
          </div>
          {message && (problem === 'no-active-campaign' ? <p>{t(message)}</p> : <div className="setup-problem" role="alert">{t(message)}</div>)}
          {needsAppUpdate && updateText}
          {problem === 'campaigns-dir-not-found' || problem === 'campaigns-dir-unreadable' ? (
            <p>{t.x('Create or fix that folder, or change {code} in {code2}, then reload this page.', { code: <code>CAMPAIGNS_DIR</code>, code2: <code>.env.local</code> })}</p>
          ) : (
            <CampaignPicker info={campaigns} focus={focus} />
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="setup-screen">
      <div className="setup-card glass animate-fade-in">
        <LanguageChoice />
        <h1>{needsAppUpdate ? t('Update the app') : t('Open a campaign')}</h1>
        {message && <div className="setup-problem" role="alert">{t(message)}</div>}

        {needsAppUpdate ? (
          updateText
        ) : !CONFIG_PROBLEMS.includes(problem ?? '') ? (
          <p>{t('Reload this page to try again.')}</p>
        ) : (
          <>
            <p>
              {t.x('The app reads campaign folders ({name}) made from the {templateLink}: folders that hold {code} and {code2}.', { name: <em>{t('vaults')}</em>, templateLink, code: <code>wiki/</code>, code2: <code>raw/</code> })}
            </p>
            <ol>
              <li>
                {t.x('In the app folder, copy {code} to {code2}.', { code: <code>.env.example</code>, code2: <code>.env.local</code> })}
              </li>
              <li>
                {t.x('Set {code} to the folder that holds your campaigns, one subfolder each. It can be empty: you\'ll create campaigns from here.', { code: <code>CAMPAIGNS_DIR</code> })}
                <pre>CAMPAIGNS_DIR=~/campaigns</pre>
                {t.x('Or open a single campaign folder with {code} instead:', { code: <code>VAULT_PATH</code> })}
                <pre>VAULT_PATH=../my-campaign</pre>
                {t.x('Paths are absolute, relative to the app folder, or start with {code}.', { code: <code>~/</code> })}
              </li>
              <li>
                {t.x('Restart the app ({code}) and reload this page.', { code: <code>pnpm dev</code> })}
              </li>
            </ol>
            <p style={{ fontSize: '13px' }}>
              {t.x('Want to look around first? Try the template\'s bundled example in {code}.', { code: <code>examples/silverbrook-campaign</code> })}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
