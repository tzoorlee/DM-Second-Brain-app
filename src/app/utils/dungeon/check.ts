import type { CampaignLanguage } from '../campaign-language';
import { z } from 'zod';
import { ROOM_SIZES } from '../interior/plan';
import { MAX_SEED, newSeed } from '../watabou';
import {
  DOWN_WAYS, DUNGEON_ROOMS, DUNGEON_SIZES, DUNGEON_STYLES, DungeonLevel, DungeonPlan, DungeonPlay, DungeonRoom, DungeonRoomKind, DungeonStyle, freeDungeonId,
  MAX_DUNGEON, roomsOf, Section, Theme, THEMES, THEMES_OF, Way, WAY_KINDS,
} from './plan';

const slug = z.string().min(1).max(200).transform(s => s.normalize('NFC').toLowerCase());
const on = z.number().min(0).max(100);
const name = z.string().max(MAX_DUNGEON.name);
const note = { guess: z.boolean(), reason: z.string().max(MAX_DUNGEON.reason) };

const RoomSchema = z.object({
  id: z.string().regex(/^r\d{1,3}$/),
  kind: z.enum(DUNGEON_ROOMS),
  name,
  x: on,
  y: on,
  size: z.enum(ROOM_SIZES),
  secret: z.boolean(),
  entrance: z.boolean(),
  page: slug.nullable(),
  ...note,
});
const SectionSchema = z.object({ id: z.string().regex(/^s\d{1,2}$/), name, rooms: z.array(RoomSchema).min(1).max(MAX_DUNGEON.rooms) });
const LevelSchema = z.object({ id: z.string().regex(/^l\d{1,2}$/), secret: z.boolean(), sections: z.array(SectionSchema).min(1).max(MAX_DUNGEON.sections) });
const WaySchema = z.object({ id: z.string().regex(/^w\d{1,3}$/), from: z.string(), to: z.string(), kind: z.enum(WAY_KINDS), secret: z.boolean() });

// Why a plan can't be built, or nothing
function faults(plan: DungeonPlan): string[] {
  const out: string[] = [];
  const rooms = roomsOf(plan);
  const sections = plan.levels.flatMap(l => l.sections);
  if (!THEMES_OF[plan.style].includes(plan.theme)) out.push(`${plan.theme} is not a theme of this style`);
  if (rooms.length > MAX_DUNGEON.rooms) out.push('too many rooms');
  if (sections.length > MAX_DUNGEON.sections) out.push('too many sections');
  const ids = [...plan.levels, ...sections, ...rooms, ...plan.ways].map(x => x.id);
  if (new Set(ids).size !== ids.length) out.push('an id twice');
  const pages = rooms.flatMap(r => (r.page ? [r.page] : []));
  if (new Set(pages).size !== pages.length) out.push('a page twice');
  if (plan.levels[0]?.secret) out.push('the first level is secret');
  if (!rooms.some(r => r.level === plan.levels[0]?.id && r.entrance && !r.secret)) out.push('no entrance');
  const levelOf = new Map(rooms.map(r => [r.id, plan.levels.findIndex(l => l.id === r.level)]));
  const secretRoom = new Set(rooms.filter(r => r.secret).map(r => r.id));
  for (const w of plan.ways) {
    const [a, b] = [levelOf.get(w.from), levelOf.get(w.to)];
    if (a === undefined || b === undefined || w.from === w.to) {
      out.push(`${w.id}: no such rooms`);
      continue;
    }
    if (DOWN_WAYS.includes(w.kind) ? Math.abs(a - b) !== 1 : a !== b) out.push(`${w.id}: wrong levels`);
    if (!w.secret && (secretRoom.has(w.from) || secretRoom.has(w.to))) out.push(`${w.id}: into a secret room`);
    if (!w.secret && a !== b && (plan.levels[a].secret || plan.levels[b].secret)) out.push(`${w.id}: into a secret level`);
  }
  return out;
}

