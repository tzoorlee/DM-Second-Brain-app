'use client';

import { useSyncExternalStore } from 'react';

// DM view or Player Safe, kept for this browser tab so that a reload or a change of
// page while sharing the screen doesn't show the secrets.

export type SecretsMode = 'dm' | 'player';

export const MODE_KEY = 'dm-second-brain:mode';

// A new tab starts in DM view; a value we don't know hides the secrets
export const parseMode = (stored: string | null): SecretsMode => (stored === null || stored === 'dm' ? 'dm' : 'player');

// A world has no players, so Player Safe shows nothing of it
export const WORLD_PLAYER_SAFE = 'Player Safe · a world is for the DM only, so nothing is shown';

const listeners = new Set<() => void>();
// Used when the browser refuses storage
let memory: SecretsMode | null = null;

export function readMode(): SecretsMode {
  if (memory) return memory;
  try {
    return parseMode(sessionStorage.getItem(MODE_KEY));
  } catch {
    return 'dm';
  }
}

function writeMode(mode: SecretsMode) {
  memory = mode;
  try {
    sessionStorage.setItem(MODE_KEY, mode);
  } catch {
    // memory has it
  }
  listeners.forEach(l => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

// Server-rendered and first-paint markup is always player-safe
export function useSecretsMode(): [SecretsMode, (mode: SecretsMode) => void] {
  return [useSyncExternalStore(subscribe, readMode, () => 'player' as const), writeMode];
}
