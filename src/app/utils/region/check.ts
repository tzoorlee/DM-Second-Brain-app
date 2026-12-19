import { z } from 'zod';
import { MAX_SEED, newSeed } from '../watabou';
import { Area, AREA_KINDS, freeId, Geography, GROUNDS, Line, LINE_KINDS, linePoints, MARKS, Place, placeKey, Point } from './geography';
import { distance, HEIGHT, layOut, split, toPixels, WIDTH } from './ground';
import { waterAt } from './ways';

const MAX = { places: 100, areas: 60, points: 40, lines: 100, via: 30, km: 5000, reason: 300 };

const slug = z.string().min(1).max(200).transform(s => s.normalize('NFC').toLowerCase());
const id = z.string().regex(/^[al]\d{1,4}$/);
const on = z.number().min(0).max(100);
const near = z.number().min(-20).max(120);
const point = z.tuple([near, near]);
const note = { guess: z.boolean(), reason: z.string().max(MAX.reason) };

const unique = <T>(key: (item: T) => string) => (items: T[]) => new Set(items.map(key)).size === items.length;
const ends = (l: Pick<Line, 'from' | 'to' | 'via'>) => Number(l.from !== null) + Number(l.to !== null) + l.via.length >= 2 && (l.from === null || l.from !== l.to);

// What is saved, sent by the editor or read from the campaign
export const GeographySchema = z
  .object({
    version: z.literal(1),
    seed: z.int().min(1).max(MAX_SEED),
    km: z.number().min(1).max(MAX.km),
    ground: z.enum(GROUNDS),
    places: z
      .array(z.object({ page: slug.nullable(), id: z.string().regex(/^p\d{1,4}$/).optional(), x: on, y: on, mark: z.enum(MARKS), ...note }).refine(p => (p.page === null) === (p.id !== undefined)))
      .max(MAX.places)
      .refine(unique((p: Pick<Place, 'page' | 'id'>) => placeKey(p))),
    areas: z.array(z.object({ id, kind: z.enum(AREA_KINDS), page: slug.nullable(), points: z.array(point).min(3).max(MAX.points), ...note })).max(MAX.areas).refine(unique((a: { id: string }) => a.id)),
    lines: z
      .array(z.object({ id, kind: z.enum(LINE_KINDS), page: slug.nullable(), from: slug.nullable(), to: slug.nullable(), via: z.array(point).max(MAX.via), ...note }).refine(ends))
      .max(MAX.lines)
      .refine(unique((l: { id: string }) => l.id)),
  })
  .refine(g => g.lines.every(l => [l.from, l.to].every(end => end === null || g.places.some(p => placeKey(p) === end))));

// The AI's answer, before it is put right
const limit = (min: number, max: number) => z.number().transform(n => Math.min(max, Math.max(min, n)));
const loosePoint = z.tuple([limit(-20, 120), limit(-20, 120)]);
const looseNote = { guess: z.boolean().catch(true), reason: z.string().catch('').transform(s => s.slice(0, MAX.reason)) };
const loosePage = slug.nullable().catch(null);
// The model writes an empty page for a place with none
const LoosePlace = z.object({ page: z.preprocess(v => (v === '' ? null : v), slug.nullable()), id: z.string().regex(/^p\d{1,4}$/).optional().catch(undefined), x: limit(0, 100), y: limit(0, 100), mark: z.enum(MARKS).catch('none'), ...looseNote });
const LooseArea = z.object({ id: id.catch(''), kind: z.enum(AREA_KINDS), page: loosePage, points: z.array(loosePoint).min(3).transform(p => p.slice(0, MAX.points)), ...looseNote });
const LooseLine = z.object({ id: id.catch(''), kind: z.enum(LINE_KINDS), page: loosePage, from: slug.nullable(), to: slug.nullable(), via: z.array(loosePoint).transform(p => p.slice(0, MAX.via)), ...looseNote });
const Idea = z.object({
  seed: z.int().min(1).max(MAX_SEED).optional().catch(undefined),
  km: z.number().min(1).max(MAX.km).catch(100),
  ground: z.enum(GROUNDS).catch('temperate'),
  places: z.array(z.unknown()),
  areas: z.array(z.unknown()),
  lines: z.array(z.unknown()),
});