// What is saved, sent by the editor or read from the campaign
export const DungeonPlanSchema = z
  .object({
    version: z.literal(1),
    seed: z.int().min(1).max(MAX_SEED),
    style: z.enum(DUNGEON_STYLES),
    theme: z.enum(THEMES),
    size: z.enum(DUNGEON_SIZES),
    levels: z.array(LevelSchema).min(1).max(MAX_DUNGEON.levels),
    ways: z.array(WaySchema).max(MAX_DUNGEON.ways),
  })
  .superRefine((plan, ctx) => {
    for (const message of faults(plan)) ctx.addIssue({ code: 'custom', message });
  }) satisfies z.ZodType<DungeonPlan>;

const ids = z.array(z.string().regex(/^[rw]\d{1,3}$/)).max(200);
export const DungeonPlaySchema = z.object({ version: z.literal(1), explored: ids, known: ids, found: ids }) satisfies z.ZodType<DungeonPlay>;

// The ids the play may name: rooms and ways still in the plan
export function cleanPlay(play: DungeonPlay, plan: DungeonPlan): DungeonPlay {
  const rooms = new Set(roomsOf(plan).map(r => r.id));
  const ways = new Set(plan.ways.map(w => w.id));
  return {
    version: 1,
    explored: play.explored.filter(id => rooms.has(id)),
    known: play.known.filter(id => rooms.has(id)),
    found: play.found.filter(id => rooms.has(id) || ways.has(id)),
  };
}

type Spot = [DungeonRoomKind, number, number, DungeonRoom['size']];
// The rooms each theme usually has, the entrance first; the second room is the hub
const USUAL: Record<DungeonStyle, Partial<Record<Theme, Spot[]>>> = {
  built: {
    crypt: [['entrance', 12, 50, 'small'], ['hall', 38, 50, 'medium'], ['crypt', 66, 28, 'large'], ['tomb', 66, 74, 'small'], ['shrine', 90, 50, 'small']],
    ruin: [['entrance', 12, 50, 'small'], ['hall', 38, 50, 'large'], ['guard-post', 38, 15, 'small'], ['barracks', 70, 30, 'medium'], ['storeroom', 70, 75, 'small']],
    temple: [['entrance', 12, 50, 'small'], ['hall', 36, 50, 'medium'], ['shrine', 66, 50, 'large'], ['cell', 66, 15, 'small'], ['treasury', 90, 80, 'small']],
    lair: [['entrance', 12, 50, 'small'], ['chamber', 36, 50, 'medium'], ['lair', 70, 45, 'large'], ['storeroom', 36, 85, 'small'], ['cell', 90, 80, 'small']],
    sewer: [['entrance', 12, 50, 'small'], ['cistern', 40, 50, 'large'], ['chamber', 70, 25, 'medium'], ['storeroom', 70, 75, 'small'], ['lair', 92, 50, 'medium']],
  },
  cave: {
    natural: [['entrance', 12, 50, 'small'], ['cavern', 38, 50, 'large'], ['lake', 70, 28, 'large'], ['fungus', 66, 78, 'medium'], ['cavern', 92, 60, 'small']],
    mine: [['entrance', 12, 50, 'small'], ['camp', 36, 50, 'medium'], ['dig', 70, 25, 'large'], ['storeroom', 36, 85, 'small'], ['collapsed', 80, 75, 'medium']],
    lair: [['entrance', 12, 50, 'small'], ['cavern', 36, 50, 'medium'], ['nest', 70, 45, 'large'], ['lair', 40, 85, 'medium'], ['fungus', 90, 80, 'small']],
    settled: [['entrance', 12, 50, 'small'], ['camp', 38, 50, 'large'], ['storeroom', 38, 13, 'small'], ['shrine', 72, 30, 'medium'], ['cavern', 72, 76, 'medium']],
  },
};

