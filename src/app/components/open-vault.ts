import type { ActiveVault } from '../utils/vault';

// Opens a campaign or a world for the whole app. Returns what went wrong, or null.
export async function openVault(active: ActiveVault): Promise<string | null> {
  try {
    const res = await fetch('/api/campaigns/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(active.world === null ? { id: active.campaign } : active),
    });
    return res.ok ? null : (await res.json().catch(() => ({}))).error || 'Could not open it.';
  } catch {
    return 'The app server is not responding.';
  }
}

export const sameVault = (a: ActiveVault | null, b: ActiveVault) => a !== null && a.world === b.world && a.campaign === b.campaign;