// Keeps what can be drawn from an AI answer, with only pages of the wiki. Throws when there
// is no geography in it.
// own: the ids of the places with no page already on the map. Players see a place with no page,
// so the AI keeps those and adds none: a new one could stand where a hidden page is.
export function cleanGeography(idea: unknown, pages: Set<string>, own: Set<string> = new Set()): { geography: Geography; dropped: string[] } {
  const { seed, km, ground, ...items } = Idea.parse(idea);
  const dropped: string[] = [];
  // Kept, so that land of a hidden page that was renamed doesn't become public
  const owner = (item: Area | Line) => {
    if (item.page !== null && !pages.has(item.page)) dropped.push(`${item.kind} of ${item.page}: that page is not in the wiki, so players won't see it`);
  };
  const places: Place[] = [];
  const areas: Area[] = [];
  const lines: Line[] = [];
  // A place with no page keeps its id; one given a page loses it, and its lines end on the page
  const named = new Map<string, string>();
  for (const item of items.places) {
    const loose = LoosePlace.safeParse(item).data;
    if (!loose) {
      dropped.push('a place that makes no sense');
      continue;
    }
    const { id, ...place } = loose;
    const known = place.page !== null && pages.has(place.page);
    if (!known && (id === undefined || !own.has(id))) dropped.push(place.page !== null ? `${place.page}: not in the wiki` : 'a place without a page the map didn\'t have');
    else if (!known && places.some(p => p.id === id)) dropped.push(`${id}: a second time`);
    else if (known && places.some(p => p.page === place.page)) dropped.push(`${place.page}: a second time`);
    else if (places.length === MAX.places) dropped.push(`${place.page ?? 'a place'}: too many places`);
    else if (known) {
      if (id !== undefined) named.set(id, place.page!);
      places.push(place);
    } else {
      if (place.page !== null) dropped.push(`${place.page}: not in the wiki`);
      places.push({ ...place, page: null, id });
    }
  }
  for (const item of items.areas) {
    const area = LooseArea.safeParse(item).data;
    if (!area) dropped.push('an area that makes no sense');
    else if (areas.length === MAX.areas) dropped.push(`${area.kind}: too many areas`);
    else {
      areas.push({ ...area, id: area.id && !areas.some(a => a.id === area.id) ? area.id : freeId('a', areas) });
      owner(area);
    }
  }
  for (const item of items.lines) {
    const loose = LooseLine.safeParse(item).data;
    const end = (e: string | null) => (e !== null ? (named.get(e) ?? e) : e);
    const line = loose && { ...loose, from: end(loose.from), to: end(loose.to) };
    const missing = line && [line.from, line.to].find(e => e !== null && !places.some(p => placeKey(p) === e));
    if (!line || !ends(line)) dropped.push('a road or river without two ends');
    else if (missing) dropped.push(`${line.kind} to ${missing}: not on the map`);
    else if (lines.length === MAX.lines) dropped.push(`${line.kind}: too many`);
    else {
      lines.push({ ...line, id: line.id && !lines.some(l => l.id === line.id) ? line.id : freeId('l', lines) });
      owner(line);
    }
  }
  return { geography: { version: 1, seed: seed ?? newSeed(), km, ground, places, areas, lines }, dropped };
}

