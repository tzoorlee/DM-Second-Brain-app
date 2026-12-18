import type { Choice } from '../../utils/generate/choice';
import type { Drawn } from './DrawPanel';

// What the Generate panel offers first: a village is a city of its own size, apart, and a cave
// a dungeon of its own style
export const WHATS = ['region', 'village', 'city', 'castle', 'building', 'dungeon', 'cave'] as const;
export type What = (typeof WHATS)[number];
export const WHAT_NAMES: Record<What, string> = { region: 'A region', village: 'A village', city: 'A town or city', castle: 'A castle', building: 'A building', dungeon: 'A dungeon', cave: 'A cave' };

export const whatOf = (c: Choice): What => (c.what === 'city' && c.size === 'village' ? 'village' : c.what === 'dungeon' && c.style === 'cave' ? 'cave' : c.what);

export function choiceOfWhat(what: What): Choice {
  switch (what) {
    case 'region':
      return { what: 'region', ground: 'any', coast: 'any' };
    case 'village':
      return { what: 'city', size: 'village', water: 'any', walls: 'no' };
    case 'city':
      return { what: 'city', size: 'medium', water: 'any', walls: 'any' };
    case 'castle':
      return { what: 'castle', moat: 'any' };
    case 'building':
      return { what: 'building', kind: 'tavern', craft: null, size: 'medium' };
    case 'dungeon':
    case 'cave':
      return { what: 'dungeon', style: what === 'cave' ? 'cave' : 'built', theme: 'any', size: 'medium', levels: 'any' };
  }
}

// From what a place's card knows: its type, and what the DM said it is. Never the AI.
export function choiceFromPage(type: string | undefined, as: Drawn): Choice {
  if (type?.toLowerCase() === 'city') return choiceOfWhat('city');
  if (type?.toLowerCase() === 'dungeon') return choiceOfWhat('dungeon');
  return choiceOfWhat(as === 'castle' ? 'castle' : 'building');
}

// The map a place's card draws: its own, whose picture saving replaces, or a new one
export const cardMap = (own: { id: string; name: string } | null, title: string, place: string) => ({
  id: own?.id ?? null,
  name: own?.name ?? title,
  place,
  replaces: own !== null,
});
