import type { WorldNews } from '../api/world/route';
import type { FactInput, FactsView, FactView } from '../utils/world-facts';
import type { WorldChange } from '../utils/world-link';
import type { NewsAnswer, NewsFact } from '../utils/world-news';

export type { FactsView, FactView, NewsAnswer, NewsFact, WorldChange, WorldNews };

// Asks what the world changed, or answers one change. Only from DM view.
export async function worldNews(answer?: { kind: 'page' | 'map'; id: string; stamp: string; choice: 'mine' | 'world' | 'text'; text?: string }): Promise<WorldNews> {
  return post('/api/world', { ...answer });
}

// The answer to a fact another group brought
export const answerFact = (campaign: string | null, fact: string, answer: NewsAnswer) => post<WorldNews>('/api/world', { campaign, fact, answer });

// Writes the accepted facts for an ingest of this campaign
export const writeFacts = (campaign: string | null) => post<{ source: string }>('/api/world', { campaign, write: true });

async function post<T>(url: string, what: object): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'dm', ...what }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'The app server is not responding.');
  return body;
}

const facts = <T = FactsView>(action: string, what: object = {}) => post<T>('/api/world/facts', { action, ...what });

export const factsApi = {
  view: () => facts('view'),
  look: () => facts('look'),
  set: (id: string | null, input: FactInput) => facts('set', { id, ...input }),
  send: () => facts<{ source: string; world: string }>('send'),
  takeBack: () => facts('take-back'),
  // The id of the world the open campaign is set in
  world: async (): Promise<string> => (await (await fetch('/api/campaigns', { cache: 'no-store' })).json()).active.world,
};

export const countOf = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
