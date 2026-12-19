'use client';

import { useEffect, useState } from 'react';
import type { CampaignsInfo } from '../utils/campaigns';
import { openVault } from './open-vault';
import { useT } from '../i18n/lang';

// What is open, in the header of every page: "Valdombra › Le brume". The world's name opens it.
export default function Where() {
  const t = useT();
  const [info, setInfo] = useState<CampaignsInfo | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/campaigns');
        if (res.ok) setInfo(await res.json());
      } catch {
        // The page itself says when the server is down
      }
    };
    load();
  }, []);

  if (!info?.activeTitle) return null;
  const world = info.active?.world ?? null;
  if (world === null) return <span className="where">{info.activeTitle}</span>;
  if (info.active!.campaign === null) return <span className="where">🌍 {info.activeTitle}</span>;

  const open = async () => {
    const problem = await openVault({ world, campaign: null });
    if (problem) setError(problem);
    else window.location.href = '/';
  };
  return (
    <span className="where">
      <button type="button" className="link-button" onClick={open} title={t('Open the world')}>🌍 {info.worldTitle}</button>
      <span aria-hidden="true"> › </span>
      {info.activeTitle}
      {error && <span role="alert"> · {t(error)}</span>}
    </span>
  );
}
