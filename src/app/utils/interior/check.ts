import type { CampaignLanguage } from '../campaign-language';
import { z } from 'zod';
import { MAX_SEED, newSeed } from '../watabou';
import { stairsInPassage } from './build';
import { Building, BUILDING_SIZES, BUILDINGS, CRAFTS, Floor, freeInteriorId, InteriorPlan, Level, LEVELS, MAX_INTERIOR, Room, ROOM_KINDS, ROOM_SIZES, RoomKind } from './plan';

const slug = z.string().min(1).max(200).transform(s => s.normalize('NFC').toLowerCase());
const on = z.number().min(0).max(100);
const note = { guess: z.boolean(), reason: z.string().max(MAX_INTERIOR.reason) };
const order = (level: Level) => LEVELS.indexOf(level);
const pagesOf = (plan: { floors: { rooms: { page: string | null }[] }[] }) => plan.floors.flatMap(f => f.rooms.flatMap(r => (r.page ? [r.page] : [])));

const RoomSchema = z.object({
  id: z.string().regex(/^r\d{1,3}$/),
  kind: z.enum(ROOM_KINDS),
  name: z.string().max(MAX_INTERIOR.name),
  x: on,
  y: on,
  size: z.enum(ROOM_SIZES),
  known: z.boolean(),
  secret: z.boolean(),
  page: slug.nullable(),
  hidden: z.literal(true).optional(),
  ...note,
});

// What is saved, sent by the editor or read from the campaign
export const InteriorPlanSchema = z
  .object({
    version: z.literal(1),
    seed: z.int().min(1).max(MAX_SEED),
    kind: z.enum(BUILDINGS),
    craft: z.enum(CRAFTS).nullable(),
    size: z.enum(BUILDING_SIZES),
    floors: z
      .array(z.object({ id: z.string().regex(/^f\d{1,2}$/), level: z.enum(LEVELS), secret: z.boolean(), rooms: z.array(RoomSchema).min(1).max(MAX_INTERIOR.rooms) }))
      .min(1)
      .max(MAX_INTERIOR.floors),
  })
  // One floor a level, from the lowest; the ground floor is there and never secret
  .refine(p => p.floors.every((f, i) => i === 0 || order(p.floors[i - 1].level) < order(f.level)))
  .refine(p => p.floors.some(f => f.level === 'ground' && !f.secret))
  .refine(p => new Set(p.floors.map(f => f.id)).size === p.floors.length)
  .refine(p => { const ids = p.floors.flatMap(f => f.rooms.map(r => r.id)); return new Set(ids).size === ids.length; })
  .refine(p => { const pages = pagesOf(p); return new Set(pages).size === pages.length; })
  .refine(p => (p.kind === 'workshop') === (p.craft !== null)) satisfies z.ZodType<InteriorPlan>;

// The AI's answer, before it is put right
const limit = z.number().transform(n => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10);
const LooseRoom = z.object({
  kind: z.enum(ROOM_KINDS),
  name: z.string().trim().catch('').transform(s => s.slice(0, MAX_INTERIOR.name)),
  x: limit,
  y: limit,
  size: z.enum(ROOM_SIZES).catch('medium'),
  known: z.boolean().catch(false),
  secret: z.boolean().catch(false),
  page: slug.nullable().catch(null),
  guess: z.boolean().catch(true),
  reason: z.string().catch('').transform(s => s.slice(0, MAX_INTERIOR.reason)),
});
const LooseFloor = z.object({ level: z.enum(LEVELS), secret: z.boolean().catch(false), rooms: z.array(z.unknown()).catch([]) });
const Idea = z.object({
  seed: z.int().min(1).max(MAX_SEED).optional().catch(undefined),
  kind: z.enum(BUILDINGS).catch('house'),
  craft: z.enum(CRAFTS).nullable().catch(null),
  size: z.enum(BUILDING_SIZES).catch('medium'),
  floors: z.array(z.unknown()),
});

