import { describe, expect, it } from 'vitest';
import { addArea, addLine, addPlace, change, insertPoint, moveArea, movePlace, movePoint, redo, remove, removePoint, setEnd, start, toFront, undo } from '../src/app/components/atlas/region-edit';
import { GeographySchema } from '../src/app/utils/region/check';
import type { Geography } from '../src/app/utils/region/geography';

const note = { guess: true, reason: 'why' };
const LAND: Geography = {
  version: 1, seed: 7, km: 60, ground: 'dry',
  places: [{ page: 'carda', x: 80, y: 36, mark: 'city', ...note }, { page: 'lair', x: 20, y: 80, mark: 'cave', ...note }],
  areas: [{ id: 'a1', kind: 'wood', page: null, points: [[0, 0], [9, 0], [0, 9]], ...note }, { id: 'a2', kind: 'sea', page: null, points: [[50, 50], [118, 50], [50, 60]], ...note }],
  lines: [{ id: 'l1', kind: 'path', page: null, from: 'carda', to: 'lair', via: [[50, 50]], ...note }],
};
const valid = (g: Geography) => {
  expect(GeographySchema.safeParse(g).success).toBe(true);
  return g;
};

describe('editing a land', () => {
  it('undoes and redoes', () => {
    const [b, c] = [{ ...LAND, seed: 2 }, { ...LAND, seed: 3 }];
    let h = change(change(start(LAND), b), c);
    h = undo(undo(undo(h)));
    expect(h.now).toBe(LAND);
    expect(redo(redo(redo(h))).now).toBe(c);
    expect(redo(change(h, c)).now).toBe(c);
    expect(change(start(LAND), LAND).past).toEqual([]);
    for (let i = 0; i < 150; i++) h = change(h, { ...LAND, seed: i + 1 });
    expect(h.past).toHaveLength(100);
  });

  it('moves things inside their limits; a moved guess is no longer one', () => {
    expect(valid(movePlace(LAND, 'carda', 130, -4)).places[0]).toMatchObject({ x: 100, y: 0, guess: false });
    expect(valid(movePoint(LAND, 'a1', 1, [500, 5])).areas[0].points).toEqual([[0, 0], [120, 5], [0, 9]]);
    expect(valid(movePoint(LAND, 'l1', 0, [40, 41])).lines[0].via).toEqual([[40, 41]]);
    // The whole area stops at the limit and keeps its shape
    expect(valid(moveArea(LAND, 'a2', 10, 5)).areas[1].points).toEqual([[52, 55], [120, 55], [52, 65]]);
  });

  it('adds and removes points, and never too many of either', () => {
    expect(valid(insertPoint(LAND, 'a1', 1, [5, 5])).areas[0].points).toEqual([[0, 0], [5, 5], [9, 0], [0, 9]]);
    expect(removePoint(LAND, 'a1', 0)).toBe(LAND);
    expect(valid(removePoint(LAND, 'l1', 0)).lines[0].via).toEqual([]);
    let g = LAND;
    for (let i = 0; i < 60; i++) g = insertPoint(g, 'a1', 0, [i, i]);
    expect(valid(g).areas[0].points).toHaveLength(40);
  });

  it('removes a place with its roads', () => {
    const g = valid(remove(LAND, 'lair'));
    expect(g.places.map(p => p.page)).toEqual(['carda']);
    expect(g.lines).toEqual([]);
    expect(remove(LAND, 'a1').areas.map(a => a.id)).toEqual(['a2']);
    expect(remove(LAND, 'l1').lines).toEqual([]);
  });

  it('adds things that can be saved', () => {
    expect(valid(addPlace(LAND, 'inn', 'location')).places[2]).toMatchObject({ page: 'inn', x: 50, y: 50, mark: 'none', guess: false });
    expect(addPlace(LAND, 'x', 'city').places[2].mark).toBe('city');
    expect(addPlace(LAND, 'carda', 'city')).toBe(LAND);
    expect(valid(addArea(LAND)).areas[2].id).toBe('a3');
    expect(valid(addLine(LAND, 'river')).lines[1]).toMatchObject({ id: 'l2', kind: 'river', from: null });
    expect(toFront(LAND, 'a1').areas.map(a => a.id)).toEqual(['a2', 'a1']);
  });

  it('ties and unties the ends of a road', () => {
    expect(valid(setEnd(LAND, 'l1', 'to', null)).lines[0]).toMatchObject({ from: 'carda', to: null, via: [[50, 50], [20, 80]] });
    expect(setEnd(LAND, 'l1', 'to', 'carda')).toBe(LAND);
    const free = valid(addLine(LAND, 'road'));
    expect(valid(setEnd(free, 'l2', 'from', 'lair')).lines[1]).toMatchObject({ from: 'lair', via: free.lines[1].via.slice(1) });
  });
});
