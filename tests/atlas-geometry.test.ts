import { describe, expect, it } from 'vitest';
import { clampZoom, fitWidth, missingPlaces, pagesToPin, scrollAfterZoom, toPercent } from '../src/app/components/atlas/geometry';
import type { EntitySummary } from '../src/app/utils/search';

describe('atlas geometry', () => {
  it('fits a wide and a tall image', () => {
    expect(fitWidth({ w: 800, h: 600 }, { w: 1600, h: 400 })).toBe(800);
    expect(fitWidth({ w: 800, h: 600 }, { w: 500, h: 1000 })).toBe(300);
    expect(fitWidth({ w: 800, h: 600 }, { w: 0, h: 0 })).toBe(0);
  });

  it('limits the zoom', () => {
    expect([0.2, 3, 20].map(clampZoom)).toEqual([1, 3, 8]);
  });

  it('keeps the point under the pointer still', () => {
    // The pointer at 300 is on the middle of the map, which now runs from 100 to 700
    expect(scrollAfterZoom(300, 0.5, { start: 100, size: 600 })).toBe(100);
    expect(scrollAfterZoom(400, 0.5, { start: 100, size: 600 })).toBe(0);
  });

  it('turns a point into a percentage inside the map', () => {
    expect([100, 350, 600, 90, 700, 123].map(c => toPercent(c, 100, 500))).toEqual([0, 50, 100, 0, 100, 4.6]);
  });

  it('lists the pages to pin: missing places, those inside the map first', () => {
    const page = (slug: string, type: string, fields = {}): EntitySummary => ({ title: slug, relativePath: `x/${slug}.md`, frontmatter: { type, ...fields } });
    const entities = [
      page('carda', 'city'), page('anna', 'npc', { location: '[[vetralba]]' }), page('zecca', 'location', { location: '[[Vetralba|il borgo]]' }),
      page('argine', 'dungeon', { location: ['[[vetralba]]'] }), page('pesce', 'location', { location: '[[vetralba]]' }), page('secca', 'region', { region: '[[altrove]]' }), page('vetralba', 'city'),
    ];
    const map = { place: { page: 'vetralba' }, pins: [{ page: 'pesce' }] };
    expect(missingPlaces(entities, map).map(e => e.title)).toEqual(['argine', 'zecca', 'carda', 'secca']);
    expect(missingPlaces(entities, { place: null, pins: [] }).map(e => e.title)).toEqual(['argine', 'carda', 'pesce', 'secca', 'vetralba', 'zecca']);
    expect(pagesToPin(entities, map, ' A').map(e => e.title)).toEqual(['argine', 'carda', 'secca', 'vetralba', 'zecca', 'anna']);
  });
});
