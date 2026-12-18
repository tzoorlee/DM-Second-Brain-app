import { describe, expect, it } from 'vitest';
import { placeNames } from '../src/app/components/atlas/names';

const SHEET = { w: 1000, h: 700 };
const at = (id: string, name: string, x: number, y: number, w = 12, h = 12) => ({ id, name, box: { x, y, w, h } });

describe('names over a dungeon', () => {
  it('stand on the lower wall, clear of the middle of the room', () => {
    const names = placeNames([at('r1', 'Atrio', 30, 40)], SHEET);
    expect(names.get('r1')).toMatchObject({ x: 30, y: 46 });
    expect(names.get('r1')!.width).toBeLessThan(120);
  });

  it('go to the upper wall when the lower would cover a name', () => {
    const names = placeNames([at('r1', 'Sala del Trono', 30, 40), at('r2', 'Cripta del Priore', 31, 52)], SHEET);
    const [a, b] = [names.get('r1')!, names.get('r2')!];
    expect(Math.abs(a.y - b.y) * 7).toBeGreaterThan(20);
  });

  it('wrap a long name on two lines, in about the room’s width', () => {
    const name = 'Camera dell’Idolo del Sale Nero';
    const { width } = placeNames([at('r1', name, 50, 50)], SHEET).get('r1')!;
    expect(width).toBeGreaterThan(name.length * 6.6 / 2);
    expect(width).toBeLessThan(name.length * 6.6);
  });

  it('leave every name the width it has on screen, whatever its letters', () => {
    // As measured in the browser, with the dashed border of a name players don't know
    for (const [name, measured] of [['Common room', 100], ['Storeroom', 76], ['Camera da letto', 108], ['Magazzino', 78], ['Guard room', 86]] as const) {
      const { width } = placeNames([at('r1', name, 50, 50, 40, 40)], SHEET).get('r1')!;
      expect(width, name).toBeGreaterThanOrEqual(measured);
      expect(width, name).toBeLessThan(measured + 14);
    }
  });

  it('cover no more of a small room with two lines than with one', () => {
    const rooms = (name: string) => [at('r1', name, 50, 50, 4, 6)];
    const [one, two] = ['Atrio', 'Cappella del Priore Dimenticato'].map(n => placeNames(rooms(n), SHEET).get('r1')!);
    // Lines are 18 pixels high: the first is on the wall, the second out of the room
    expect((two.y - one.y) * 7).toBeCloseTo(9, 5);
  });

  it('do not depend on the order of the rooms, and stay on the sheet', () => {
    const rooms = [at('r1', 'Sala', 3, 97), at('r2', 'Pozzo dei Sussurri', 4, 88), at('r3', '', 50, 50), at('r4', 'Cella', 98, 4)];
    const names = placeNames(rooms, SHEET);
    expect([...placeNames([...rooms].reverse(), SHEET)].sort()).toEqual([...names].sort());
    for (const { x, y, width } of names.values()) {
      expect(x * 10 - width / 2).toBeGreaterThanOrEqual(0);
      expect(x * 10 + width / 2).toBeLessThanOrEqual(1000);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(100);
    }
    expect(placeNames(rooms, { w: 0, h: 0 }).size).toBe(4);
  });
});
