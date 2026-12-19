import { describe, expect, it } from 'vitest';
import { forPlayers } from '../src/app/utils/region/check';
import { drawRegion, inWater } from '../src/app/utils/region/draw';
import { AREA_KINDS, Area, Geography, MARKS, Place } from '../src/app/utils/region/geography';

const note = { guess: false, reason: 'secret-reason' };
const place = (page: string, x: number, y: number, mark: Place['mark'] = 'village'): Place => ({ page, x, y, mark, ...note });
const square = (id: string, kind: Area['kind'], x: number, y: number, size: number, page: string | null = null): Area =>
  ({ id, kind, page, points: [[x, y], [x + size, y], [x + size, y + size], [x, y + size]], ...note });
const land = (change: Partial<Geography> = {}): Geography => ({ version: 1, seed: 7, km: 60, ground: 'temperate', places: [], areas: [], lines: [], ...change });
const symbols = (svg: string) => svg.match(/<use [^>]*>/g) ?? [];

describe('region drawing', () => {
  it('depends on the geography and the seed only', () => {
    const g = land({ areas: [square('a1', 'wood', 10, 10, 60)] });
    expect(drawRegion(g)).toBe(drawRegion(structuredClone(g)));
    expect(drawRegion({ ...g, seed: 8 })).not.toBe(drawRegion(g));
  });

  it('draws every kind of land and every mark', () => {
    const empty = drawRegion(land());
    for (const kind of AREA_KINDS) expect(drawRegion(land({ areas: [square('a1', kind, 20, 20, 50)] })), kind).not.toBe(empty);
    // Read as XML when it becomes a picture: no attribute without a value, none twice
    for (const tag of drawRegion(land({ areas: AREA_KINDS.map((kind, i) => square(`a${i}`, kind, (i % 4) * 25, Math.floor(i / 4) * 30, 22)), places: MARKS.map((m, i) => place(m, i * 9, 95, m)), lines: [{ id: 'l1', kind: 'river', page: null, from: null, to: null, via: [[1, 1], [90, 90]], ...note }] })).match(/<[a-zA-Z][^>]*>/g)!) {
      const names = [...tag.matchAll(/ ([\w:-]+)="[^"]*"/g)].map(m => m[1]);
      expect(tag.replace(/ [\w:-]+="[^"]*"/g, ''), tag).toMatch(/^<\w+ ?\/?>$/);
      expect(new Set(names).size, tag).toBe(names.length);
    }
    const bare = drawRegion(land({ places: [place('x', 50, 50, 'none')] }));
    const drawn = MARKS.filter(m => m !== 'none').map(mark => drawRegion(land({ places: [place('x', 50, 50, mark)] })));
    for (const svg of drawn) expect(svg.length).toBeGreaterThan(bare.length);
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it('never writes a name or a reason', () => {
    const svg = drawRegion(land({
      places: [place('vetralba', 30, 40), place('carda', 70, 40)], areas: [square('a1', 'pans', 30, 50, 20, 'secca')],
      lines: [{ id: 'l1', kind: 'road', page: 'via-bianca', from: 'vetralba', to: 'carda', via: [], ...note }],
    }));
    expect(svg).not.toMatch(/<text|vetralba|carda|secca|via-bianca|secret-reason|NaN|undefined/);
  });

  it('changes only what is near a change', () => {
    const areas = [square('a1', 'wood', 0, 0, 30), square('a2', 'hills', 65, 60, 30)];
    const before = new Set(symbols(drawRegion(land({ areas, places: [place('x', 15, 15)] }))));
    const after = new Set(symbols(drawRegion(land({ areas, places: [place('x', 20, 20)] }))));
    const changed = [...before].filter(s => !after.has(s)).concat([...after].filter(s => !before.has(s)));
    expect(before.size).toBeGreaterThan(60);
    expect(changed.length).toBeGreaterThan(0);
    for (const s of changed) expect(Number(/translate\(([-\d.]+)/.exec(s)![1])).toBeLessThan(450);
  });

  it('draws for players as if hidden places had never been there', () => {
    const areas = [square('a1', 'wood', 10, 10, 70)];
    const shown = { places: [place('a', 20, 30), place('b', 80, 30)], areas, lines: [{ id: 'l1', kind: 'road' as const, page: null, from: 'a', to: 'b', via: [], ...note }] };
    const full = land({
      places: [...shown.places, place('lair', 50, 60, 'cave')], areas: [...areas, square('a2', 'marsh', 40, 50, 20, 'lair')],
      lines: [...shown.lines, { id: 'l2', kind: 'path', page: null, from: 'a', to: 'lair', via: [], ...note }],
    });
    const players = drawRegion(forPlayers(full, page => page !== 'lair'));
    expect(players).toBe(drawRegion(land(shown)));
    expect(players).not.toBe(drawRegion(full));
  });

  it('knows which places are in the water', () => {
    const g = land({ areas: [square('a1', 'wood', 0, 0, 100), square('a2', 'lake', 30, 30, 40)] });
    expect(inWater(g, [place('x', 50, 50), place('y', 5, 5)])).toEqual(['x']);
  });

  it('takes a river that stops near the water into it', () => {
    const river = (x: number) => land({ areas: [square('a1', 'sea', -20, -20, 50)], lines: [{ id: 'l1', kind: 'river', page: null, from: null, to: null, via: [[80, 10], [x, 10]], ...note }] });
    const left = (g: Geography) => Math.min(...[...drawRegion(g).matchAll(/class="river" d="([^"]*)"/g)].flatMap(m => m[1].split(/[ML]/).filter(Boolean).map(p => Number(p.split(' ')[0]))));
    expect(left(river(34))).toBeLessThan(470);
    expect(left(river(60))).toBeGreaterThan(850);
  });

  it('stays quick with the largest geography', () => {
    const areas = Array.from({ length: 60 }, (_, i): Area => ({
      id: `a${i}`, kind: AREA_KINDS[i % AREA_KINDS.length], page: null, ...note,
      points: Array.from({ length: 40 }, (_, k): [number, number] => [50 + 60 * Math.cos(k * 2.4 + i), 50 + 60 * Math.sin(k * 2.4 + i)]),
    }));
    const places = Array.from({ length: 100 }, (_, i) => place(`p${i}`, (i * 37) % 100, (i * 61) % 100));
    const lines = places.map((p, i) => ({ id: `l${i}`, kind: 'road' as const, page: null, from: p.page, to: `p${(i + 1) % 100}`, via: [], ...note }));
    const start = performance.now();
    drawRegion(land({ areas, places, lines }));
    expect(performance.now() - start).toBeLessThan(1000);
    const zigzag = lines.map((l, i) => ({ ...l, via: Array.from({ length: 30 }, (_, k): [number, number] => [k % 2 ? 110 : -10, (k * 13 + i) % 100]) }));
    const again = performance.now();
    drawRegion(land({ lines: zigzag, places }));
    expect(performance.now() - again).toBeLessThan(3000);
  });
});
