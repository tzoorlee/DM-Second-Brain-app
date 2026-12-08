import { describe, expect, it } from 'vitest';
import { cleanChoices, Drawing, GENERATORS, generatorFor, newSeed, watabouUrl } from '../src/app/utils/watabou';

const params = (d: Partial<Drawing>) =>
  Object.fromEntries(new URL(watabouUrl({ generator: 'village', name: '', people: null, choices: [], seed: 7, ...d })).searchParams);

describe('Watabou links', () => {
  it('fills in a city', () => {
    expect(params({ generator: 'city', name: 'Città & Porto', people: 9000, choices: ['walls', 'sea south', 'shanty town'] })).toEqual({
      name: 'Città & Porto', seed: '7', population: '9000', size: '30', river: '0', walls: '1', citadel: '0', temple: '0', plaza: '0',
      shantytown: '1', farms: '0', hub: '0', coast: '1', sea: '1.5',
    });
    expect(params({ generator: 'city', choices: ['sea east'] })).toMatchObject({ size: '15', coast: '1', sea: '0' });
    expect(params({ generator: 'city', people: 1 }).size).toBe('6');
    expect(params({ generator: 'city', people: 1000000 }).size).toBe('100');
    expect(params({ generator: 'city' })).not.toHaveProperty('sea');
  });

  it('fills in the others', () => {
    expect(params({ people: 400, choices: ['coast', 'sand', 'no orchards'] })).toEqual({ seed: '7', pop: '400', style: 'sand', tags: 'coast,no orchards' });
    expect(params({ generator: 'dwelling', people: 9, choices: ['tavern', 'large'] })).toEqual({ seed: '7', rooms: 'tavern', view: 'plan', tags: 'large' });
    expect(params({ generator: 'cave', choices: ['glade', 'wet'] })).toEqual({ seed: '7', glade: '1', tags: 'wet' });
    expect(params({ generator: 'cave' })).toMatchObject({ glade: '0' });
    expect(params({ generator: 'dungeon', name: 'Cripta', choices: ['tomb', 'nonsense'] })).toEqual({ seed: '7', name: 'Cripta', tags: 'tomb' });
    expect(watabouUrl({ generator: 'dungeon', name: '', people: null, choices: [], seed: 7 })).toMatch(/^https:\/\/watabou\.github\.io\/one-page-dungeon\/\?/);
  });

  it('leaves an empty name out', () => expect(params({ name: '  ' })).not.toHaveProperty('name'));

  it('keeps known choices, one for each group', () => {
    expect(cleanChoices('dungeon', ['tomb', 'temple', 'nonsense', 'secret', 'secret'])).toEqual(['tomb', 'secret']);
  });

  it('never gives a choice to two groups', () => {
    for (const g of Object.values(GENERATORS)) {
      const all = [...g.groups.flatMap(x => x.options), ...g.extras];
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('chooses a generator for a page, and a seed', () => {
    expect(['city', 'City', 'dungeon', 'location', undefined].map(generatorFor)).toEqual(['city', 'city', 'dungeon', 'village', 'village']);
    const seed = newSeed();
    expect(Number.isInteger(seed) && seed >= 1 && seed <= 999999999).toBe(true);
  });
});
