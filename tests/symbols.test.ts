import { createElement } from 'react';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { defaultCity } from '../src/app/utils/city/check';
import { drawCity } from '../src/app/utils/city/draw';
import { LANDMARKS } from '../src/app/utils/city/plan';
import { renderToStaticMarkup } from 'react-dom/server';
import Symbols from '../src/app/atlas/symbols/page';
import { FURNITURE_IDS, placeSymbol, symbolDefs, TOP_SYMBOLS, TopSymbol } from '../src/app/utils/symbols/top';

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
// Every tag closed, in order
const balanced = (svg: string) => {
  const stack: string[] = [];
  for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name);
    else if (stack.pop() !== name) return false;
  }
  return stack.length === 0;
};
const ids = Object.keys(TOP_SYMBOLS) as TopSymbol[];
const DUNGEON = ['sarcophagus', 'bones', 'rubble', 'brazier', 'cage', 'chains', 'pool', 'bedroll', 'campfire', 'shaft', 'ladder', 'portcullis', 'throne', 'stone-door', 'steps'];
const CAVE = ['stalagmite', 'fungus', 'crystals', 'nest', 'mine-cart', 'rails', 'prop', 'slope'];

describe('symbol library', () => {
  it('has the village things and every landmark', () => {
    for (const id of ['well', 'mill', 'barn', 'haystack', 'boat', 'quarry', 'graveyard', 'wizard-tower', 'keep'] as const) expect(ids).toContain(id);
    for (const id of ['stable', 'barracks', 'chapel', 'hall'] as const) expect(LANDMARKS).toContain(id);
    const page = renderToStaticMarkup(createElement(Symbols));
    for (const id of ['stable', 'barracks', 'chapel', 'hall']) expect(page).toContain(`href="#top-${id}"`);
    for (const l of LANDMARKS) if (l !== 'none') expect(ids).toContain(l);
  });

  it('draws each symbol as clean SVG without text', () => {
    for (const id of ids) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${symbolDefs([id])}</defs>${placeSymbol(id, [50, 50], 20, 0.5)}</svg>`;
      expect(balanced(svg)).toBe(true);
      expect(svg).not.toMatch(/<text|NaN|undefined/);
    }
  });

  it('has the furniture of interiors, shown in the catalogue', () => {
    const want = ['table', 'chair', 'bench', 'bed', 'chest', 'wardrobe', 'barrel', 'crate', 'sack', 'shelves', 'hearth', 'oven', 'counter', 'bar', 'anvil', 'forge', 'workbench', 'potters-wheel', 'kiln', 'loom', 'altar', 'pew', 'statue', 'pillar', 'rug', 'desk', 'bookcase', 'weapon-rack', 'stall', 'hay', 'stairs', 'trapdoor', 'well', 'cart', 'door', 'secret-door', 'window'];
    expect([...FURNITURE_IDS].sort()).toEqual([...want, ...DUNGEON, ...CAVE].sort());
    const page = renderToStaticMarkup(createElement(Symbols));
    for (const id of FURNITURE_IDS) {
      expect(ids).toContain(id);
      expect(page).toContain(`href="#top-${id}"`);
    }
  });

  it('has the furniture of dungeons and caves, clean and in the catalogue', () => {
    const page = renderToStaticMarkup(createElement(Symbols));
    for (const id of [...DUNGEON, ...CAVE]) {
      expect(ids).toContain(id);
      expect(page).toContain(`href="#top-${id}"`);
      const svg = symbolDefs([id as TopSymbol]);
      expect(balanced(svg)).toBe(true);
      expect(svg).not.toMatch(/<text|NaN|undefined/);
    }
  });

  it('defines each symbol once', () => {
    const defs = symbolDefs(['well', 'well', 'mill']);
    expect(defs.match(/<symbol /g)).toHaveLength(2);
    expect(defs).toContain('id="top-well"');
  });

  it('draws landmarks with the library', () => {
    const base = defaultCity(7);
    for (const landmark of LANDMARKS.filter(l => l !== 'none')) {
      const svg = drawCity({ ...base, places: [{ page: 'p', x: 55, y: 55, landmark, guess: false, reason: '' }] });
      expect(svg).toContain(`href="#top-${landmark}"`);
    }
  });

  // Changed on purpose in 0.20.1 (road edges before roads) and in 0.30.0 (the new look)
  it('leaves a city without landmarks as it was', () => {
    const base = defaultCity(7);
    expect(hash(drawCity(base))).toBe('d8f6de1b6d1de11d');
    expect(hash(drawCity({ ...base, water: { kind: 'coast', angle: 30, harbour: true } }))).toBe('195a9ddad0e503fb');
  });
});
