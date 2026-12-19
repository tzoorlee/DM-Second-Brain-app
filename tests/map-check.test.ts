import { describe, expect, it } from 'vitest';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { DungeonPlan } from '../src/app/utils/dungeon/plan';
import type { InteriorPlan } from '../src/app/utils/interior/plan';
import { cityItems, compare, dungeonItems, interiorItems, isQuoted, publicText } from '../src/app/utils/map-check';

const note = { guess: false, reason: '' };
const PAGE = {
  title: 'Il Gallo Cieco',
  known: true,
  body: `# Il Gallo Cieco

## Notable Features
- La **Sala Comune** ha un camino.
- La Sala Comune Vecchia è murata.
- La Cantina è piena di botti.

## Secrets (DM only)
- Dalla Stanza Murata si sente piangere.
- Nella Sala Comune c'è un morto.
`,
};
const room = (id: string, name: string, more: object = {}) => ({ id, kind: 'hall' as const, name, x: 50, y: 50, size: 'medium' as const, known: false, secret: false, page: null, ...note, ...more });
const inn = (...rooms: ReturnType<typeof room>[]): InteriorPlan => ({ version: 1, seed: 1, kind: 'tavern', craft: null, size: 'medium', floors: [{ id: 'f1', level: 'ground', secret: false, rooms }] });
const found = (plan: InteriorPlan, texts = [PAGE]) => compare(interiorItems(plan), texts).map(f => [f.kind, f.item]);

describe('a map against its page', () => {
  it('finds a secret room the page tells players of, and shows the line', () => {
    const [f, ...rest] = compare(interiorItems(inn(room('r1', 'Cantina', { secret: true }))), [PAGE]);
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ kind: 'told', item: 'r1', name: 'Cantina', quote: '- La Cantina è piena di botti.', fix: true });
  });

  it('finds a room players see that only the secrets name', () => {
    expect(found(inn(room('r1', 'Stanza Murata'), room('r2', 'Cantina')))).toEqual([['shown', 'r1']]);
  });

  it('finds a name the page never mentions, and says when the AI guessed it', () => {
    const f = compare(interiorItems(inn(room('r1', 'Cucina', { guess: true }), room('r2', 'Torre'))), [PAGE]);
    expect(f.map(x => [x.kind, x.item, x.guess])).toEqual([['absent', 'r1', true], ['absent', 'r2', false]]);
  });

  it('says nothing when they agree: a secret room in the secrets, a name in both parts', () => {
    expect(found(inn(room('r1', 'Stanza Murata', { secret: true }), room('r2', 'La Sala Comune')))).toEqual([]);
  });

  it('gives a line to the longer name', () => {
    const f = compare(interiorItems(inn(room('r1', 'Sala Comune', { secret: true }), room('r2', 'Sala Comune Vecchia'))), [PAGE]);
    expect(f.map(x => x.quote)).toEqual(['- La **Sala Comune** ha un camino.']);
  });

  it('reads the pages inside too: one players don’t know is all secret', () => {
    const stable = { title: 'Le Stalle', known: false, body: '# Le Stalle\n\nIl Fienile è in alto.' };
    expect(found(inn(room('r1', 'Fienile')), [PAGE, stable])).toEqual([['shown', 'r1']]);
    expect(found(inn(room('r1', 'Fienile')), [PAGE, { ...stable, known: true }])).toEqual([]);
    expect(found(inn(room('r1', 'Stalle')), [PAGE, { ...stable, known: true }])).toEqual([]);
  });

  it('leaves out rooms with a page of their own or no name, and can’t show one room of a secret floor', () => {
    expect(found(inn(room('r1', 'Torre', { page: 'torre' }), room('r2', '')))).toEqual([]);
    const plan = inn(room('r1', 'Sala Comune'));
    plan.floors.push({ id: 'f2', level: 'cellar', secret: true, rooms: [room('r2', 'Cantina')] });
    expect(compare(interiorItems(plan), [PAGE])).toMatchObject([{ kind: 'told', item: 'r2', fix: false }]);
  });

  it('gives an entry another key when the page changes on that point, and only then', () => {
    const plan = inn(room('r1', 'Cantina', { secret: true }));
    const key = (body: string) => compare(interiorItems(plan), [{ ...PAGE, body }])[0].key;
    expect(key(PAGE.body + '\n- Altro.')).toBe(key(PAGE.body));
    expect(key(PAGE.body.replace('piena di botti', 'vuota'))).not.toBe(key(PAGE.body));
  });

  it('checks a city’s districts and gates: a name is shown only when players know it', () => {
    const named = { x: 50, y: 50, ...note };
    const plan: CityPlan = {
      ...defaultCity(3),
      districts: [{ id: 'd1', name: 'Stanza Murata', known: true, kind: 'poor', outside: false, ...named }, { id: 'd2', name: 'Stanza Murata', known: false, kind: 'poor', outside: false, ...named }],
      gates: [{ id: 'g1', name: 'Porta del Bosco', known: false, road: null, ...named }, { id: 'g2', name: '', known: false, road: null, ...named }],
    };
    expect(compare(cityItems(plan), [PAGE]).map(f => [f.kind, f.item])).toEqual([['shown', 'd1'], ['absent', 'g1']]);
  });

  it('leaves out of a dungeon what the party found', () => {
    const r = (id: string, name: string, secret: boolean) => ({ id, kind: 'chamber' as const, name, x: 50, y: 50, size: 'medium' as const, secret, entrance: false, page: null, ...note });
    const plan: DungeonPlan = { version: 1, seed: 1, style: 'built', theme: 'crypt', size: 'small', levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms: [r('r1', 'Cantina', true), r('r2', 'Stanza Murata', false)] }] }], ways: [] };
    const none = { version: 1 as const, explored: [], known: [], found: [] };
    expect(compare(dungeonItems(plan, none), [PAGE]).map(f => [f.kind, f.item])).toEqual([['told', 'r1']]);
    expect(compare(dungeonItems(plan, { ...none, explored: ['r2'], found: ['r1'] }), [PAGE])).toEqual([]);
  });
});

describe('a road named after a place', () => {
  it('needs no line in the page', () => {
    const gate = (id: string, name: string) => ({ id, name, x: 50, y: 50, known: false, road: null, ...note });
    const plan: CityPlan = { ...defaultCity(3), districts: [], gates: [gate('g1', 'Strada per Altacqua'), gate('g2', 'Porta Altacquana')] };
    expect(compare(cityItems(plan), [PAGE], ['Altacqua', 'Il Gallo Cieco']).map(f => f.item)).toEqual(['g2']);
  });
});

describe('a quote of the page', () => {
  const text = publicText([{ title: 'A', known: true, body: 'Il **faro** di [[porto|Porto Scuro]] è\nspento.\n\n## Secrets (DM only)\nSotto c’è una grotta.' }, { title: 'B', known: false, body: 'Il pozzo secco.' }]);
  it('is found through links, bold and line ends', () => {
    expect(isQuoted(text, 'il faro di Porto Scuro è spento')).toBe(true);
    expect(isQuoted(text, 'Il **faro** di [[porto|Porto Scuro]]')).toBe(true);
  });
  it('is not found in secrets, in hidden pages, in part of a word, or when too short', () => {
    for (const q of ['Sotto c’è una grotta', 'Il pozzo secco', 'l faro di Por', 'è', '']) expect(isQuoted(text, q)).toBe(false);
  });
});
