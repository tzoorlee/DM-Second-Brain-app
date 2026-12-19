import { describe, expect, it } from 'vitest';
import { districtLabel, fixedLabel, MapLabel, pinLabel, placeLabels } from '../src/app/components/atlas/labels';

const SHEET = { w: 1080, h: 720 };
const pin = (id: string, x: number, y: number, above = true, w = SHEET.w) => pinLabel(id, { x, y }, id, above, w);

// The pairs of names that share some of the picture
function overlaps(labels: MapLabel[], sheet = SHEET): string[] {
  const placed = placeLabels(labels, sheet);
  const boxes = labels.map(l => {
    const { dx, dy } = placed.get(l.id)!;
    return { id: l.id, x: (l.x / 100) * sheet.w + dx, y: (l.y / 100) * sheet.h + dy, w: l.w, h: l.h };
  });
  return boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2).map(b => `${a.id} / ${b.id}`));
}

describe('names over a map', () => {
  it('stay over their place when there is room', () => {
    const { dx, spot, lead } = placeLabels([pin('Altacqua', 42, 45)], SHEET).get('Altacqua')!;
    expect([dx, spot, lead]).toEqual([0, 0, null]);
  });

  it('do not overlap on places close to each other', () => {
    expect(overlaps([pin('Pietrafonda', 45, 22), pin('Grotta dei Sussurri', 52, 21)])).toEqual([]);
  });

  it('do not overlap in a crowd, and say with a line whose they are', () => {
    const crowd = Array.from({ length: 12 }, (_, i) => pin(`Un luogo con un nome lungo ${i}`, 50 + (i % 4), 50 + Math.floor(i / 4)));
    expect(overlaps(crowd)).toEqual([]);
    expect([...placeLabels(crowd, SHEET).values()].some(p => p.lead)).toBe(true);
  });

  it('do not overlap at the same point, nor on a small map', () => {
    const same = ['a', 'b', 'c', 'd'].map(id => pin(`Luogo ${id}`, 50, 50, true, 500));
    expect(overlaps(same, { w: 500, h: 333 })).toEqual([]);
  });

  it('stay on the picture', () => {
    const corners = [pin('Rocca dei Corvi', 1, 1), pin('Portoscuro', 99, 99), pin('Querciabassa', 99, 1, false), pin('Mulinaccio', 1, 99, false)];
    const placed = placeLabels(corners, SHEET);
    for (const l of corners) {
      const { dx, dy } = placed.get(l.id)!;
      expect((l.x / 100) * SHEET.w + dx - l.w / 2, l.id).toBeGreaterThanOrEqual(-1);
      expect((l.x / 100) * SHEET.w + dx + l.w / 2, l.id).toBeLessThanOrEqual(SHEET.w + 1);
      expect((l.y / 100) * SHEET.h + dy - l.h / 2, l.id).toBeGreaterThanOrEqual(-1);
      expect((l.y / 100) * SHEET.h + dy + l.h / 2, l.id).toBeLessThanOrEqual(SHEET.h + 1);
    }
  });

  it('on a picture stay beside their point, on the other side near the right edge', () => {
    const placed = placeLabels([pin('Altacqua', 30, 30, false), pin('Portoscuro', 97, 60, false)], SHEET);
    expect([placed.get('Altacqua')!.spot, placed.get('Portoscuro')!.spot]).toEqual([0, 1]);
  });

  it('keep off districts, gates, the Party flag and names that do not move', () => {
    const labels = [districtLabel('Riva', { x: 50, y: 50 }, 'Riva'), districtLabel('Porta Nord', { x: 50, y: 51 }, 'Porta Nord', true), fixedLabel('flag', { x: 50, y: 47 }, 64, 22), pin('Il Gallo Cieco', 50, 52), pin('Tempio', 51, 50)];
    expect(overlaps(labels)).toEqual([]);
    expect(placeLabels(labels, SHEET).get('flag')).toMatchObject({ dx: 0, dy: 0 });
  });

  it('do not depend on the order of the places', () => {
    const labels = [pin('Uno', 50, 50), pin('Due', 51, 50), pin('Tre', 52, 51), pin('Quattro', 50, 52)];
    const sorted = (all: MapLabel[]) => [...placeLabels(all, SHEET)].sort(([a], [b]) => (a < b ? -1 : 1));
    expect(sorted([...labels].reverse())).toEqual(sorted(labels));
    expect(placeLabels(labels, { w: 0, h: 0 }).size).toBe(0);
  });
});