// The places of `idea` that aren't on the map, and the lines that reach them. What is
// already there has perhaps been narrated: it never moves.
export function addNew(current: Geography, idea: Geography): Geography {
  const fresh = idea.places.filter(p => !current.places.some(c => c.page === p.page)).slice(0, MAX.places - current.places.length);
  const places = [...current.places, ...fresh];
  const lines = [...current.lines];
  for (const line of idea.lines) {
    const reaches = fresh.some(p => p.page === line.from || p.page === line.to);
    const stands = [line.from, line.to].every(end => end === null || places.some(p => p.page === end));
    if (reaches && stands && lines.length < MAX.lines) lines.push({ ...line, id: freeId('l', lines) });
  }
  return { ...current, places, lines };
}

// What players may see drawn: nothing that belongs to a hidden page or leads to one. Use it
// through atlas.ts, which knows what is hidden.
export function forPlayers(g: Geography, isPublic: (page: string) => boolean): Geography {
  const seen = (page: string | null) => page === null || isPublic(page);
  // A line's end is a page, or a place with none, which everyone sees
  const reached = (end: string | null) => end === null || g.places.some(p => p.page === null && p.id === end) || isPublic(end);
  const plain = <T extends { guess: boolean; reason: string }>(item: T): T => ({ ...item, guess: false, reason: '' });
  const shown: Geography = {
    ...g,
    places: g.places.filter(p => seen(p.page)).map(plain),
    areas: g.areas.filter(a => seen(a.page)).map(plain),
    lines: g.lines.filter(l => seen(l.page) && reached(l.from) && reached(l.to)).map(plain),
  };
  return { ...shown, lines: riversWithout(g, shown, a => !seen(a.page)) };
}

// A river that ends in a hidden lake would stop, wide, in the middle of nowhere, and tell where
// the lake is. Players see one that springs there, when its other end leads to water they see,
// to another river or off the map; else they don't see it.
function riversWithout(full: Geography, shown: Geography, hidden: (area: Area) => boolean): Line[] {
  const isRiver = (l: Line) => l.kind === 'river';
  if (!shown.lines.some(isRiver) || !full.areas.some(a => hidden(a) && (a.kind === 'lake' || a.kind === 'sea'))) return shown.lines;
  const [all, seen] = [layOut(full), layOut(shown)];
  const trace = (l: Line) => split(linePoints(shown, l).map(toPixels), false);
  const near = (rivers: { points: Point[] }[], end: Point) => rivers.some(r => r.points.some(p => distance(p, end) < 40));
  const outOfSight = (end: Point) => {
    const water = waterAt(all, end);
    return water !== null && hidden(full.areas[water]) && waterAt(seen, end) === null;
  };
  // Drawn by hand, the edge of the map is never hit exactly
  const atEdge = ([x, y]: Point) => Math.min(x, y, WIDTH - x, HEIGHT - y) < 30;
  let rivers = shown.lines.filter(isRiver).map(line => {
    const points = trace(line);
    const ends: Point[] = [points[0], points[points.length - 1]];
    return { line, points, ends, lost: ends.map(outOfSight) };
  });
  // One that flowed into a river left out is lost there too
  for (;;) {
    const whole = rivers.filter(r => !r.lost.includes(true));
    const leads = (end: Point) => atEdge(end) || waterAt(seen, end) !== null || near(whole, end);
    const out = rivers.filter(r => r.lost.includes(true) && !r.ends.some((end, i) => !r.lost[i] && leads(end)));
    if (!out.length) break;
    rivers = rivers.filter(r => !out.includes(r));
    const meets = (river: (typeof rivers)[number], end: Point) => near(out, end) && !atEdge(end) && waterAt(seen, end) === null && !near(rivers.filter(r => r !== river), end);
    rivers = rivers.map(r => ({ ...r, lost: r.ends.map((end, i) => r.lost[i] || meets(r, end)) }));
  }
  return shown.lines.flatMap(l => {
    if (!isRiver(l)) return [l];
    const river = rivers.find(r => r.line === l);
    if (!river) return [];
    return river.lost[1] ? [{ ...l, from: l.to, to: l.from, via: [...l.via].reverse() }] : [l];
  });
}
