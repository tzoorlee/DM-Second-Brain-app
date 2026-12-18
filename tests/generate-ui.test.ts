import { describe, expect, it } from 'vitest';
import { cardMap, choiceFromPage, choiceOfWhat, whatOf } from '../src/app/components/atlas/generate-choice';
import { Choice, choiceOf, generate } from '../src/app/utils/generate/choice';

const CONCRETE: Choice[] = [
  { what: 'region', ground: 'dry', coast: 'yes' },
  { what: 'region', ground: 'cold', coast: 'no' },
  { what: 'city', size: 'large', water: 'river', walls: 'yes' },
  { what: 'city', size: 'town', water: 'none', walls: 'no' },
  { what: 'city', size: 'village', water: 'coast', walls: 'no' },
  { what: 'castle', moat: 'yes' },
  { what: 'castle', moat: 'no' },
  { what: 'building', kind: 'workshop', craft: 'baker', size: 'small' },
  { what: 'building', kind: 'keep', craft: null, size: 'large' },
  { what: 'dungeon', style: 'built', theme: 'crypt', size: 'small', levels: 1 },
  { what: 'dungeon', style: 'built', theme: 'sewer', size: 'large', levels: 3 },
  { what: 'dungeon', style: 'cave', theme: 'lair', size: 'large', levels: 2 },
];

describe('the Generate panel', () => {
  it('reads the choices back from a generated map, for Generate again', () => {
    for (const c of CONCRETE) expect(choiceOf(generate(c, 7))).toEqual(c);
    const any = choiceOf(generate({ what: 'city', size: 'medium', water: 'any', walls: 'any' }, 7));
    expect(any).toMatchObject({ what: 'city', size: 'medium' });
    expect(JSON.stringify(any)).not.toContain('any');
    expect(choiceOf(generate({ what: 'region', ground: 'any', coast: 'any' }, 3))).not.toMatchObject({ ground: 'any' });
  });

  it('presets the choices from what a card knows, never from the AI', () => {
    expect(choiceFromPage('city', 'any')).toEqual({ what: 'city', size: 'medium', water: 'any', walls: 'any' });
    expect(choiceFromPage('City', 'building')).toEqual({ what: 'city', size: 'medium', water: 'any', walls: 'any' });
    expect(choiceFromPage('location', 'castle')).toEqual({ what: 'castle', moat: 'any' });
    expect(choiceFromPage('location', 'any')).toEqual({ what: 'building', kind: 'tavern', craft: null, size: 'medium' });
    expect(choiceFromPage('dungeon', 'any')).toEqual({ what: 'dungeon', style: 'built', theme: 'any', size: 'medium', levels: 'any' });
    expect(choiceFromPage(undefined, 'building')).toEqual({ what: 'building', kind: 'tavern', craft: null, size: 'medium' });
  });

  it('replaces the picture of a place’s own map only on saving, and says so', () => {
    expect(cardMap({ id: 'm3', name: 'Carda (old)' }, 'Carda', 'carda')).toEqual({ id: 'm3', name: 'Carda (old)', place: 'carda', replaces: true });
    expect(cardMap(null, 'Carda', 'carda')).toEqual({ id: null, name: 'Carda', place: 'carda', replaces: false });
  });

  it('offers a village apart from a town or city', () => {
    expect(whatOf({ what: 'city', size: 'village', water: 'any', walls: 'any' })).toBe('village');
    expect(whatOf({ what: 'city', size: 'small', water: 'any', walls: 'any' })).toBe('city');
    expect(choiceOfWhat('village')).toEqual({ what: 'city', size: 'village', water: 'any', walls: 'no' });
    expect(choiceOfWhat('city')).toEqual({ what: 'city', size: 'medium', water: 'any', walls: 'any' });
    expect(choiceOfWhat('region')).toEqual({ what: 'region', ground: 'any', coast: 'any' });
    expect(choiceOfWhat('castle')).toEqual({ what: 'castle', moat: 'any' });
    expect(choiceOfWhat('building')).toEqual({ what: 'building', kind: 'tavern', craft: null, size: 'medium' });
    expect(choiceOfWhat('dungeon')).toEqual({ what: 'dungeon', style: 'built', theme: 'any', size: 'medium', levels: 'any' });
    expect(whatOf(choiceOfWhat('dungeon'))).toBe('dungeon');
    expect(choiceOfWhat('cave')).toEqual({ what: 'dungeon', style: 'cave', theme: 'any', size: 'medium', levels: 'any' });
    expect(whatOf(choiceOfWhat('cave'))).toBe('cave');
  });
});
