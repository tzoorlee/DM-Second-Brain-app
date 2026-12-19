import type { WorldNews } from '../api/world/route';
import type { WorldChange } from '../utils/world-link';

export type { WorldChange, WorldNews };

// Asks what the world changed, or answers one change. Only from DM view.
export async function worldNews(answer?: { kind: 'page' | 'map'; id: string; stamp: string; choice: 'mine' | 'world' | 'text'; text?: string }): Promise<WorldNews> {
  const res = await fetch('/api/world', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'dm', ...answer }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'The app server is not responding.');
  return body;
}

export const countOf = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
