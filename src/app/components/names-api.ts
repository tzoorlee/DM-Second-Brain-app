import type { NamesView } from '../utils/names';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status}).`);
  return body as T;
}
const post = <T>(action: string, body: object = {}) =>
  call<T>('/api/names', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'dm', action, ...body }) });

// The stock of names ready to use, in DM view only
export const namesApi = {
  read: () => call<NamesView>('/api/names?mode=dm'),
  fill: (vault: string) => post<NamesView & { added: number }>('fill', { vault }),
  save: (vault: string, text: string, base: string) => post<NamesView>('save', { vault, text, base }),
  use: (vault: string, name: string) => post<{ ok: true }>('use', { vault, name }),
  ask: (vault: string, request: string, group: string, kind: string, before: string[]) => post<{ names: string[] }>('ask', { vault, request, group, kind, before }),
};

// Where the stock is prepared: a campaign of a world has no step for it
export const noStock = (world: string | null) => (world === null
  ? 'No names of this kind are ready: prepare them in the World Studio, step Naming conventions.'
  : 'No names of this kind are ready: open the world and prepare them in its World Studio, step Naming conventions.');

// Some of a list, in no order. Math.random is fine here: no map is drawn from it.
export function some(names: string[], n: number): string[] {
  const left = [...names];
  const out: string[] = [];
  while (out.length < n && left.length) out.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  return out;
}
