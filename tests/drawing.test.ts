import { describe, expect, it } from 'vitest';
import { knownToPlayers, mapOf, startDrawing, wholeNumber } from '../src/app/components/atlas/drawing';
import type { MapView } from '../src/app/utils/atlas';
import { Entity, isPlayerVisible } from '../src/app/utils/wiki';

const page = (relativePath: string, frontmatter: Record<string, unknown> = { type: 'city' }) => ({ title: 'Carda', relativePath, frontmatter, body: '' }) as Entity;
const map = (slug: string, extra: Partial<MapView> = {}) => ({ id: slug, name: slug, place: { page: slug, title: slug, relativePath: `a/${slug}.md` }, pins: [], v: 0, up: null, ...extra }) as MapView;
const drawing = { generator: 'city' as const, name: 'Carda', people: 900, choices: ['walls'], seed: 5 };

describe('drawing a place', () => {
  it('knows which pages players see, like the server', () => {
    const pages = [page('a/x.md'), page('a/x.md', { pg_known: false }), page('a/x.md', { type: 'secret' }), page('secrets/x.md')];
    expect(pages.map(knownToPlayers)).toEqual([true, false, false, false]);
    expect(pages.map(knownToPlayers)).toEqual(pages.map(isPlayerVisible));
  });

  it('starts from the map, or from the page, and never from a secret name', () => {
    expect(startDrawing(page('a/carda.md'), null)).toMatchObject({ generator: 'city', name: 'Carda', people: null, choices: [] });
    expect(startDrawing(page('a/carda.md'), map('carda', { drawing }))).toEqual(drawing);
    const hidden = page('a/carda.md', { type: 'city', pg_known: false });
    expect(startDrawing(hidden, null).name).toBe('');
    expect(startDrawing(hidden, map('carda', { drawing }))).toEqual({ ...drawing, name: '' });
  });

  it('finds the map of a page by file name, as the atlas does', () => {
    expect(mapOf(page('b/Carda.md'), [map('x'), map('carda')])?.id).toBe('carda');
    expect(mapOf(page('b/carda.md'), [map('x')])).toBeNull();
  });

  it('reads whole numbers in range only', () => {
    expect(['42', '', '0', '1.5', '101', 'x'].map(t => wholeNumber(t, 100))).toEqual([42, null, null, null, null, null]);
  });
});
