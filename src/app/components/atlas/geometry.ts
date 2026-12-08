import type { EntitySummary } from '../../utils/search';

interface Size {
  w: number;
  h: number;
}

// The width at which the whole image fits the box
export const fitWidth = (box: Size, image: Size) => (image.w && image.h ? Math.min(box.w, (box.h * image.w) / image.h) : 0);

export const clampZoom = (zoom: number) => Math.min(8, Math.max(1, zoom));

// How far to scroll so that a point of the zoomed map, as a fraction of its size, is under
// the pointer
export const scrollAfterZoom = (pointer: number, fraction: number, map: { start: number; size: number }) =>
  map.start + fraction * map.size - pointer;

const round = (percent: number) => Math.round(Math.min(100, Math.max(0, percent)) * 10) / 10;

export const toPercent = (client: number, start: number, size: number) => round(((client - start) / size) * 100);

export const nudge = (percent: number, by: number) => round(percent + by);

// Pages are named in the atlas by their file name, as in wikilinks
export const slugOf = (relativePath: string) => relativePath.split('/').pop()!.replace(/\.md$/, '').normalize('NFC').toLowerCase();

const PLACE_TYPES = ['region', 'city', 'location', 'dungeon'];

export const placesIn = (entities: EntitySummary[]) => entities.filter(e => PLACE_TYPES.includes(e.frontmatter.type?.toLowerCase() ?? ''));

// The same rule as isPlayerVisible on the server
export const knownToPlayers = ({ frontmatter, relativePath }: EntitySummary) =>
  frontmatter.pg_known !== false && frontmatter.type !== 'secret' && !/^secrets[\\/]/.test(relativePath);

const linksTo = (value: unknown, slug: string) =>
  [value].flat().some(v => typeof v === 'string' && new RegExp(`\\[\\[${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\||#|\\]\\])`, 'i').test(v));

// Pages without a pin on this map whose title has the query: places first
export function pagesToPin(entities: EntitySummary[], map: { pins: { page: string }[] }, query: string): EntitySummary[] {
  const places = new Set(placesIn(entities));
  return entities
    .filter(e => e.title.toLowerCase().includes(query.trim().toLowerCase()) && !map.pins.some(p => p.page === slugOf(e.relativePath)))
    .sort((a, b) => Number(places.has(b)) - Number(places.has(a)) || a.title.localeCompare(b.title));
}

// Places without a pin on this map: those inside its place first, then by title
export function missingPlaces(entities: EntitySummary[], map: { place: { page: string } | null; pins: { page: string }[] }): EntitySummary[] {
  const place = map.place?.page;
  const inside = (e: EntitySummary) => place !== undefined && (linksTo(e.frontmatter.location, place) || linksTo(e.frontmatter.region, place));
  return placesIn(entities)
    .filter(e => slugOf(e.relativePath) !== place && !map.pins.some(p => p.page === slugOf(e.relativePath)))
    .sort((a, b) => Number(inside(b)) - Number(inside(a)) || a.title.localeCompare(b.title));
}
