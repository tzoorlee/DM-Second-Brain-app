import { describe, expect, it } from 'vitest';
import { defaultInterior, interiorForPlayers } from '../src/app/utils/interior/check';
import { drawInterior, floorFrames, interiorWarnings, toPicture } from '../src/app/utils/interior/draw';
import { BUILDINGS, InteriorPlan } from '../src/app/utils/interior/plan';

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

  it('lays the floors side by side, lowest on the left, players without a secret one', () => {
    const base = defaultInterior('tavern', 13);
    const frames = floorFrames(base);
    expect(frames.map(f => f.level)).toEqual(['cellar', 'ground', 'upper']);
    frames.slice(1).forEach((f, i) => expect(f.x).toBeGreaterThanOrEqual(frames[i].x + frames[i].w));
    for (const f of frames) expect(f.x >= 0 && f.y >= 0 && f.x + f.w <= 100 && f.y + f.h <= 100).toBe(true);
    const secret: InteriorPlan = { ...base, floors: base.floors.map(f => (f.level === 'cellar' ? { ...f, secret: true } : f)) };
    expect(floorFrames(interiorForPlayers(secret, () => true)).map(f => f.level)).toEqual(['ground', 'upper']);
    const ground = frames[1];
    const [x, y] = toPicture(base, ground.id, [50, 50]);
    expect(Math.abs(x - (ground.x + ground.w / 2))).toBeLessThan(0.01);
    expect(Math.abs(y - (ground.y + ground.h / 2))).toBeLessThan(0.01);
  });

  it('warns of rooms too small for what they are', () => {
    const plan = defaultInterior('house', 14);
    expect(interiorWarnings(plan)).toEqual([]);
    const tight: InteriorPlan = { ...plan, size: 'small', floors: plan.floors.map(f => (f.level === 'ground' ? { ...f, rooms: Array.from({ length: 12 }, (_, i) => ({ ...f.rooms[0], id: `r${i + 20}`, x: i * 8 + 4 })) } : f)) };
    expect(interiorWarnings(tight).length).toBeGreaterThan(0);
    expect(interiorWarnings(tight)[0].problem).toBe('cramped');
  });
});
