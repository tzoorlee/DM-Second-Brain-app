'use client';

import React, { useState } from 'react';
import type { CampaignsInfo, CampaignSummary, WorldSummary } from '../utils/campaigns';
import type { ActiveVault } from '../utils/vault';
import { openVault, sameVault } from './open-vault';
import { OPTIONS as RULE_OPTIONS } from './studio/SrdStep';
import { useT } from '../i18n/lang';

// The current rules first
const RULES = [...RULE_OPTIONS].sort((a, b) => Number(b.value === '5.2.1') - Number(a.value === '5.2.1'));

const keyOf = (v: ActiveVault) => `${v.world ?? ''}/${v.campaign ?? ''}`;

// The worlds and campaigns in CAMPAIGNS_DIR and the forms to create them. Opening or
// creating one changes it for the whole app, so the page reloads afterwards.
export default function CampaignPicker({ info, focus }: { info: CampaignsInfo; focus?: 'new' | 'world' }) {
  const t = useT();
  const [name, setName] = useState('');
  const [worldName, setWorldName] = useState('');
  const [rules, setRules] = useState('5.2.1');
  const [alone, setAlone] = useState(false);
  const [warning, setWarning] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ where: 'list' | 'form' | 'world'; message: string } | null>(null);
  // What was just created: offer the World Studio before the dashboard
  const [created, setCreated] = useState<'campaign' | 'world' | null>(null);
  // The world a new campaign is set in: the one open, or the first that can have one
  const worlds = info.worlds.filter(w => w.supported);
  const [inWorld, setInWorld] = useState((worlds.find(w => w.ready && w.id === info.active?.world) ?? worlds.find(w => w.ready))?.id ?? '');
  const chosen = worlds.find(w => w.id === inWorld);

  const open = async (active: ActiveVault) => {
    setPending(keyOf(active));
    setError(null);
    const message = await openVault(active);
    if (!message) {
      window.location.reload();
      return;
    }
    setError({ where: 'list', message });
    setPending(null);
  };

  const create = async (what: 'campaign' | 'world', url: string, body: object) => {
    const where = what === 'world' ? 'world' : 'form';
    setPending(what);
    setError(null);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const answer = await res.json().catch(() => ({}));
      if (res.ok) {
        setWarning(answer.warning ?? '');
        setCreated(what);
      } else setError({ where, message: answer.error || 'Something went wrong.' });
    } catch {
      setError({ where, message: 'The app server is not responding.' });
    }
    setPending(null);
  };

  const createCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && chosen && !pending) create('campaign', '/api/campaigns', { name, world: chosen.id, alone });
  };
  const createWorld = (e: React.FormEvent) => {
    e.preventDefault();
    if (worldName.trim() && !pending) create('world', '/api/worlds', { name: worldName, rules });
  };

  const row = (active: ActiveVault, item: CampaignSummary | WorldSummary, title: React.ReactNode, marker: string) => {
    const current = sameVault(info.active, active);
    return (
      <button
        type="button"
        className={`result-item${current ? ' selected' : ''}`}
        disabled={!item.supported || pending !== null}
        aria-current={current ? 'true' : undefined}
        onClick={() => open(active)}
      >
        <span className="campaign-title">{pending === keyOf(active) ? t('Opening…') : title}</span>
        <span className="campaign-id">
          {item.id}
          {item.problem === 'bad-marker' && ` ${t('· Its {marker} is broken', { marker })}`}
          {item.problem === 'unsupported-format' && ` ${t('· Update the app to open it')}`}
        </span>
      </button>
    );
  };

  if (created) {
    return (
      <div className="campaign-picker campaign-created" role="status">
        <p>{t.x('{name} is ready.', { name: <strong>{(created === 'world' ? worldName : name).trim()}</strong> })} {created === 'world' ? t('Shape it now?') : t('Prepare it now?')}</p>
        {warning && <div className="setup-problem" role="alert">{t(warning)}</div>}
        <p className="campaign-form-hint">{created === 'world' ? t('The World Studio guides you through tone, geography, names, calendar and the places and people of the world, with an AI partner if you have credentials.') : t('The World Studio guides you through its start, house rules and first adventure, with an AI partner if you have credentials.')}</p>
        <div className="campaign-form-row">
          <button type="button" onClick={() => { window.location.href = '/studio'; }}>{t('Open the World Studio')}</button>
          <button type="button" className="secondary" onClick={() => window.location.reload()}>{t('Later')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="campaign-picker">
      {info.worlds.length + info.campaigns.length === 0 && <p>{t('Nothing here yet. Create your first world or campaign.')}</p>}
      {info.worlds.length > 0 && (
        <ul className="campaign-list" aria-label={t('Worlds')}>
          {info.worlds.map(w => (
            <li key={w.id}>
              {row({ world: w.id, campaign: null }, w, <>🌍 {w.title}</>, 'dm-second-brain-world.json')}
              {w.campaigns.length > 0 && (
                <ul className="campaign-list in-world" aria-label={t('Campaigns in {title}', { title: w.title })}>
                  {w.campaigns.map(c => <li key={c.id}>{row({ world: w.id, campaign: c.id }, c, c.title, 'dm-second-brain.json')}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {info.campaigns.length > 0 && (
        <ul className="campaign-list" aria-label={info.worlds.length ? t('Campaigns with no world') : t('Campaigns')}>
          {info.campaigns.map(c => <li key={c.id}>{row({ world: null, campaign: c.id }, c, c.title, 'dm-second-brain.json')}</li>)}
        </ul>
      )}
      {error?.where === 'list' && <div className="setup-problem" role="alert">{t(error.message)}</div>}

      <form className="campaign-form" onSubmit={createWorld}>
        <label htmlFor="world-name">{t('New world')}</label>
        <div className="campaign-form-row">
          <input
            id="world-name"
            type="text"
            placeholder={t('World name')}
            maxLength={80}
            autoFocus={focus === 'world'}
            value={worldName}
            onChange={e => setWorldName(e.target.value)}
            disabled={pending !== null}
          />
          <button type="submit" disabled={!worldName.trim() || pending !== null}>{pending === 'world' ? t('Creating…') : t('Create')}</button>
        </div>
        <div className="campaign-form-from">
          <label>
            {t('Rules')}
            <select value={rules} onChange={e => setRules(e.target.value)} disabled={pending !== null}>
              {RULES.map(r => <option key={r.value} value={r.value}>{t(r.label)}</option>)}
            </select>
          </label>
        </div>
        <p className="campaign-form-hint">{t('A world exists on its own, with its wiki, its maps and its Studio. Only the DM sees it. Its campaigns all play by its rules.')}</p>
        {error?.where === 'world' && <div className="setup-problem" role="alert">{t(error.message)}</div>}
      </form>

      <form className="campaign-form" onSubmit={createCampaign}>
        <label htmlFor="campaign-name">{t('New campaign')}</label>
        <div className="campaign-form-row">
          <input
            id="campaign-name"
            type="text"
            placeholder={t('Campaign name')}
            maxLength={80}
            autoFocus={focus === 'new'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!chosen || pending !== null}
          />
          <button type="submit" disabled={!name.trim() || !chosen || pending !== null}>
            {pending === 'campaign' ? t('Creating…') : t('Create')}
          </button>
        </div>
        {chosen && (
          <div className="campaign-form-from">
            <label>
              {t('In the world')}
              <select value={inWorld} onChange={e => setInWorld(e.target.value)} disabled={pending !== null}>
                {worlds.map(w => <option key={w.id} value={w.id} disabled={!w.ready}>{w.title}{w.ready ? '' : ` ${t('(ingest its design first)')}`}</option>)}
              </select>
            </label>
            <label>
              {t('Can what happens here become part of the world?')}
              <select value={alone ? 'no' : 'yes'} onChange={e => setAlone(e.target.value === 'no')} disabled={pending !== null}>
                <option value="yes">{t('Yes, when I say so, fact by fact')}</option>
                <option value="no">{t('No, it stands alone (a one-shot, a trial)')}</option>
              </select>
            </label>
            <p className="campaign-form-hint">{t('This can’t be changed later.')}{alone ? ` ${t('The campaign still gets your own corrections to the world, but not what other groups do there.')}` : ''}</p>
          </div>
        )}
        <p className="campaign-form-hint">
          {chosen
            ? t('It starts with the world’s pages and maps, all hidden from the players, and follows the world when you change it. What its players find out stays in this campaign.')
            : worlds.length
              ? t('A campaign starts from the wiki of its world: open the world and ingest its design first.')
              : t('A campaign is set in a world: create the world first.')}
        </p>
        {error?.where === 'form' && <div className="setup-problem" role="alert">{t(error.message)}</div>}
      </form>
    </div>
  );
}
