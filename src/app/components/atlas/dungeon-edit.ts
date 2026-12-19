import type { CampaignLanguage } from '../../utils/campaign-language';
import { dungeonRoomName } from '../../utils/dungeon/check';
import { DOWN_WAYS, DungeonLevel, DungeonPlan, DungeonRoom, DungeonRoomKind, DungeonStyle, freeDungeonId, MAX_DUNGEON, roomsOf, Section, THEMES_OF, Way, WayKind } from '../../utils/dungeon/plan';

// The editor's changes to a dungeon's plan. Each gives a new plan, or the same one when the
// change can't be made. Everything goes by id.

const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
// What the DM decides is no longer a guess
const added = { guess: false, reason: '' };
const sectionsOf = (plan: DungeonPlan) => plan.levels.flatMap(l => l.sections);
const levelOfRoom = (plan: DungeonPlan, id: string) => plan.levels.findIndex(l => l.sections.some(s => s.rooms.some(r => r.id === id)));
const isSecret = (plan: DungeonPlan, id: string) => roomsOf(plan).find(r => r.id === id)?.secret === true;

export const findRoom = (plan: DungeonPlan, id: string) => roomsOf(plan).find(r => r.id === id);

const mapRooms = (plan: DungeonPlan, to: (room: DungeonRoom) => DungeonRoom): DungeonPlan => ({
  ...plan,
  levels: plan.levels.map(l => ({ ...l, sections: l.sections.map(s => ({ ...s, rooms: s.rooms.map(to) })) })),
});

// A way of the right kind for the levels of its rooms
const fits = (plan: DungeonPlan, from: string, to: string, kind: WayKind) => {
  const [a, b] = [levelOfRoom(plan, from), levelOfRoom(plan, to)];
  return a >= 0 && b >= 0 && from !== to && (DOWN_WAYS.includes(kind) ? Math.abs(a - b) === 1 : a === b);
};
// A way into a secret room or a secret level is secret
const mustHide = (plan: DungeonPlan, w: Pick<Way, 'from' | 'to'>) => {
  const [a, b] = [levelOfRoom(plan, w.from), levelOfRoom(plan, w.to)];
  return isSecret(plan, w.from) || isSecret(plan, w.to) || (a !== b && (plan.levels[a]?.secret || plan.levels[b]?.secret));
};
const hideWays = (plan: DungeonPlan): DungeonPlan => ({ ...plan, ways: plan.ways.map(w => (mustHide(plan, w) && !w.secret ? { ...w, secret: true } : w)) });

export type RoomChange = Partial<Pick<DungeonRoom, 'kind' | 'name' | 'size' | 'secret' | 'entrance' | 'page'>> & { section?: string };

export function setRoom(plan: DungeonPlan, id: string, { section, ...change }: RoomChange): DungeonPlan {
  const room = findRoom(plan, id);
  if (!room) return plan;
  // Without the level and section roomsOf adds
  const { level: home, section: was, ...rest } = room;
  const plain: DungeonRoom = { ...rest, ...change, ...(change.name === undefined ? {} : { name: change.name.slice(0, MAX_DUNGEON.name) }), guess: false };
  let out = mapRooms(plan, r => (r.id === id ? plain : r));
  if (section !== undefined && section !== was) {
    const level = out.levels.find(l => l.id === home)!;
    if (!level.sections.some(s => s.id === section)) return plan;
    out = {
      ...out,
      levels: out.levels.map(l =>
        l !== level
          ? l
          : {
              ...l,
              sections: l.sections
                .map(s => (s.id === section ? { ...s, rooms: [...s.rooms, plain] } : { ...s, rooms: s.rooms.filter(r => r.id !== id) }))
                .filter(s => s.rooms.length),
            },
      ),
    };
  }
  return hideWays(out);
}

export const moveRoom = (plan: DungeonPlan, id: string, [x, y]: [number, number]) =>
  findRoom(plan, id) ? mapRooms(plan, r => (r.id === id ? { ...r, x: round(x), y: round(y), guess: false } : r)) : plan;

const newRoom = (plan: DungeonPlan, kind: DungeonRoomKind, language: CampaignLanguage): DungeonRoom => ({
  id: freeDungeonId('r', roomsOf(plan)),
  kind,
  name: dungeonRoomName(kind, language),
  x: 50,
  y: 50,
  size: 'medium',
  secret: false,
  entrance: false,
  page: null,
  ...added,
});

export function addRoom(plan: DungeonPlan, sectionId: string, kind: DungeonRoomKind, language: CampaignLanguage = 'en'): DungeonPlan {
  if (roomsOf(plan).length >= MAX_DUNGEON.rooms || !sectionsOf(plan).some(s => s.id === sectionId)) return plan;
  const room = newRoom(plan, kind, language);
  return { ...plan, levels: plan.levels.map(l => ({ ...l, sections: l.sections.map(s => (s.id === sectionId ? { ...s, rooms: [...s.rooms, room] } : s)) })) };
}

