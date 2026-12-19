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
  fill: () => post<NamesView & { added: number }>('fill'),
  save: (text: string, base: string) => post<NamesView>('save', { text, base }),
  use: (name: string) => post<{ ok: true }>('use', { name }),
  ask: (request: string, group: string, kind: string, before: string[]) => post<{ names: string[] }>('ask', { request, group, kind, before }),
};

// Some of a list, in no order. Math.random is fine here: no map is drawn from it.
export function some(names: string[], n: number): string[] {
  const left = [...names];
  const out: string[] = [];
  while (out.length < n && left.length) out.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  return out;
}
