import { z } from 'zod';
import { MAX_SEED, newSeed } from '../watabou';
import { placeKey } from '../region/geography';
import { CityPlace, CityPlan, District, DISTRICT_KINDS, freeCityId, Gate, LANDMARKS, MAX_CITY, SIZES, Square, Surrounding, SURROUNDINGS, WATER } from './plan';

const slug = z.string().min(1).max(200).transform(s => s.normalize('NFC').toLowerCase());
const on = z.number().min(0).max(100);
const note = { guess: z.boolean(), reason: z.string().max(MAX_CITY.reason) };
const named = { id: z.string(), name: z.string().max(MAX_CITY.name), known: z.boolean(), ...note };
const unique = (items: { id: string }[]) => new Set(items.map(i => i.id)).size === items.length;

// What is saved, sent by the editor or read from the campaign
export const CityPlanSchema = z.object({
  version: z.literal(1),
  seed: z.int().min(1).max(MAX_SEED),
  size: z.enum(SIZES),
  walls: z.boolean(),
  water: z.object({ kind: z.enum(WATER), angle: z.number().min(0).max(360), harbour: z.boolean(), river: z.literal(true).optional() }),
  squares: z.array(z.object({ id: z.string().regex(/^s\d{1,3}$/), x: on, y: on, ...note })).min(1).max(MAX_CITY.squares).refine(unique),
  districts: z.array(z.object({ ...named, id: z.string().regex(/^d\d{1,3}$/), kind: z.enum(DISTRICT_KINDS), x: on, y: on, outside: z.boolean() })).max(MAX_CITY.districts).refine(unique),
  gates: z.array(z.object({ ...named, id: z.string().regex(/^g\d{1,3}$/), x: on, y: on, road: slug.nullable() })).max(MAX_CITY.gates).refine(unique),
  places: z
    .array(z.object({ page: slug.nullable(), id: z.string().regex(/^a\d{1,3}$/).optional(), x: on, y: on, landmark: z.enum(LANDMARKS), ...note }).refine(p => (p.page === null) === (p.id !== undefined)))
    .max(MAX_CITY.places)
    .refine(p => new Set(p.map(placeKey)).size === p.length),
  // Plans saved before 0.20.0 have none
  surroundings: z
    .array(z.object({ id: z.string().regex(/^l\d{1,3}$/), kind: z.enum(SURROUNDINGS), x: on, y: on, size: z.enum(['small', 'large']), page: slug.nullable(), ...note }))
    .max(MAX_CITY.surroundings)
    .refine(unique)
    .default([]),
  moat: z.literal(true).optional(),
})
  .refine(p => { const pages = [...p.places.flatMap(q => (q.page ? [q.page] : [])), ...p.surroundings.flatMap(l => (l.page ? [l.page] : []))]; return new Set(pages).size === pages.length; }) satisfies z.ZodType<CityPlan>;

// The AI's answer, before it is put right
const limit = z.number().transform(n => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10);
const looseNote = { guess: z.boolean().catch(true), reason: z.string().catch('').transform(s => s.slice(0, MAX_CITY.reason)) };
// A generated district or gate has no name
const looseNamed = { name: z.string().trim().catch('').transform(n => n.slice(0, MAX_CITY.name)), known: z.boolean().catch(false), ...looseNote };
const LooseSquare = z.object({ x: limit, y: limit, ...looseNote });
const LooseDistrict = z.object({ ...looseNamed, kind: z.enum(DISTRICT_KINDS), x: limit, y: limit, outside: z.boolean().catch(false) });
const LooseGate = z.object({ ...looseNamed, x: limit, y: limit, road: slug.nullable().catch(null) });
// The model writes an empty page for a place with none
const LoosePlace = z.object({ page: z.preprocess(v => (v === '' ? null : v), slug.nullable()), id: z.string().regex(/^a\d{1,3}$/).optional().catch(undefined), x: limit, y: limit, landmark: z.enum(LANDMARKS).catch('none'), quote: z.string().optional().catch(undefined), ...looseNote });
const LooseSurrounding = z.object({ kind: z.enum(SURROUNDINGS), x: limit, y: limit, size: z.enum(['small', 'large']).catch('large'), page: slug.nullable().catch(null), ...looseNote });
const Idea = z.object({
  seed: z.int().min(1).max(MAX_SEED).optional().catch(undefined),
  size: z.enum(SIZES).catch('medium'),
  walls: z.boolean().catch(true),
  water: z
    .object({ kind: z.enum(WATER).catch('none'), angle: z.number().catch(0).transform(a => ((Math.round(a) % 360) + 360) % 360), harbour: z.boolean().catch(false), river: z.boolean().optional().catch(undefined) })
    .transform(({ river, ...w }) => (river && w.kind === 'coast' ? { ...w, river: true as const } : w))
    .catch({ kind: 'none', angle: 0, harbour: false }),
  squares: z.array(z.unknown()).catch([]),
  districts: z.array(z.unknown()).catch([]),
  gates: z.array(z.unknown()).catch([]),
  places: z.array(z.unknown()),
  surroundings: z.array(z.unknown()).catch([]),
  moat: z.boolean().catch(false).optional(),
});

