'use client';

import Link from 'next/link';
import React, { useEffect, useRef, useState } from 'react';
import type { CampaignsInfo, CampaignSummary } from '../utils/campaigns';
import type { ActiveVault } from '../utils/vault';
import { openVault, sameVault } from './open-vault';
import { useT } from '../i18n/lang';
import LanguageChoice from './LanguageChoice';

interface CampaignMenuProps {
  info: CampaignsInfo | null;
  // 'list' for "Manage…", 'new' and 'world' for "+ New campaign" and "+ New world"
  onManage: (view: 'list' | 'new' | 'world') => void;
}

const keyOf = (v: ActiveVault) => `${v.world ?? ''}/${v.campaign ?? ''}`;

// The open campaign's name in the wiki panel header. With CAMPAIGNS_DIR it opens a
// menu to switch campaign; with VAULT_PATH the campaign is fixed and nothing opens.
export default function CampaignMenu({ info, onManage }: CampaignMenuProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const title = info?.activeTitle || t('Campaign Wiki');
  const worldOpen = info?.active?.campaign === null;
  const switchable = info?.mode === 'campaigns-dir';

  // Escape and a click outside close the menu
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const label = (
    <span className="campaign-switcher-text">
      <span className="campaign-switcher-label">{worldOpen ? t('🌍 World') : info?.worldTitle ? `🌍 ${info.worldTitle} ›` : t('📖 Campaign')}</span>
      <span className="campaign-heading">{title}</span>
    </span>
  );

  if (!switchable) {
    return (
      <div className="campaign-fixed">
        <h2 className="campaign-switcher campaign-switcher-fixed">{label}</h2>
        <Link href="/table" className="campaign-studio-link">{t('At the table')}</Link>
        <Link href="/studio" className="campaign-studio-link">{t('World Studio')}</Link>
        <Link href="/ingest" className="campaign-studio-link">{t('Ingest')}</Link>
        <LanguageChoice />
      </div>
    );
  }

  // Switching changes the campaign for the whole app; the session draft survives
  // the reload because it lives in localStorage
  const openOne = async (active: ActiveVault) => {
    setPending(keyOf(active));
    setError('');
    const problem = await openVault(active);
    if (!problem) {
      window.location.reload();
      return;
    }
    setError(problem);
    setPending(null);
  };

  const manage = (view: 'list' | 'new' | 'world') => {
    setOpen(false);
    onManage(view);
  };

  const choice = (active: ActiveVault, title: string, className = '') => {
    const current = sameVault(info.active, active);
    return (
      <button
        key={keyOf(active)}
        type="button"
        role="menuitemradio"
        aria-checked={current}
        className={`${className}${current ? ' current' : ''}`.trim() || undefined}
        disabled={pending !== null}
        onClick={() => (current ? setOpen(false) : openOne(active))}
      >
        <span className="campaign-menu-check" aria-hidden="true">{current ? '✓' : ''}</span>
        <span className="campaign-menu-item-text">
          <span className="campaign-title">{pending === keyOf(active) ? t('Opening…') : title}</span>
          {active.world === null && <span className="campaign-id">{active.campaign}</span>}
        </span>
      </button>
    );
  };
  const supported = (list: CampaignSummary[]) => list.filter(c => c.supported);

  return (
    <div className="campaign-menu" ref={menuRef}>
      <button
        type="button"
        className="campaign-switcher"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {label}
        <span className="campaign-switcher-caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="campaign-menu-list glass" role="menu">
          {info.worlds.filter(w => w.supported).map(w => (
            <div key={w.id} role="group" aria-label={w.title} className="campaign-menu-world">
              {choice({ world: w.id, campaign: null }, `🌍 ${w.title}`)}
              {supported(w.campaigns).map(c => choice({ world: w.id, campaign: c.id }, c.title, 'in-world'))}
            </div>
          ))}
          {supported(info.campaigns).map(c => choice({ world: null, campaign: c.id }, c.title))}
          <div className="campaign-menu-separator" role="separator" />
          <button type="button" role="menuitem" className="campaign-menu-action" onClick={() => manage('world')}>
            <span className="campaign-menu-check" aria-hidden="true">+</span>{t('New world')}
          </button>
          <button type="button" role="menuitem" className="campaign-menu-action" onClick={() => manage('new')}>
            <span className="campaign-menu-check" aria-hidden="true">+</span>{t('New campaign')}
          </button>
          {!worldOpen && (
            <Link href="/table" role="menuitem" className="campaign-menu-action campaign-menu-link">
              <span className="campaign-menu-check" aria-hidden="true">⚔</span>{t('At the table')}
            </Link>
          )}
          <Link href="/studio" role="menuitem" className="campaign-menu-action campaign-menu-link">
            <span className="campaign-menu-check" aria-hidden="true">✦</span>{t('World Studio')}
          </Link>
          <Link href="/ingest" role="menuitem" className="campaign-menu-action campaign-menu-link">
            <span className="campaign-menu-check" aria-hidden="true">✎</span>{t('Ingest')}
          </Link>
          {info.joinsWorld && (
            <Link href="/world/bring" role="menuitem" className="campaign-menu-action campaign-menu-link">
              <span className="campaign-menu-check" aria-hidden="true">🌍</span>{t('Bring to the world')}
            </Link>
          )}
          <button type="button" role="menuitem" className="campaign-menu-action" onClick={() => manage('list')}>
            <span className="campaign-menu-check" aria-hidden="true" />
            {t('Manage worlds and campaigns…')}
          </button>
          <div className="campaign-menu-separator" role="separator" />
          <LanguageChoice />
          {error && <div className="campaign-menu-error" role="alert">{t(error)}</div>}
        </div>
      )}
    </div>
  );
}
