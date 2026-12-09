import { describe, expect, it } from 'vitest';
import { addNewPlaces, CityPlanSchema, cityForPlayers, cityPicture, cleanCityPlan, defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';

const PAGES = new Set(['carda', 'piazza-della-pesa', 'palazzo', 'lair', 'via-bianca']);
const note = { guess: false, reason: 'why' };
const PLAN: CityPlan = {
  version: 1, seed: 7, size: 'medium', walls: true, water: { kind: 'none', angle: 0, harbour: false },
  squares: [{ id: 's1', x: 52, y: 50, ...note }],
  districts: [{ id: 'd1', name: 'La Pesa', kind: 'market', x: 52, y: 50, outside: false, known: true, ...note }, { id: 'd2', name: 'Lo Staio', kind: 'rich', x: 50, y: 34, outside: false, known: false, ...note }],
  gates: [{ id: 'g1', name: 'Porta della Via Bianca', x: 28, y: 52, road: 'via-bianca', known: false, ...note }],
  places: [{ page: 'palazzo', x: 50, y: 41, landmark: 'palace', ...note }, { page: 'lair', x: 60, y: 60, landmark: 'house', ...note }],
  surroundings: [],
};
const clean = (change: object) => cleanCityPlan({ ...PLAN, ...change }, PAGES);

describe('city plan', () => {
  it('keeps a good answer as it is', () => {
    expect(clean({})).toEqual({ plan: PLAN, dropped: [] });
    expect(CityPlanSchema.parse(PLAN)).toEqual(PLAN);
    expect(CityPlanSchema.safeParse(defaultCity(5)).success).toBe(true);
  });

  it('corrects what makes no sense, and says it', () => {
    const { plan, dropped } = clean({
      size: 'huge', walls: 'yes', water: { kind: 'lava', angle: 900 },
      squares: [{ x: 150, y: -3, ...note }, 'x'],
      districts: [{ name: 'X'.repeat(90), kind: 'slum', x: 1, y: 1, ...note }, { name: 'Ok', kind: 'poor', x: 5, y: 5, ...note }],
      gates: [{ name: 'Nord', x: 50, y: 0, road: 'atlantis', ...note }],
      places: [...PLAN.places, { page: 'atlantis', x: 1, y: 1, landmark: 'palace', ...note }, { page: 'palazzo', x: 9, y: 9, landmark: 'inn', ...note }, { page: 'carda', x: 1, y: 1, landmark: 'spaceport', ...note }],
    });
    expect(plan).toMatchObject({ size: 'medium', walls: true, water: { kind: 'none', angle: 180, harbour: false } });
    expect(plan.squares).toEqual([{ id: 's1', x: 100, y: 0, ...note }]);
    expect(plan.districts).toEqual([{ id: 'd1', name: 'Ok', kind: 'poor', x: 5, y: 5, outside: false, known: false, ...note }]);
    expect(plan.gates[0]).toMatchObject({ id: 'g1', road: null, known: false });
    expect(plan.places.map(p => [p.page, p.landmark])).toEqual([['palazzo', 'palace'], ['lair', 'house'], ['carda', 'none']]);
    expect(dropped.join()).toMatch(/atlantis/);
    expect(dropped).toHaveLength(5);
  });

  it('refuses no plan, keeps at least one square, and cuts a huge one', () => {
    expect(() => cleanCityPlan('no', PAGES)).toThrow();
    expect(clean({ squares: [] }).plan.squares).toHaveLength(1);
    const many = Array.from({ length: 90 }, (_, i) => ({ name: `D${i}`, kind: 'homes', x: i % 100, y: 50, ...note }));
    const { plan } = clean({ districts: many, squares: Array(9).fill(PLAN.squares[0]), gates: Array(20).fill(PLAN.gates[0]) });
    expect([plan.districts.length, plan.squares.length, plan.gates.length]).toEqual([40, 4, 8]);
    expect(new Set(plan.districts.map(d => d.id)).size).toBe(40);
    expect(CityPlanSchema.safeParse(plan).success).toBe(true);
  });

  it('adds new places and moves nothing', () => {
    const idea: CityPlan = { ...PLAN, seed: 9, walls: false, districts: [], gates: [], places: [{ ...PLAN.places[0], x: 1 }, { page: 'piazza-della-pesa', x: 52, y: 50, landmark: 'none', ...note }] };
    expect(addNewPlaces(PLAN, idea)).toEqual({ ...PLAN, places: [...PLAN.places, idea.places[1]] });
  });

  it('leaves players the layout, without hidden places and unknown names', () => {
    const seen = cityForPlayers(PLAN, page => page !== 'lair');
    expect(seen.places.map(p => p.page)).toEqual(['palazzo']);
    expect(seen.districts.map(d => [d.id, d.name, d.x])).toEqual([['d1', 'La Pesa', 52], ['d2', '', 50]]);
    expect(seen.gates.map(g => [g.name, g.road])).toEqual([['', null]]);
    expect(JSON.stringify(seen)).not.toMatch(/lair|Staio|Bianca|why/);
  });

  it('reads a plan saved before surroundings', () => {
    const old: Partial<CityPlan> = structuredClone(PLAN);
    delete old.surroundings;
    expect(CityPlanSchema.parse(old).surroundings).toEqual([]);
    expect(CityPlanSchema.parse({ ...PLAN, size: 'village' }).size).toBe('village');
  });

  it('keeps surroundings of the wiki, once across places, and cuts too many', () => {
    const pans = { kind: 'salt-pans', x: 50, y: 85, size: 'large', page: 'lair', ...note };
    const { plan, dropped } = clean({
      surroundings: [pans, { ...pans, kind: 'fields', page: null }, { ...pans, kind: 'lava' }, { ...pans, page: 'atlantis' }],
    });
    expect(plan.places.map(p => p.page)).toEqual(['palazzo']);
    expect(plan.surroundings.map(l => [l.id, l.kind, l.page])).toEqual([['l1', 'salt-pans', 'lair'], ['l2', 'fields', null], ['l3', 'salt-pans', null]]);
    expect(dropped).toEqual(expect.arrayContaining(['lair: a second time', 'a surrounding that makes no sense', 'atlantis: not in the wiki']));
    const many = clean({ surroundings: Array(40).fill({ ...pans, page: null }) });
    expect(many.plan.surroundings).toHaveLength(30);
  });

  it('adds new surroundings with a page and moves nothing', () => {
    const current = { ...PLAN, surroundings: [{ id: 'l1', kind: 'wood' as const, x: 10, y: 10, size: 'small' as const, page: null, ...note }] };
    const idea = { ...PLAN, surroundings: [{ id: 'l1', kind: 'salt-pans' as const, x: 50, y: 90, size: 'large' as const, page: 'via-bianca', ...note }, { id: 'l2', kind: 'fields' as const, x: 1, y: 1, size: 'small' as const, page: null, ...note }] };
    expect(addNewPlaces(current, idea).surroundings.map(l => [l.id, l.kind, l.page])).toEqual([['l1', 'wood', null], ['l2', 'salt-pans', 'via-bianca']]);
  });

  it('leaves players the surroundings they may know', () => {
    const plan = { ...PLAN, surroundings: [{ id: 'l1', kind: 'graveyard' as const, x: 80, y: 20, size: 'small' as const, page: 'lair', ...note }, { id: 'l2', kind: 'fields' as const, x: 20, y: 80, size: 'large' as const, page: null, ...note }] };
    const players = cityForPlayers(plan, page => page !== 'lair');
    expect(players.surroundings.map(l => [l.id, l.reason])).toEqual([['l2', '']]);
    expect(cityPicture(plan).surroundings.every(l => l.reason === '' && !l.guess)).toBe(true);
  });

  describe('castles', () => {
    it('reads plans saved before castles, with no moat', () => {
      // No field added to the plans saved before, nor to their key
      expect(CityPlanSchema.parse(PLAN)).toEqual(PLAN);
      expect('moat' in CityPlanSchema.parse(PLAN)).toBe(false);
      expect('moat' in cleanCityPlan({ ...PLAN, moat: false }, PAGES).plan).toBe(false);
    });

    it('keeps a castle, its moat and its buildings', () => {
      const places = (['stable', 'barracks', 'chapel', 'hall', 'keep', 'tower'] as const).map((landmark, i) => ({ page: ['palazzo', 'lair', 'piazza-della-pesa', 'carda', 'via-bianca', 'torre'][i], x: 40 + i * 3, y: 50, landmark, ...note }));
      const castle = { ...PLAN, size: 'castle', moat: true, districts: [], places };
      expect(CityPlanSchema.safeParse(castle).success).toBe(true);
      const { plan } = cleanCityPlan(castle, new Set([...PAGES, 'torre']));
      expect(plan).toMatchObject({ size: 'castle', moat: true });
      expect(plan.places.map(p => p.landmark)).toEqual(['stable', 'barracks', 'chapel', 'hall', 'keep', 'tower']);
    });

    it('starts a castle by hand with its wall, one gate and no districts', () => {
      const castle = defaultCity(3, 'castle');
      expect(CityPlanSchema.safeParse(castle).success).toBe(true);
      expect(castle).toMatchObject({ size: 'castle', walls: true, districts: [] });
      expect(castle.moat).toBeUndefined();
      expect(castle.gates).toHaveLength(1);
      expect(defaultCity(3).size).toBe('medium');
    });
  });
});
