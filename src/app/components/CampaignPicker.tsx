'use client';

import React, { useState } from 'react';
import type { CampaignsInfo, CampaignSummary, WorldSummary } from '../utils/campaigns';
import type { ActiveVault } from '../utils/vault';
import { openVault, sameVault } from './open-vault';

const keyOf = (v: ActiveVault) => `${v.world ?? ''}/${v.campaign ?? ''}`;

// The worlds and campaigns in CAMPAIGNS_DIR and the forms to create them. Opening or
// creating one changes it for the whole app, so the page reloads afterwards.
export default function CampaignPicker({ info, focus }: { info: CampaignsInfo; focus?: 'new' | 'world' }) {
  const [name, setName] = useState('');
  const [worldName, setWorldName] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ where: 'list' | 'form' | 'world'; message: string } | null>(null);
  // What was just created: offer the World Studio before the dashboard
  const [created, setCreated] = useState<'campaign' | 'world' | null>(null);
  // '' = the template's empty world, or the id of a campaign whose world to reuse
  const [from, setFrom] = useState('');
  const [copyHouseRules, setCopyHouseRules] = useState(true);
  const sources = info.campaigns.filter(c => c.supported);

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
      if (res.ok) setCreated(what);
      else setError({ where, message: (await res.json().catch(() => ({}))).error || 'Something went wrong.' });
    } catch {
      setError({ where, message: 'The app server is not responding.' });
    }
    setPending(null);
  };

  const createCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && !pending) create('campaign', '/api/campaigns', from ? { name, from, copyHouseRules } : { name });
  };
  const createWorld = (e: React.FormEvent) => {
    e.preventDefault();
    if (worldName.trim() && !pending) create('world', '/api/worlds', { name: worldName });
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
        <span className="campaign-title">{pending === keyOf(active) ? 'Opening…' : title}</span>
        <span className="campaign-id">
          {item.id}
          {item.problem === 'bad-marker' && ` · Its ${marker} is broken`}
          {item.problem === 'unsupported-format' && ' · Update the app to open it'}
        </span>
      </button>
    );
  };

  if (created) {
    return (
      <div className="campaign-picker campaign-created" role="status">
        <p><strong>{(created === 'world' ? worldName : name).trim()}</strong> is ready. {created === 'world' ? 'Shape it now?' : 'Prepare the world now?'}</p>
        <p className="campaign-form-hint">The World Studio guides you through {created === 'world' ? 'tone, geography, names, calendar and the places and people of the world' : 'tone, geography, rules and the first adventure'}, with an AI partner if you have credentials.</p>
        <div className="campaign-form-row">
          <button type="button" onClick={() => { window.location.href = '/studio'; }}>Open the World Studio</button>
          <button type="button" className="secondary" onClick={() => window.location.reload()}>Later</button>
        </div>
      </div>
    );
  }

  return (
    <div className="campaign-picker">
      {info.worlds.length + info.campaigns.length === 0 && <p>Nothing here yet. Create your first world or campaign.</p>}
      {info.worlds.length > 0 && (
        <ul className="campaign-list" aria-label="Worlds">
          {info.worlds.map(w => (
            <li key={w.id}>
              {row({ world: w.id, campaign: null }, w, <>🌍 {w.title}</>, 'dm-second-brain-world.json')}
              {w.campaigns.length > 0 && (
                <ul className="campaign-list in-world" aria-label={`Campaigns in ${w.title}`}>
                  {w.campaigns.map(c => <li key={c.id}>{row({ world: w.id, campaign: c.id }, c, c.title, 'dm-second-brain.json')}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {info.campaigns.length > 0 && (
        <ul className="campaign-list" aria-label={info.worlds.length ? 'Campaigns with no world' : 'Campaigns'}>
          {info.campaigns.map(c => <li key={c.id}>{row({ world: null, campaign: c.id }, c, c.title, 'dm-second-brain.json')}</li>)}
        </ul>
      )}
      {error?.where === 'list' && <div className="setup-problem" role="alert">{error.message}</div>}

      <form className="campaign-form" onSubmit={createWorld}>
        <label htmlFor="world-name">New world</label>
        <div className="campaign-form-row">
          <input
            id="world-name"
            type="text"
            placeholder="World name"
            maxLength={80}
            autoFocus={focus === 'world'}
            value={worldName}
            onChange={e => setWorldName(e.target.value)}
            disabled={pending !== null}
          />
          <button type="submit" disabled={!worldName.trim() || pending !== null}>{pending === 'world' ? 'Creating…' : 'Create'}</button>
        </div>
        <p className="campaign-form-hint">A world exists on its own, with its wiki, its maps and its Studio. Only the DM sees it.</p>
        {error?.where === 'world' && <div className="setup-problem" role="alert">{error.message}</div>}
      </form>

      <form className="campaign-form" onSubmit={createCampaign}>
        <label htmlFor="campaign-name">New campaign</label>
        <div className="campaign-form-row">
          <input
            id="campaign-name"
            type="text"
            placeholder="Campaign name"
            maxLength={80}
            autoFocus={focus === 'new'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={pending !== null}
          />
          <button type="submit" disabled={!name.trim() || pending !== null}>
            {pending === 'campaign' ? 'Creating…' : 'Create'}
          </button>
        </div>
        {sources.length > 0 && (
          <div className="campaign-form-from">
            <label>
              Start from
              <select value={from} onChange={e => setFrom(e.target.value)} disabled={pending !== null}>
                <option value="">An empty world (template)</option>
                {sources.map(c => (
                  <option key={c.id} value={c.id}>The world of {c.title}</option>
                ))}
              </select>
            </label>
            {from && (
              <label className="campaign-form-check">
                <input type="checkbox" checked={copyHouseRules} onChange={e => setCopyHouseRules(e.target.checked)} disabled={pending !== null} />
                Also copy the house rules
              </label>
            )}
          </div>
        )}
        <p className="campaign-form-hint">
          {from
            ? 'Downloads the template, then copies the world (world bible, setting, SRD, worldbuilding) and keeps the old campaign’s wiki as history the new players don’t know. Sessions stay behind; the old campaign is not changed.'
            : 'Downloads the DM-Second-Brain template from GitHub into your campaigns folder.'}
        </p>
        {error?.where === 'form' && <div className="setup-problem" role="alert">{error.message}</div>}
      </form>
    </div>
  );
}