const MIDDLE: Square = { id: 's1', x: 50, y: 50, guess: true, reason: '' };

// Keeps what can be built from an AI answer, with only pages of the wiki. Throws when there
// is no plan in it.
// own: the ids of the places with no page already on the map. Players see a place with no page,
// so the AI keeps those, and a new one could stand where a hidden page is.
// told: whether a text players know says these words. Then the AI may add a place with no page,
// if it quotes them. Without it, none.
export function cleanCityPlan(idea: unknown, pages: Set<string>, own: Set<string> = new Set(), told?: (quote: string) => boolean): { plan: CityPlan; dropped: string[] } {
  const { seed, size, walls, water, moat, ...items } = Idea.parse(idea);
  const dropped: string[] = [];
  const keep = <T, U>(list: unknown[], schema: z.ZodType<T>, max: number, what: string, add: (item: T, kept: U[]) => U | string): U[] => {
    const kept: U[] = [];
    for (const raw of list) {
      const item = schema.safeParse(raw).data;
      if (item === undefined) dropped.push(`${what} that makes no sense`);
      else if (kept.length === max) dropped.push(`${what}: too many`);
      else {
        const result = add(item, kept);
        if (typeof result === 'string') dropped.push(result);
        else kept.push(result);
      }
    }
    return kept;
  };
  const squares = keep<z.infer<typeof LooseSquare>, Square>(items.squares, LooseSquare, MAX_CITY.squares, 'a square', (s, kept) => ({ id: freeCityId('s', kept), ...s }));
  const districts = keep<z.infer<typeof LooseDistrict>, District>(items.districts, LooseDistrict, MAX_CITY.districts, 'a district', (d, kept) => ({ id: freeCityId('d', kept), ...d }));
  const gates = keep<z.infer<typeof LooseGate>, Gate>(items.gates, LooseGate, MAX_CITY.gates, 'a gate', (g, kept) => {
    if (g.road !== null && !pages.has(g.road)) dropped.push(`${g.road}: not in the wiki`);
    return { id: freeCityId('g', kept), ...g, road: g.road !== null && pages.has(g.road) ? g.road : null };
  });
  // A page that is land around the place is drawn as that land, its pin on it
  const surroundings = keep<z.infer<typeof LooseSurrounding>, Surrounding>(items.surroundings, LooseSurrounding, MAX_CITY.surroundings, 'a surrounding', (l, kept) => {
    let page = l.page;
    if (page !== null && !pages.has(page)) dropped.push(`${page}: not in the wiki`);
    else if (page !== null && kept.some(k => k.page === page)) dropped.push(`${page}: a second time`);
    else return { id: freeCityId('l', kept), ...l };
    page = null;
    return { id: freeCityId('l', kept), ...l, page };
  });
  // A place with no page keeps its id; one given a page loses it. A page not in the wiki leaves
  // a place that had an id with none, as it was.
  const places = keep<z.infer<typeof LoosePlace>, CityPlace>(items.places, LoosePlace, MAX_CITY.places, 'a place', (raw, kept) => {
    const { id, quote, ...p } = raw;
    if (p.page !== null && pages.has(p.page)) {
      if (kept.some(k => k.page === p.page) || surroundings.some(l => l.page === p.page)) return `${p.page}: a second time`;
      return p;
    }
    if (id === undefined || !own.has(id)) {
      if (p.page !== null) return `${p.page}: not in the wiki`;
      // Nothing to see, or nothing players were told: refused
      if (p.landmark === 'none' || !quote || !told?.(quote)) return 'a place without a page the map didn\'t have';
      return { ...p, id: freeCityId('a', [...[...own].map(o => ({ id: o })), ...kept]) };
    }
    if (kept.some(k => k.id === id)) return `${id}: a second time`;
    if (p.page !== null) dropped.push(`${p.page}: not in the wiki`);
    return { ...p, page: null, id };
  });
  return { plan: { version: 1, seed: seed ?? newSeed(), size, walls, water, squares: squares.length ? squares : [MIDDLE], districts, gates, places, surroundings, ...(moat ? { moat: true as const } : {}) }, dropped };
}

