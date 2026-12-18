import { describe, expect, it } from 'vitest';
import { defaultInterior, interiorForPlayers } from '../src/app/utils/interior/check';
import { AROUND, drawInterior, floorFrames, interiorWarnings, roomBoxes, toPicture } from '../src/app/utils/interior/draw';
import { BUILDING_SIZES, BUILDINGS, InteriorPlan } from '../src/app/utils/interior/plan';

const balanced = (svg: string) => {
  const stack: string[] = [];
  for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name);
    else if (stack.pop() !== name) return false;
  }
  return stack.length === 0;
};

describe('interior drawing', () => {
  it('draws every kind as clean SVG without text, the same each time', () => {
    for (const kind of BUILDINGS) {
      const plan = defaultInterior(kind, 11);
      const svg = drawInterior(plan);
      expect(balanced(svg)).toBe(true);
      expect(svg).not.toMatch(/<text|NaN|undefined/);
      expect(svg).toContain('width="3000" height="2000"');
      expect(drawInterior(plan)).toBe(svg);
    }
  });

  it('shows players no secret door and the same outline', () => {
    const base = defaultInterior('manor', 12);
    const plan: InteriorPlan = { ...base, floors: base.floors.map(f => ({ ...f, rooms: f.rooms.map(r => (r.kind === 'study' ? { ...r, secret: true } : r)) })) };
    const dm = drawInterior(plan);
    const players = drawInterior(interiorForPlayers(plan, () => true));
    expect(dm).toContain('#top-secret-door');
    expect(players).not.toContain('#top-secret-door');
    const outlines = (svg: string) => [...svg.matchAll(/<path class="outline" d="([^"]+)"/g)].map(m => m[1]);
    expect(outlines(players)).toEqual(outlines(dm));
  });

  it('lays the floors out lowest first, as large as they can be, apart enough for their ink', () => {
    const base = defaultInterior('tavern', 13);
    const frames = floorFrames(base);
    expect(frames.map(f => f.level)).toEqual(['cellar', 'ground', 'upper']);
    for (const kind of BUILDINGS)
      for (const size of BUILDING_SIZES) {
        const plan = { ...defaultInterior(kind, 13), size };
        const all = floorFrames(plan);
        expect(all[0].w).toBeGreaterThanOrEqual(floorFrames(plan, 1)[0].w * 0.97);
        const px = all.map(f => ({ x0: f.x * 30 - AROUND, y0: f.y * 20 - AROUND, x1: (f.x + f.w) * 30 + AROUND, y1: (f.y + f.h) * 20 + AROUND }));
        px.forEach((p, i) => {
          expect(p.x0 >= 0 && p.y0 >= 0 && p.x1 <= 3000 && p.y1 <= 2000, `${kind} ${size}`).toBe(true);
          for (const o of px.slice(i + 1)) expect(p.x0 < o.x1 && o.x0 < p.x1 && p.y0 < o.y1 && o.y0 < p.y1, `${kind} ${size}`).toBe(false);
        });
      }
    const secret: InteriorPlan = { ...base, floors: base.floors.map(f => (f.level === 'cellar' ? { ...f, secret: true } : f)) };
    expect(floorFrames(interiorForPlayers(secret, () => true)).map(f => f.level)).toEqual(['ground', 'upper']);
    const ground = frames[1];
    const [x, y] = toPicture(base, ground.id, [50, 50]);
    expect(Math.abs(x - (ground.x + ground.w / 2))).toBeLessThan(0.01);
    expect(Math.abs(y - (ground.y + ground.h / 2))).toBeLessThan(0.01);
  });

  it('puts a dungeon\'s ink around what is below ground, and around nothing else', () => {
    const count = (svg: string) => svg.split('class="below-ground"').length - 1;
    for (const kind of BUILDINGS) {
      const plan = defaultInterior(kind, 3);
      expect(count(drawInterior(plan)), kind).toBe(plan.floors.filter(f => f.level === 'cellar').length);
    }
    const tavern = defaultInterior('tavern', 3);
    const secret: InteriorPlan = { ...tavern, floors: tavern.floors.map(f => (f.level === 'cellar' ? { ...f, secret: true } : f)) };
    expect(count(drawInterior(secret))).toBe(1);
    expect(count(drawInterior(interiorForPlayers(secret, () => true)))).toBe(0);
    // Stone underfoot there, whatever the room
    const hall: InteriorPlan = { ...tavern, floors: tavern.floors.filter(f => f.level !== 'upper').map(f => ({ ...f, rooms: [{ ...f.rooms[0], kind: 'hall' as const }] })) };
    const [cellar, ground] = drawInterior(hall).split('class="outline"');
    expect(cellar).toContain('fill="url(#in-flags-');
    expect(cellar).not.toContain('fill="url(#in-planks-');
    expect(ground).toContain('fill="url(#in-planks-');
  });

  it('says where each room was built, for its name', () => {
    const plan = defaultInterior('manor', 6);
    const boxes = roomBoxes(plan);
    for (const f of floorFrames(plan))
      for (const r of plan.floors.find(q => q.id === f.id)!.rooms) {
        const b = boxes.get(r.id)!;
        expect(b.x - b.w / 2 >= f.x - 0.01 && b.x + b.w / 2 <= f.x + f.w + 0.01 && b.y - b.h / 2 >= f.y - 0.01 && b.y + b.h / 2 <= f.y + f.h + 0.01).toBe(true);
      }
  });

  it('warns of rooms too small for what they are', () => {
    const plan = defaultInterior('house', 14);
    expect(interiorWarnings(plan)).toEqual([]);
    const tight: InteriorPlan = { ...plan, size: 'small', floors: plan.floors.map(f => (f.level === 'ground' ? { ...f, rooms: Array.from({ length: 12 }, (_, i) => ({ ...f.rooms[0], id: `r${i + 20}`, x: i * 8 + 4 })) } : f)) };
    expect(interiorWarnings(tight).length).toBeGreaterThan(0);
    expect(interiorWarnings(tight)[0].problem).toBe('cramped');
  });
});