const NAMES: Partial<Record<DungeonRoomKind, string>> = { 'guard-post': 'Guard post', 'throne-room': 'Throne room' };
// A campaign written in Italian: the names are saved with the map
const NOMI: Record<DungeonRoomKind, string> = {
  entrance: 'Ingresso',
  hall: 'Sala',
  chamber: 'Camera',
  crypt: 'Cripta',
  tomb: 'Tomba',
  shrine: 'Sacrario',
  'guard-post': 'Posto di guardia',
  barracks: 'Caserma',
  cell: 'Cella',
  storeroom: 'Dispensa',
  armoury: 'Armeria',
  treasury: 'Tesoreria',
  'throne-room': 'Sala del trono',
  cistern: 'Cisterna',
  lair: 'Tana',
  collapsed: 'Sala crollata',
  cavern: 'Grotta',
  lake: 'Lago',
  fungus: 'Grotta dei funghi',
  nest: 'Nido',
  dig: 'Scavo',
  camp: 'Accampamento',
};
export const dungeonRoomName = (kind: DungeonRoomKind, language: CampaignLanguage = 'en') => (language === 'it' ? NOMI[kind] : (NAMES[kind] ?? kind[0].toUpperCase() + kind.slice(1)));

// For the DM who starts by hand: the theme's usual rooms, joined from the entrance
export function defaultDungeon(theme: Theme, seed: number, style: DungeonStyle = THEMES_OF.built.includes(theme) ? 'built' : 'cave', language: CampaignLanguage = 'en'): DungeonPlan {
  const own = THEMES_OF[style].includes(theme) ? theme : THEMES_OF[style][0];
  const seen = new Set<DungeonRoomKind>();
  // Two rooms never start with one name
  const nameOf = (kind: DungeonRoomKind) => {
    const again = seen.has(kind);
    seen.add(kind);
    const name = dungeonRoomName(kind, language);
    if (!again) return name;
    return language === 'it' ? `${name} in fondo` : `Far ${name.toLowerCase()}`;
  };
  const rooms: DungeonRoom[] = USUAL[style][own]!.map(([kind, x, y, size], i) => ({
    id: `r${i + 1}`, kind, name: nameOf(kind), x, y, size, secret: false, entrance: i === 0, page: null, guess: true, reason: '',
  }));
  const ways: Way[] = rooms.slice(1).map((r, i) => ({ id: `w${i + 1}`, from: i === 0 ? 'r1' : 'r2', to: r.id, kind: i === 0 ? 'corridor' : i % 2 ? 'door' : 'corridor', secret: false }));
  return { version: 1, seed, style, theme: own, size: 'small', levels: [{ id: 'l1', secret: false, sections: [{ id: 's1', name: '', rooms }] }], ways };
}

// The AI's answer, before it is put right. Rooms and ways speak of each other by `ref`.
const limit = z.number().transform(n => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10);
const LooseRoom = z.object({
  ref: z.string().catch(''),
  kind: z.enum(DUNGEON_ROOMS),
  name: z.string().trim().catch('').transform(s => s.slice(0, MAX_DUNGEON.name)),
  x: limit,
  y: limit,
  size: z.enum(ROOM_SIZES).catch('medium'),
  secret: z.boolean().catch(false),
  entrance: z.boolean().catch(false),
  page: slug.nullable().catch(null),
  guess: z.boolean().catch(true),
  reason: z.string().catch('').transform(s => s.slice(0, MAX_DUNGEON.reason)),
});
const LooseSection = z.object({ name: z.string().trim().catch('').transform(s => s.slice(0, MAX_DUNGEON.name)), rooms: z.array(z.unknown()).catch([]) });
const LooseLevel = z.object({ secret: z.boolean().catch(false), sections: z.array(z.unknown()).catch([]) });
const LooseWay = z.object({ from: z.string(), to: z.string(), kind: z.enum(WAY_KINDS), secret: z.boolean().catch(false) });
const Idea = z.object({
  seed: z.int().min(1).max(MAX_SEED).optional().catch(undefined),
  style: z.enum(DUNGEON_STYLES).catch('built'),
  // One of the style's, or its first
  theme: z.enum(THEMES).catch('crypt'),
  size: z.enum(DUNGEON_SIZES).catch('medium'),
  levels: z.array(z.unknown()),
  ways: z.array(z.unknown()).catch([]),
});