// The places of `idea` that aren't on the map. What is there may have been narrated: it
// never moves.
export function addNewPlaces(current: CityPlan, idea: CityPlan): CityPlan {
  const pages = new Set([...current.places.flatMap(p => (p.page ? [p.page] : [])), ...current.surroundings.flatMap(l => (l.page ? [l.page] : []))]);
  const fresh = idea.places.filter(p => p.page !== null && !pages.has(p.page));
  const land = idea.surroundings.filter(l => l.page !== null && !pages.has(l.page));
  const surroundings = [...current.surroundings];
  for (const l of land) surroundings.push({ ...l, id: freeCityId('l', surroundings) });
  return { ...current, places: [...current.places, ...fresh].slice(0, MAX_CITY.places), surroundings: surroundings.slice(0, MAX_CITY.surroundings) };
}

// Anyone walking the city sees its layout: players get all of it but the hidden places and
// the names they haven't heard. Use it through atlas.ts, which knows what is hidden.
export function cityForPlayers(plan: CityPlan, isPublic: (page: string) => boolean): CityPlan {
  const plain = { guess: false, reason: '' };
  return {
    ...plan,
    squares: plan.squares.map(s => ({ ...s, ...plain })),
    districts: plan.districts.map(d => ({ ...d, ...plain, name: d.known ? d.name : '' })),
    gates: plan.gates.map(g => ({ ...g, ...plain, name: g.known ? g.name : '', road: null })),
    places: plan.places.filter(p => p.page === null || isPublic(p.page)).map(p => ({ ...p, ...plain })),
    surroundings: plan.surroundings.filter(l => l.page === null || isPublic(l.page)).map(l => ({ ...l, ...plain })),
  };
}

// What the picture is drawn from: no names, notes or roads, which are never drawn
export function cityPicture(plan: CityPlan): CityPlan {
  const plain = { guess: false, reason: '' };
  return {
    ...plan,
    squares: plan.squares.map(s => ({ ...s, ...plain })),
    districts: plan.districts.map(d => ({ ...d, ...plain, name: '', known: false })),
    gates: plan.gates.map(g => ({ ...g, ...plain, name: '', known: false, road: null })),
    places: plan.places.map(p => ({ ...p, ...plain })),
    surroundings: plan.surroundings.map(l => ({ ...l, ...plain })),
  };
}

// For the DM who starts by hand
export function defaultCity(seed: number, size: CityPlan['size'] = 'medium'): CityPlan {
  const blank = { guess: false, reason: '', known: false };
  if (size === 'castle')
    return {
      version: 1, seed, size, walls: true, water: { kind: 'none', angle: 0, harbour: false },
      squares: [{ ...MIDDLE, guess: false }],
      districts: [],
      gates: [{ id: 'g1', name: 'Gate', x: 50, y: 78, road: null, ...blank }],
      places: [],
      surroundings: [],
    };
  const district = (id: string, name: string, kind: District['kind'], x: number, y: number): District => ({ id, name, kind, x, y, outside: false, ...blank });
  return {
    version: 1, seed, size: 'medium', walls: true, water: { kind: 'none', angle: 0, harbour: false },
    squares: [{ ...MIDDLE, guess: false }],
    districts: [district('d1', 'Market', 'market', 50, 52), district('d2', 'Upper town', 'rich', 48, 35), district('d3', 'Crafts', 'crafts', 66, 50), district('d4', 'Homes', 'homes', 40, 64)],
    gates: [{ id: 'g1', name: 'West gate', x: 28, y: 52, road: null, ...blank }, { id: 'g2', name: 'East gate', x: 74, y: 46, road: null, ...blank }],
    places: [],
    surroundings: [],
  };
}
