'use client';

import { useEffect, useRef, useState } from 'react';
import type { EntityPage, EntitySummary } from '../utils/search';
import { latestRequest } from './latest-request';
import { readMode, SecretsMode, useSecretsMode } from './secrets-mode';

const fileBaseName = (relativePath: string) => relativePath.split('/').pop()?.replace(/\.md$/, '') ?? '';

// Runs a request in the current secrets mode. The answer is null when a newer request
// started or the mode changed meanwhile: a late DM answer must not show in Player Safe.
export async function fetchInMode<T>(
  requests: ReturnType<typeof latestRequest>,
  url: (mode: SecretsMode) => string,
  modeNow: () => SecretsMode = readMode,
): Promise<T | null> {
  const isLatest = requests.next();
  const mode = modeNow();
  try {
    const data = await (await fetch(url(mode))).json();
    return isLatest() && mode === modeNow() && !data.error ? data : null;
  } catch (e: unknown) {
    console.error('Failed to read the wiki', e);
    return null;
  }
}

const dm = () => 'dm' as const;

// The pages visible in the current mode and the one open in the entity sheet, with the
// trail of wikilinks behind it. `alwaysDm` is for the Studio, which players never see.
export function useWiki(ready: boolean, { alwaysDm = false, onOpen }: { alwaysDm?: boolean; onOpen?: () => void } = {}) {
  const [shared, setShared] = useSecretsMode();
  const mode: SecretsMode = alwaysDm ? 'dm' : shared;
  const modeNow = alwaysDm ? dm : readMode;
  // Every visible page (for wikilinks, autocomplete, filter options)
  const [entities, setEntities] = useState<EntitySummary[]>([]);
  const [entity, setEntity] = useState<EntityPage | null>(null);
  // Pages left by following wikilinks, for the Back button
  const [history, setHistory] = useState<string[]>([]);
  const listRequests = useRef(latestRequest());
  const pageRequests = useRef(latestRequest());

  const reload = async () => {
    const data = await fetchInMode<{ entities: EntitySummary[] }>(listRequests.current, m => `/api/search?mode=${m}`, modeNow);
    if (!data) return;
    setEntities(data.entities);
    const visible = new Set(data.entities.map(e => e.relativePath));
    // Leaving DM view must not keep a now-hidden page on screen, or one step "Back"
    setEntity(prev => (prev && !visible.has(prev.relativePath) ? null : prev));
    setHistory(prev => prev.filter(p => visible.has(p)));
  };

  useEffect(() => {
    if (!ready) return;
    const load = async () => reload();
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode]);

  const load = async (relativePath: string) => {
    const page = await fetchInMode<EntityPage>(pageRequests.current, m => `/api/entity?${new URLSearchParams({ path: relativePath, mode: m })}`, modeNow);
    if (page) setEntity(page);
    return page !== null;
  };

  // Picking from a list starts a fresh trail
  const open = async (relativePath: string) => {
    if (!(await load(relativePath))) return;
    setHistory([]);
    onOpen?.();
  };

  const follow = async (relativePath: string) => {
    const from = entity?.relativePath;
    if (from === relativePath || !(await load(relativePath))) return;
    if (from) setHistory(prev => [...prev, from]);
    onOpen?.();
  };

  const back = async () => {
    const previous = history[history.length - 1];
    if (!previous || !(await load(previous))) return;
    setHistory(prev => prev.slice(0, -1));
    onOpen?.();
  };

  const close = () => {
    pageRequests.current.next();
    setEntity(null);
    setHistory([]);
  };

  // Entering Player Safe clears the screen at once, then re-reads what players may see
  const setMode = (next: SecretsMode) => {
    if (next === mode) return;
    const reopen = entity?.relativePath;
    setShared(next);
    setEntity(null);
    setEntities([]);
    if (reopen) load(reopen);
  };

  // Match a [[target]] to a visible page by file name ("elder-maren") or title ("Elder Maren")
  const resolveLink = (target: string) => {
    const clean = target.split('#')[0].trim().toLowerCase();
    const slug = clean.replace(/\s+/g, '-');
    return entities.find(e => fileBaseName(e.relativePath) === slug || e.title.toLowerCase() === clean)?.relativePath;
  };

  // A [[slug]] with no shown name displays the page's title
  const titleFor = (relativePath: string) => entities.find(e => e.relativePath === relativePath)?.title;

  return { mode, setMode, entities, reload, entity, history, open, back, close, linkProps: { resolveLink, onOpenLink: follow, titleFor } };
}

export type Wiki = ReturnType<typeof useWiki>;
