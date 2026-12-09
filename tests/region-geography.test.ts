import { describe, expect, it } from 'vitest';
import { addNew, cleanGeography, forPlayers, GeographySchema } from '../src/app/utils/region/check';
import { Geography, linePoints } from '../src/app/utils/region/geography';

const PAGES = new Set(['vetralba', 'carda', 'vasca-vuota', 'secca', 'via-bianca']);
const note = { guess: false, reason: 'because' };
const base: Geography = {
  version: 1, seed: 7, km: 60, ground: 'temperate',
  places: [{ page: 'vetralba', x: 30, y: 45, mark: 'village', ...note }, { page: 'carda', x: 80, y: 36, mark: 'city', ...note }],
  areas: [{ id: 'a1', kind: 'salt', page: 'secca', points: [[-20, 70], [120, 70], [50, 120]], ...note }],
  lines: [{ id: 'l1', kind: 'road', page: 'via-bianca', from: 'vetralba', to: 'carda', via: [[55, 42]], ...note }],
};
const clean = (change: object) => cleanGeography({ ...base, ...change }, PAGES);

describe('region geography', () => {
  it('keeps a good answer as it is', () => {
    expect(clean({})).toEqual({ geography: base, dropped: [] });
    expect(GeographySchema.parse(base)).toEqual(base);
    expect(linePoints(base, base.lines[0])).toEqual([[30, 45], [55, 42], [80, 36]]);
  });

  it('drops what makes no sense, and says it', () => {
    const { geography, dropped } = clean({
      km: -3, ground: 'lava',
      places: [...base.places, { page: 'atlantis', x: 1, y: 1, mark: 'city', ...note }, { page: 'Vetralba', x: 9, y: 9, mark: 'city', ...note }, { page: 'secca', x: 150, y: -5, mark: 'spaceport', ...note }, 7],
      areas: [{ kind: 'lava', page: null, points: [[0, 0], [1, 1], [2, 2]], ...note }, { kind: 'wood', page: 'atlantis', points: [[0, 0], [900, 1], [2, -900]], ...note }, { kind: 'wood', page: null, points: [[0, 0]], ...note }],
      lines: [{ kind: 'road', page: null, from: 'vetralba', to: 'atlantis', via: [], ...note }, { kind: 'river', page: null, from: null, to: null, via: [[1, 1]], ...note }, { kind: 'road', page: null, from: 'carda', to: 'carda', via: [], ...note }, { kind: 'path', page: null, from: 'secca', to: 'carda', via: [], ...note }],
    });
    expect(geography.places.map(p => [p.page, p.x, p.y, p.mark])).toEqual([['vetralba', 30, 45, 'village'], ['carda', 80, 36, 'city'], ['secca', 100, 0, 'none']]);
    expect(geography.areas).toEqual([{ id: 'a1', kind: 'wood', page: 'atlantis', points: [[0, 0], [120, 1], [2, -20]], ...note }]);
    expect(geography.lines).toMatchObject([{ id: 'l1', kind: 'path', from: 'secca', to: 'carda' }]);
    expect(geography).toMatchObject({ km: 100, ground: 'temperate' });
    expect(dropped).toHaveLength(9);
    expect(dropped.join()).toContain('atlantis');
  });

  it('refuses an answer that is not a geography, and limits a huge one', () => {
    expect(() => cleanGeography('no', PAGES)).toThrow();
    const areas = Array.from({ length: 90 }, () => ({ kind: 'wood', page: null, points: Array.from({ length: 80 }, (_, i) => [i, i]), ...note }));
    const { geography } = clean({ areas });
    expect(geography.areas).toHaveLength(60);
    expect(geography.areas[0].points).toHaveLength(40);
    expect(new Set(geography.areas.map(a => a.id)).size).toBe(60);
    expect(GeographySchema.safeParse(geography).success).toBe(true);
  });

  it('adds what is new and moves nothing', () => {
    const idea: Geography = {
      ...base, seed: 99, km: 5, areas: [],
      places: [{ ...base.places[0], x: 1 }, base.places[1], { page: 'vasca-vuota', x: 23, y: 87, mark: 'none', ...note }],
      lines: [{ ...base.lines[0], via: [] }, { id: 'l1', kind: 'path', page: null, from: 'vetralba', to: 'vasca-vuota', via: [], ...note }],
    };
    const next = addNew(base, idea);
    expect(next).toEqual({ ...base, places: [...base.places, idea.places[2]], lines: [...base.lines, { ...idea.lines[1], id: 'l2' }] });
    // A place that was taken off by the DM is not a road's end
    expect(addNew({ ...base, places: [base.places[0]], lines: [] }, { ...idea, places: [idea.places[2]], lines: [{ ...idea.lines[1], from: 'carda' }] }).lines).toEqual([]);
  });

  it('leaves no trace of hidden pages for players', () => {
    const hidden = new Set(['vasca-vuota', 'secca']);
    const full: Geography = {
      ...base,
      places: [...base.places, { page: 'vasca-vuota', x: 23, y: 87, mark: 'ruin', guess: true, reason: 'vasca-vuota' }],
      areas: [...base.areas, { id: 'a2', kind: 'wood', page: null, points: [[0, 0], [9, 0], [0, 9]], guess: true, reason: 'near the vasca-vuota' }],
      lines: [
        ...base.lines, { id: 'l2', kind: 'path', page: null, from: 'vetralba', to: 'vasca-vuota', via: [], ...note },
        { id: 'l3', kind: 'path', page: null, from: 'vasca-vuota', to: null, via: [[1, 1]], ...note }, { id: 'l4', kind: 'river', page: 'secca', from: null, to: null, via: [[1, 1], [2, 2]], ...note },
      ],
    };
    const seen = forPlayers(full, page => !hidden.has(page));
    expect(seen.places.map(p => p.page)).toEqual(['vetralba', 'carda']);
    expect(seen.areas.map(a => a.id)).toEqual(['a2']);
    expect(seen.lines.map(l => l.id)).toEqual(['l1']);
    expect(JSON.stringify(seen)).not.toMatch(/vasca-vuota|secca|because/);
  });
});
