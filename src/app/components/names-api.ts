import type { MonstersView } from '../utils/monsters';
import type { Monster } from '../utils/monsters-format';
import type { NamesView } from '../utils/names';
import type { PeopleView } from '../utils/people';
import type { Person } from '../utils/people-format';
import type { Block } from '../utils/srd-monsters';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status}).`);
  return body as T;
}
const post = <T>(action: string, body: object = {}, url = '/api/names') =>
  call<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'dm', action, ...body }) });

// The stock of names ready to use, in DM view only
export const namesApi = {
  read: () => call<NamesView>('/api/names?mode=dm'),
  fill: (vault: string) => post<NamesView & { added: number }>('fill', { vault }),
  save: (vault: string, text: string, base: string) => post<NamesView>('save', { vault, text, base }),
  use: (vault: string, name: string) => post<{ ok: true }>('use', { vault, name }),
  ask: (vault: string, request: string, group: string, kind: string, before: string[]) => post<{ names: string[] }>('ask', { vault, request, group, kind, before }),
};

// The stock of people ready to play, in DM view only
const PEOPLE = '/api/people';
export const peopleApi = {
  read: () => call<PeopleView>(`${PEOPLE}?mode=dm`),
  fill: (vault: string) => post<PeopleView & { added: number }>('fill', { vault }, PEOPLE),
  save: (vault: string, text: string, base: string) => post<PeopleView>('save', { vault, text, base }, PEOPLE),
  use: (vault: string, person: string) => post<{ ok: true }>('use', { vault, person }, PEOPLE),
  ask: (vault: string, request: string, group: string, kind: string, before: string[]) => post<{ person: Person; names: string[] }>('ask', { vault, request, group, kind, before }, PEOPLE),
};

// The monsters of the SRD and the DM's own, in DM view only
const MONSTERS = '/api/monsters';
export const monstersApi = {
  read: () => call<MonstersView>(`${MONSTERS}?mode=dm`),
  block: (vault: string, name: string) => call<Block>(`${MONSTERS}?${new URLSearchParams({ mode: 'dm', vault, name })}`),
  adapt: (vault: string, name: string, request: string, before: string[]) => post<Monster>('adapt', { vault, name, request, before }, MONSTERS),
  keep: (vault: string, monster: Monster) => post<MonstersView>('keep', { vault, monster }, MONSTERS),
  save: (vault: string, text: string, base: string) => post<MonstersView>('save', { vault, text, base }, MONSTERS),
};

// Where the stock is prepared: a campaign of a world has no step for it
export const noStock = (world: string | null) => (world === null
  ? 'No names of this kind are ready: prepare them in the World Studio, step Naming conventions.'
  : 'No names of this kind are ready: open the world and prepare them in its World Studio, step Naming conventions.');

export const noPeople = (world: string | null) => (world === null
  ? 'No people of this kind are ready: prepare them in the World Studio, step Naming conventions.'
  : 'No people of this kind are ready: open the world and prepare them in its World Studio, step Naming conventions.');

// Some of a list, in no order. Math.random is fine here: no map is drawn from it.
export function some<T>(list: T[], n: number): T[] {
  const left = [...list];
  const out: T[] = [];
  while (out.length < n && left.length) out.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  return out;
}
