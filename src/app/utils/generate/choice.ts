import type { CityPlan, Size, WATER } from '../city/plan';
import type { Building, BuildingSize, Craft, InteriorPlan } from '../interior/plan';
import type { Geography, GROUNDS } from '../region/geography';
import type { CampaignLanguage } from '../campaign-language';
import { generateBuilding } from './building';
import { generateCastle } from './castle';
import { generateCity } from './city';
import { generateRegion } from './region';
import { DungeonChoice, generateDungeon } from './dungeon';
import type { DungeonPlan } from '../dungeon/plan';

// What the DM picks before generating a map. 'any' leaves it to the seed.

export type Ground = (typeof GROUNDS)[number];
export type WaterKind = (typeof WATER)[number];
export type Either = 'any' | 'yes' | 'no';

export type Choice =
  | { what: 'region'; ground: Ground | 'any'; coast: Either }
  | { what: 'city'; size: Exclude<Size, 'castle'>; water: WaterKind | 'any'; walls: Either }
  | { what: 'castle'; moat: Either }
  | { what: 'building'; kind: Building; craft: Craft | null; size: BuildingSize }
  | DungeonChoice;

export type Generated = { map: 'region'; geography: Geography } | { map: 'city'; plan: CityPlan } | { map: 'building'; plan: InteriorPlan } | { map: 'dungeon'; plan: DungeonPlan };

export function generate(choice: Choice, seed: number, language: CampaignLanguage = 'en'): Generated {
  switch (choice.what) {
    case 'region':
      return { map: 'region', geography: generateRegion(choice, seed) };
    case 'city':
      return { map: 'city', plan: generateCity(choice, seed) };
    case 'castle':
      return { map: 'city', plan: generateCastle(choice, seed) };
    case 'building':
      return { map: 'building', plan: generateBuilding(choice, seed, language) };
    case 'dungeon':
      return { map: 'dungeon', plan: generateDungeon(choice, seed) };
  }
}

// The choices a map was generated with, read from its plan: for Generate again. Never 'any':
// what the seed drew is in the plan.
export function choiceOf(m: Generated): Choice {
  if (m.map === 'region') return { what: 'region', ground: m.geography.ground, coast: m.geography.areas.some(a => a.kind === 'sea') ? 'yes' : 'no' };
  if (m.map === 'building') return { what: 'building', kind: m.plan.kind, craft: m.plan.craft, size: m.plan.size };
  if (m.map === 'dungeon') return { what: 'dungeon', style: m.plan.style, theme: m.plan.theme, size: m.plan.size, levels: m.plan.levels.length as 1 | 2 | 3 | 4 };
  const { plan } = m;
  if (plan.size === 'castle') return { what: 'castle', moat: plan.moat ? 'yes' : 'no' };
  return { what: 'city', size: plan.size, water: plan.water.kind, walls: plan.walls ? 'yes' : 'no' };
}