// Keeps what can be built from an AI answer, with only pages of the wiki. Throws when there
// is no room in it.
export function cleanDungeonPlan(idea: unknown, pages: Set<string>): { plan: DungeonPlan; dropped: string[] } {
  const { seed, style, theme: asked, size, levels: rawLevels, ways: rawWays } = Idea.parse(idea);
  const theme = THEMES_OF[style].includes(asked) ? asked : THEMES_OF[style][0];
  const dropped: string[] = [];
  const taken: { id: string }[] = [];
  const used = new Set<string>();
  const refs = new Map<string, string>();
  let count = 0;
  let sectionCount = 0;
  const levels: DungeonLevel[] = [];
  for (const raw of rawLevels) {
    const level = LooseLevel.safeParse(raw).data;
    if (level === undefined) {
      dropped.push('a level that makes no sense');
      continue;
    }
    if (levels.length === MAX_DUNGEON.levels) {
      dropped.push('a level: too many');
      continue;
    }
    const sections: Section[] = [];
    for (const rs of level.sections) {
      const section = LooseSection.safeParse(rs).data;
      if (section === undefined) {
        dropped.push('a section that makes no sense');
        continue;
      }
      if (sectionCount === MAX_DUNGEON.sections) {
        dropped.push('a section: too many');
        continue;
      }
      const rooms: DungeonRoom[] = [];
      for (const r of section.rooms) {
        const loose = LooseRoom.safeParse(r).data;
        if (loose === undefined) {
          dropped.push('a room that makes no sense');
          continue;
        }
        if (count === MAX_DUNGEON.rooms) {
          dropped.push('a room: too many');
          continue;
        }
        const { ref, ...rest } = loose;
        let page = rest.page;
        if (page !== null && !pages.has(page)) {
          dropped.push(`${page}: not in the wiki`);
          page = null;
        } else if (page !== null && used.has(page)) {
          dropped.push(`${page}: a second time`);
          page = null;
        } else if (page !== null) used.add(page);
        const id = freeDungeonId('r', taken);
        taken.push({ id });
        if (ref && !refs.has(ref)) refs.set(ref, id);
        rooms.push({ id, ...rest, page });
        count++;
      }
      if (rooms.length) {
        sectionCount++;
        sections.push({ id: `s${sectionCount}`, name: section.name, rooms });
      }
    }
    if (!sections.length) {
      dropped.push('a level with no rooms');
      continue;
    }
    let secret = level.secret;
    if (!levels.length && secret) {
      dropped.push("the first level can't be secret");
      secret = false;
    }
    levels.push({ id: `l${levels.length + 1}`, secret, sections });
  }
  if (!levels.length) throw new Error('No rooms');

  const first = levels[0].sections.flatMap(s => s.rooms);
  if (!first.some(r => r.entrance && !r.secret)) {
    const door = first.find(r => !r.secret) ?? first[0];
    door.secret = false;
    door.entrance = true;
    dropped.push('no entrance: the first room is one');
  }
  const all = roomsOf({ levels });
  const levelOf = new Map(all.map(r => [r.id, levels.findIndex(l => l.id === r.level)]));
  const secretRoom = new Set(all.filter(r => r.secret).map(r => r.id));
  const ways: Way[] = [];
  for (const raw of rawWays) {
    const w = LooseWay.safeParse(raw).data;
    if (w === undefined) {
      dropped.push('a way that makes no sense');
      continue;
    }
    const [from, to] = [refs.get(w.from), refs.get(w.to)];
    if (!from || !to || from === to) {
      dropped.push(`a way from ${w.from} to ${w.to}: no such rooms`);
      continue;
    }
    const [a, b] = [levelOf.get(from)!, levelOf.get(to)!];
    if (DOWN_WAYS.includes(w.kind) ? Math.abs(a - b) !== 1 : a !== b) {
      dropped.push(`a ${w.kind} from ${w.from} to ${w.to}: wrong levels`);
      continue;
    }
    if (ways.length === MAX_DUNGEON.ways) {
      dropped.push('a way: too many');
      continue;
    }
    const secret = w.secret || secretRoom.has(from) || secretRoom.has(to) || (a !== b && (levels[a].secret || levels[b].secret));
    ways.push({ id: `w${ways.length + 1}`, from, to, kind: w.kind, secret });
  }
  return { plan: { version: 1, seed: seed ?? newSeed(), style, theme, size, levels, ways }, dropped };
}

