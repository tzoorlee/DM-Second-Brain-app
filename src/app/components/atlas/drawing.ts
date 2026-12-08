import type { MapView } from '../../utils/atlas';
import type { EntitySummary } from '../../utils/search';
import { Drawing, generatorFor, newSeed } from '../../utils/watabou';
import { slugOf } from './geometry';

// The same rule as isPlayerVisible on the server
export const knownToPlayers = ({ frontmatter, relativePath }: EntitySummary) =>
  frontmatter.pg_known !== false && frontmatter.type !== 'secret' && !/^secrets[\\/]/.test(relativePath);

// What the panel starts from. The link goes to a website: a secret name stays here unless
// the DM writes it, even if it was sent before the page became secret.
export function startDrawing(page: EntitySummary, map: MapView | null): Drawing {
  const start = map?.drawing ?? { generator: generatorFor(page.frontmatter.type), name: page.title.slice(0, 100), people: null, choices: [], seed: newSeed() };
  return knownToPlayers(page) ? start : { ...start, name: '' };
}

// The atlas names pages by file name only
export const mapOf = (page: EntitySummary, maps: MapView[]) => maps.find(m => m.place?.page === slugOf(page.relativePath)) ?? null;

export function wholeNumber(text: string, max: number): number | null {
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
}