type Spot = [RoomKind, number, number, Room['size']];
// The rooms each kind of building usually has, by level
const USUAL: Record<Building, Partial<Record<Level, Spot[]>>> = {
  tavern: {
    cellar: [['cellar', 50, 50, 'large']],
    ground: [['common-room', 40, 55, 'large'], ['kitchen', 80, 30, 'medium'], ['storeroom', 85, 80, 'small']],
    upper: [['bedroom', 25, 30, 'medium'], ['bedroom', 75, 30, 'medium'], ['corridor', 50, 70, 'small']],
  },
  workshop: { ground: [['workshop', 40, 50, 'large'], ['storeroom', 80, 40, 'small']], upper: [['bedroom', 50, 50, 'medium']] },
  house: { ground: [['hall', 35, 50, 'medium'], ['kitchen', 75, 50, 'medium']], upper: [['bedroom', 50, 50, 'medium']] },
  temple: { ground: [['nave', 45, 50, 'large'], ['chapel', 85, 30, 'small'], ['storeroom', 85, 75, 'small']] },
  shop: { ground: [['shop-floor', 40, 50, 'large'], ['storeroom', 80, 50, 'small']], upper: [['bedroom', 50, 50, 'medium']] },
  manor: {
    ground: [['hall', 40, 50, 'large'], ['kitchen', 85, 25, 'medium'], ['study', 85, 75, 'small'], ['library', 15, 75, 'medium']],
    upper: [['bedroom', 20, 30, 'medium'], ['bedroom', 50, 30, 'medium'], ['bedroom', 80, 30, 'medium'], ['corridor', 50, 75, 'small']],
  },
  // A castle's keep: cells below, the lord's hall above them, his rooms on top
  keep: {
    cellar: [['cell', 20, 30, 'small'], ['cell', 20, 75, 'small'], ['storeroom', 70, 50, 'large']],
    ground: [['hall', 40, 55, 'large'], ['guard-room', 85, 80, 'small'], ['armoury', 85, 25, 'small'], ['kitchen', 15, 20, 'small']],
    upper: [['bedroom', 25, 35, 'large'], ['chapel', 80, 25, 'small'], ['study', 80, 75, 'small']],
  },
  // A tower: one room a floor
  tower: { ground: [['guard-room', 50, 50, 'medium']], upper: [['study', 50, 50, 'medium']], attic: [['bedroom', 50, 50, 'medium']] },
};

const NAMES: Partial<Record<RoomKind, string>> = { 'common-room': 'Common room', 'shop-floor': 'Shop', 'guard-room': 'Guard room' };
// A campaign written in Italian: the names are saved with the map
const NOMI: Record<RoomKind, string> = {
  'common-room': 'Sala comune',
  kitchen: 'Cucina',
  bedroom: 'Camera da letto',
  cellar: 'Cantina',
  storeroom: 'Dispensa',
  workshop: 'Laboratorio',
  'shop-floor': 'Bottega',
  hall: 'Sala',
  study: 'Studio',
  library: 'Biblioteca',
  chapel: 'Cappella',
  nave: 'Navata',
  stable: 'Stalla',
  privy: 'Latrina',
  corridor: 'Corridoio',
  stairs: 'Scale',
  yard: 'Cortile',
  'guard-room': 'Corpo di guardia',
  armoury: 'Armeria',
  cell: 'Cella',
  barracks: 'Caserma',
};
export const roomName = (kind: RoomKind, language: CampaignLanguage = 'en') => (language === 'it' ? NOMI[kind] : (NAMES[kind] ?? kind[0].toUpperCase() + kind.slice(1)));

const usualRooms = (kind: Building, level: Level, taken: { id: string }[], guess: boolean, language: CampaignLanguage): Room[] =>
  (USUAL[kind][level] ?? [['storeroom', 50, 50, 'medium'] as Spot]).map(([k, x, y, size]) => {
    const room: Room = { id: freeInteriorId('r', taken), kind: k, name: roomName(k, language), x, y, size, known: false, secret: false, page: null, guess, reason: '' };
    taken.push(room);
    return room;
  });