// A level keeps at least one room; the room's ways go with it
export function removeRoom(plan: DungeonPlan, id: string): DungeonPlan {
  const level = plan.levels.find(l => l.sections.some(s => s.rooms.some(r => r.id === id)));
  if (!level || level.sections.flatMap(s => s.rooms).length === 1) return plan;
  return {
    ...plan,
    levels: plan.levels.map(l => (l !== level ? l : { ...l, sections: l.sections.map(s => ({ ...s, rooms: s.rooms.filter(r => r.id !== id) })).filter(s => s.rooms.length) })),
    ways: plan.ways.filter(w => w.from !== id && w.to !== id),
  };
}

export function addWay(plan: DungeonPlan, from: string, to: string, kind: WayKind): DungeonPlan {
  if (plan.ways.length >= MAX_DUNGEON.ways || !fits(plan, from, to, kind)) return plan;
  const way: Way = { id: freeDungeonId('w', plan.ways), from, to, kind, secret: false };
  return { ...plan, ways: [...plan.ways, { ...way, secret: mustHide(plan, way) }] };
}

export function setWay(plan: DungeonPlan, id: string, change: Partial<Pick<Way, 'kind' | 'secret'>>): DungeonPlan {
  const way = plan.ways.find(w => w.id === id);
  if (!way) return plan;
  const next = { ...way, ...change };
  if (!fits(plan, next.from, next.to, next.kind)) return plan;
  return { ...plan, ways: plan.ways.map(w => (w === way ? { ...next, secret: next.secret || mustHide(plan, next) } : w)) };
}

export const removeWay = (plan: DungeonPlan, id: string): DungeonPlan => ({ ...plan, ways: plan.ways.filter(w => w.id !== id) });

// A section starts with one room
export function addSection(plan: DungeonPlan, levelId: string, language: CampaignLanguage = 'en'): DungeonPlan {
  if (sectionsOf(plan).length >= MAX_DUNGEON.sections || roomsOf(plan).length >= MAX_DUNGEON.rooms) return plan;
  const section: Section = { id: freeDungeonId('s', sectionsOf(plan)), name: '', rooms: [newRoom(plan, 'chamber', language)] };
  return { ...plan, levels: plan.levels.map(l => (l.id === levelId ? { ...l, sections: [...l.sections, section] } : l)) };
}

export const renameSection = (plan: DungeonPlan, id: string, name: string): DungeonPlan => ({
  ...plan,
  levels: plan.levels.map(l => ({ ...l, sections: l.sections.map(s => (s.id === id ? { ...s, name: name.slice(0, MAX_DUNGEON.name) } : s)) })),
});

// Its rooms go to the level's first other section; a level's only section stays
export function removeSection(plan: DungeonPlan, id: string): DungeonPlan {
  const level = plan.levels.find(l => l.sections.some(s => s.id === id));
  if (!level || level.sections.length === 1) return plan;
  const gone = level.sections.find(s => s.id === id)!;
  const into = level.sections.find(s => s.id !== id)!;
  return {
    ...plan,
    levels: plan.levels.map(l => (l !== level ? l : { ...l, sections: l.sections.filter(s => s !== gone).map(s => (s === into ? { ...s, rooms: [...s.rooms, ...gone.rooms] } : s)) })),
  };
}

// Below the last one, with one section and one room
export function addLevel(plan: DungeonPlan, language: CampaignLanguage = 'en'): DungeonPlan {
  if (plan.levels.length >= MAX_DUNGEON.levels || sectionsOf(plan).length >= MAX_DUNGEON.sections || roomsOf(plan).length >= MAX_DUNGEON.rooms) return plan;
  const level: DungeonLevel = { id: freeDungeonId('l', plan.levels), secret: false, sections: [{ id: freeDungeonId('s', sectionsOf(plan)), name: '', rooms: [newRoom(plan, 'chamber', language)] }] };
  return { ...plan, levels: [...plan.levels, level] };
}

// Never the entrance's level; its rooms' ways go with it
export function removeLevel(plan: DungeonPlan, id: string): DungeonPlan {
  const index = plan.levels.findIndex(l => l.id === id);
  if (index <= 0) return plan;
  const rooms = new Set(plan.levels[index].sections.flatMap(s => s.rooms.map(r => r.id)));
  return { ...plan, levels: plan.levels.filter(l => l.id !== id), ways: plan.ways.filter(w => !rooms.has(w.from) && !rooms.has(w.to)) };
}

// A secret level hides the ways into it; never the first one
export const setLevel = (plan: DungeonPlan, id: string, secret: boolean): DungeonPlan =>
  hideWays({ ...plan, levels: plan.levels.map((l, i) => (l.id === id && i > 0 ? { ...l, secret } : l)) });

// The same rooms and ways, drawn the other way; the theme stays when both have it
export const setStyle = (plan: DungeonPlan, style: DungeonStyle): DungeonPlan =>
  style === plan.style ? plan : { ...plan, style, theme: THEMES_OF[style].includes(plan.theme) ? plan.theme : THEMES_OF[style][0] };

export const setDungeon = (plan: DungeonPlan, change: Partial<Pick<DungeonPlan, 'theme' | 'size' | 'seed'>>): DungeonPlan => ({ ...plan, ...change });