// What the picture is drawn from: no names, pages or notes, which are never drawn
export function dungeonPicture(plan: DungeonPlan): DungeonPlan {
  return {
    ...plan,
    levels: plan.levels.map(l => ({ ...l, sections: l.sections.map(s => ({ ...s, name: '', rooms: s.rooms.map(r => ({ ...r, name: '', page: null, guess: false, reason: '' })) })) })),
  };
}

// The same name, whatever the case and accents
export const plainName = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// What the DM should look at: a room no one can reach, two rooms answering to one name
export function dungeonWarnings(plan: DungeonPlan): { id: string; problem: 'unreached' | 'same-name' }[] {
  const rooms = roomsOf(plan);
  const reached = new Set(rooms.filter(r => r.level === plan.levels[0].id && r.entrance).map(r => r.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const w of plan.ways) {
      for (const [a, b] of [[w.from, w.to], [w.to, w.from]]) {
        if (reached.has(a) && !reached.has(b)) {
          reached.add(b);
          grew = true;
        }
      }
    }
  }
  const names = new Set<string>();
  const out: { id: string; problem: 'unreached' | 'same-name' }[] = [];
  for (const r of rooms) {
    if (!reached.has(r.id)) out.push({ id: r.id, problem: 'unreached' });
    const n = plainName(r.name);
    if (n && names.has(n)) out.push({ id: r.id, problem: 'same-name' });
    names.add(n);
  }
  return out;
}

export interface Seen {
  levels: string[];
  rooms: string[];
  // Drawn whole: both ends seen
  ways: string[];
  // Drawn only where they leave a seen room
  stubs: { way: string; from: string }[];
}

const byId = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

// What players have seen of the dungeon. Use it through atlas.ts, which decides what players see.
export function seenByPlayers(plan: DungeonPlan, play: DungeonPlay): Seen {
  const found = new Set(play.found);
  const explored = new Set(play.explored);
  const rooms = roomsOf(plan).filter(r => explored.has(r.id) && (!r.secret || found.has(r.id)));
  const seen = new Set(rooms.map(r => r.id));
  const open = (w: Way) => !w.secret || found.has(w.id);
  const ways: string[] = [];
  const stubs: { way: string; from: string }[] = [];
  for (const w of plan.ways) {
    if (!open(w)) continue;
    if (seen.has(w.from) && seen.has(w.to)) ways.push(w.id);
    else if (seen.has(w.from)) stubs.push({ way: w.id, from: w.from });
    else if (seen.has(w.to)) stubs.push({ way: w.id, from: w.to });
  }
  return {
    levels: plan.levels.filter(l => rooms.some(r => r.level === l.id)).map(l => l.id),
    rooms: rooms.map(r => r.id).sort(byId),
    ways: ways.sort(byId),
    stubs: stubs.sort((a, b) => byId(a.way, b.way)),
  };
}
