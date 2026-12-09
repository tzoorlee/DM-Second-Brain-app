import type { EntitySummary } from './search';

// The wiki's places. No Node imports here, so client components can use it too.

// Pages are named in the atlas by their file name, as in wikilinks
export const slugOf = (relativePath: string) => relativePath.split('/').pop()!.replace(/\.md$/, '').normalize('NFC').toLowerCase();

const PLACE_TYPES = ['region', 'city', 'location', 'dungeon'];

export const placesIn = (entities: EntitySummary[]) => entities.filter(e => PLACE_TYPES.includes(e.frontmatter.type?.toLowerCase() ?? ''));

export const linksTo = (value: unknown, slug: string) =>
  [value].flat().some(v => typeof v === 'string' && new RegExp(`\\[\\[${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\||#|\\]\\])`, 'i').test(v));

// The page of a place and the places located directly in it: a castle's buildings
export const placesDirectlyIn = (entities: EntitySummary[], place: string) =>
  placesIn(entities).filter(e => slugOf(e.relativePath) === place || linksTo(e.frontmatter.location, place) || linksTo(e.frontmatter.region, place));

// The page of a place and the places in it, also through others: an inn in a city of the region
export function placesInside(entities: EntitySummary[], place: string): EntitySummary[] {
  const places = placesIn(entities);
  const inside = new Set([place]);
  for (const slug of inside) {
    for (const e of places) if (linksTo(e.frontmatter.location, slug) || linksTo(e.frontmatter.region, slug)) inside.add(slugOf(e.relativePath));
  }
  return places.filter(e => inside.has(slugOf(e.relativePath)));
}