// For the DM who starts by hand: the kind's usual rooms
export function defaultInterior(kind: Building, seed: number, language: CampaignLanguage = 'en'): InteriorPlan {
  const taken: Room[] = [];
  const floors = LEVELS.filter(l => USUAL[kind][l]).map((level, i): Floor => ({ id: `f${i + 1}`, level, secret: false, rooms: usualRooms(kind, level, taken, true, language) }));
  return stairsInPassage({ version: 1, seed, kind, craft: kind === 'workshop' ? 'smith' : null, size: 'medium', floors });
}

// Keeps what can be built from an AI answer, with only pages of the wiki. Throws when there
// is no plan in it.
export function cleanInteriorPlan(idea: unknown, pages: Set<string>, language: CampaignLanguage = 'en'): { plan: InteriorPlan; dropped: string[] } {
  const { seed, kind, craft, size, floors: rawFloors } = Idea.parse(idea);
  const dropped: string[] = [];
  const taken: Room[] = [];
  const used = new Set<string>();
  const floors: Floor[] = [];
  for (const raw of rawFloors) {
    const floor = LooseFloor.safeParse(raw).data;
    if (floor === undefined) {
      dropped.push('a floor that makes no sense');
      continue;
    }
    if (floors.some(f => f.level === floor.level)) {
      dropped.push(`a second ${floor.level} floor`);
      continue;
    }
    const rooms: Room[] = [];
    for (const r of floor.rooms) {
      const loose = LooseRoom.safeParse(r).data;
      if (loose === undefined) dropped.push('a room that makes no sense');
      else if (rooms.length === MAX_INTERIOR.rooms) dropped.push('a room: too many');
      else {
        let page = loose.page;
        if (page !== null && !pages.has(page)) {
          dropped.push(`${page}: not in the wiki`);
          page = null;
        } else if (page !== null && used.has(page)) {
          dropped.push(`${page}: a second time`);
          page = null;
        } else if (page !== null) used.add(page);
        const room: Room = { id: freeInteriorId('r', taken), ...loose, page };
        taken.push(room);
        rooms.push(room);
      }
    }
    if (!rooms.length) {
      dropped.push('a floor with no rooms');
      continue;
    }
    let secret = floor.secret;
    if (floor.level === 'ground' && secret) {
      dropped.push("the ground floor can't be secret");
      secret = false;
    }
    floors.push({ id: '', level: floor.level, secret, rooms });
  }
  if (!floors.some(f => f.level === 'ground')) floors.push({ id: '', level: 'ground', secret: false, rooms: usualRooms(kind, 'ground', taken, true, language) });
  floors.sort((a, b) => order(a.level) - order(b.level));
  return {
    plan: { version: 1, seed: seed ?? newSeed(), kind, craft: kind === 'workshop' ? (craft ?? 'other') : null, size, floors: floors.map((f, i) => ({ ...f, id: `f${i + 1}` })) },
    dropped,
  };
}

// Anyone who walks in sees the same walls and furniture: players get all of it but secret
// floors, the names they haven't heard and the pages hidden from them. A secret room stays,
// marked hidden, so that the builder gives its space to a neighbour. Use it through
// atlas.ts, which knows what is hidden.
export function interiorForPlayers(plan: InteriorPlan, isPublic: (page: string) => boolean): InteriorPlan {
  const plain = { guess: false, reason: '' };
  return {
    ...plan,
    floors: plan.floors
      .filter(f => !f.secret)
      .map(f => ({
        ...f,
        rooms: f.rooms.map(r =>
          r.secret
            ? { ...r, ...plain, name: '', known: false, page: null, hidden: true as const }
            : { ...r, ...plain, name: r.known ? r.name : '', page: r.page !== null && isPublic(r.page) ? r.page : null },
        ),
      })),
  };
}

// What the picture is drawn from: no names or notes, which are never drawn
export function interiorPicture(plan: InteriorPlan): InteriorPlan {
  return { ...plan, floors: plan.floors.map(f => ({ ...f, rooms: f.rooms.map(r => ({ ...r, name: '', known: false, guess: false, reason: '' })) })) };
}
