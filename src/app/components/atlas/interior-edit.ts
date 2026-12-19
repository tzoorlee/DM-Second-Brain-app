import type { CampaignLanguage } from '../../utils/campaign-language';
import { roomName } from '../../utils/interior/check';
import { Floor, freeInteriorId, InteriorPlan, Level, LEVELS, MAX_INTERIOR, Room, RoomKind } from '../../utils/interior/plan';

// The editor's changes to a building's plan. Each gives a new plan, or the same one when the
// change can't be made. Rooms and floors go by id.

const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
const allRooms = (plan: InteriorPlan) => plan.floors.flatMap(f => f.rooms);
// What the DM decides is no longer a guess
const added = { guess: false, reason: '' };
// The room a new floor starts with
const FIRST: Record<Level, RoomKind> = { cellar: 'cellar', ground: 'hall', upper: 'bedroom', attic: 'storeroom' };

export const findRoom = (plan: InteriorPlan, id: string) => allRooms(plan).find(r => r.id === id);

const editRoom = (plan: InteriorPlan, id: string, to: (room: Room) => Room): InteriorPlan =>
  findRoom(plan, id) ? { ...plan, floors: plan.floors.map(f => ({ ...f, rooms: f.rooms.map(r => (r.id === id ? to(r) : r)) })) } : plan;

export type RoomChange = Partial<Pick<Room, 'kind' | 'name' | 'size' | 'known' | 'secret' | 'page'>>;

export const setRoom = (plan: InteriorPlan, id: string, change: RoomChange) =>
  editRoom(plan, id, r => ({ ...r, ...change, ...(change.name === undefined ? {} : { name: change.name.slice(0, MAX_INTERIOR.name) }), guess: false }));

export const moveRoom = (plan: InteriorPlan, id: string, [x, y]: [number, number]) => editRoom(plan, id, r => ({ ...r, x: round(x), y: round(y), guess: false }));

const newRoom = (plan: InteriorPlan, kind: RoomKind, language: CampaignLanguage): Room => ({
  id: freeInteriorId('r', allRooms(plan)),
  kind,
  name: roomName(kind, language),
  x: 50,
  y: 50,
  size: 'medium',
  known: false,
  secret: false,
  page: null,
  ...added,
});

export function addRoom(plan: InteriorPlan, floorId: string, kind: RoomKind, language: CampaignLanguage = 'en'): InteriorPlan {
  const floor = plan.floors.find(f => f.id === floorId);
  if (!floor || floor.rooms.length >= MAX_INTERIOR.rooms) return plan;
  return { ...plan, floors: plan.floors.map(f => (f === floor ? { ...f, rooms: [...f.rooms, newRoom(plan, kind, language)] } : f)) };
}

// A floor keeps at least one room
export function removeRoom(plan: InteriorPlan, id: string): InteriorPlan {
  const floor = plan.floors.find(f => f.rooms.some(r => r.id === id));
  if (!floor || floor.rooms.length === 1) return plan;
  return { ...plan, floors: plan.floors.map(f => (f === floor ? { ...f, rooms: f.rooms.filter(r => r.id !== id) } : f)) };
}

// In its place among the levels, once a level
export function addFloor(plan: InteriorPlan, level: Level, language: CampaignLanguage = 'en'): InteriorPlan {
  if (plan.floors.some(f => f.level === level) || plan.floors.length >= MAX_INTERIOR.floors) return plan;
  const floor: Floor = { id: freeInteriorId('f', plan.floors), level, secret: false, rooms: [newRoom(plan, FIRST[level], language)] };
  return { ...plan, floors: [...plan.floors, floor].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)) };
}

// Every building has its ground floor
export function removeFloor(plan: InteriorPlan, floorId: string): InteriorPlan {
  const floor = plan.floors.find(f => f.id === floorId);
  if (!floor || floor.level === 'ground') return plan;
  return { ...plan, floors: plan.floors.filter(f => f !== floor) };
}

export const setFloor = (plan: InteriorPlan, floorId: string, secret: boolean): InteriorPlan => ({
  ...plan,
  floors: plan.floors.map(f => (f.id === floorId && f.level !== 'ground' ? { ...f, secret } : f)),
});

// A craft only for a workshop, which always has one
export function setBuilding(plan: InteriorPlan, change: Partial<Pick<InteriorPlan, 'kind' | 'craft' | 'size' | 'seed'>>): InteriorPlan {
  const next = { ...plan, ...change };
  return { ...next, craft: next.kind === 'workshop' ? (next.craft ?? 'other') : null };
}

// The floor on screen once the plan is replaced: the same level, else the ground floor; the
// ground floor for a new building
export function floorAfter(before: InteriorPlan, floorId: string, after: InteriorPlan, fresh: boolean): string {
  const level = before.floors.find(f => f.id === floorId)?.level;
  const ground = after.floors.find(f => f.level === 'ground')!.id;
  return fresh ? ground : (after.floors.find(f => f.level === level)?.id ?? ground);
}
