import { CITY_HEIGHT, CITY_SCALE, CITY_WIDTH, drawCity } from '../../utils/city/draw';
import type { CityPlan } from '../../utils/city/plan';
import { drawInterior, INTERIOR_HEIGHT, INTERIOR_WIDTH } from '../../utils/interior/draw';
import type { InteriorPlan } from '../../utils/interior/plan';
import type { Seen } from '../../utils/dungeon/check';
import { drawDungeon, DUNGEON_HEIGHT, DUNGEON_WIDTH } from '../../utils/dungeon/draw';
import type { DungeonPlan } from '../../utils/dungeon/plan';
import { drawRegion, HEIGHT, WIDTH } from '../../utils/region/draw';
import type { Geography } from '../../utils/region/geography';
import { atlasApi } from './api';

// A region is 3000 × 2000; a city 4500 × 3000, for its small houses
const REGION_SCALE = 2;

// A drawing as a JPEG, in base64. Drawn by the browser: nothing leaves this computer.
async function toPicture(svg: string, width: number, height: number): Promise<string> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, height];
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  } catch {
    throw new Error('The browser could not draw the picture: try again.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A page shown or hidden while drawing: the players' picture is drawn again once
async function twice<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (err) {
    if (!/meanwhile/.test((err as Error).message)) throw err;
    return send();
  }
}

const regionPicture = (g: Geography) => toPicture(drawRegion(g), WIDTH * REGION_SCALE, HEIGHT * REGION_SCALE);
const cityPicture = (plan: CityPlan) => toPicture(drawCity(plan), CITY_WIDTH * CITY_SCALE, CITY_HEIGHT * CITY_SCALE);

// Draws both pictures and saves them with the land. Answers the map's id.
export async function saveRegion(map: { id: string | null; name: string; place: string | null; studio?: number; world?: boolean }, geography: Geography): Promise<string> {
  const image = await regionPicture(geography);
  const { id } = await twice(async () => {
    const players = await atlasApi.playersRegion(geography);
    return atlasApi.saveRegion({ id: map.id, name: map.name, place: map.place, studio: map.studio, world: map.world, geography, image, playersImage: await regionPicture(players.geography), playersKey: players.key });
  });
  return id;
}

// The same for a city. `replace`: the map has a picture of its own, which the DM said to replace.
export async function saveCity(map: { id: string | null; name: string; place: string | null; studio?: number; world?: boolean }, plan: CityPlan, replace = false): Promise<string> {
  const image = await cityPicture(plan);
  const { id } = await twice(async () => {
    const players = await atlasApi.playersCity(plan);
    return atlasApi.saveCity({ id: map.id, name: map.name, place: map.place, studio: map.studio, world: map.world, plan, image, playersImage: await cityPicture(players.plan), playersKey: players.key, replace });
  });
  return id;
}

const interiorPicture = (plan: InteriorPlan) => toPicture(drawInterior(plan), INTERIOR_WIDTH, INTERIOR_HEIGHT);

// The same for a building
export async function saveInterior(map: { id: string | null; name: string; place: string | null; studio?: number; world?: boolean }, plan: InteriorPlan, replace = false): Promise<string> {
  const image = await interiorPicture(plan);
  const { id } = await twice(async () => {
    const players = await atlasApi.playersInterior(plan);
    return atlasApi.saveInterior({ id: map.id, name: map.name, place: map.place, studio: map.studio, world: map.world, plan, image, playersImage: await interiorPicture(players.plan), playersKey: players.key, replace });
  });
  return id;
}

const dungeonPicture = (plan: DungeonPlan, seen?: Seen) => toPicture(drawDungeon(plan, { seen }), DUNGEON_WIDTH, DUNGEON_HEIGHT);

// The same for a dungeon: the players' picture shows what the party found in the saved map
export async function saveDungeon(map: { id: string | null; name: string; place: string | null; studio?: number; world?: boolean }, plan: DungeonPlan, replace = false): Promise<string> {
  const image = await dungeonPicture(plan);
  const { id } = await twice(async () => {
    const players = await atlasApi.playersDungeon(plan, replace ? null : map.id);
    return atlasApi.saveDungeon({ id: map.id, name: map.name, place: map.place, studio: map.studio, world: map.world, plan, image, playersImage: await dungeonPicture(plan, players.seen), playersKey: players.key, replace });
  });
  return id;
}

// After a click at the table: the players' picture of what the party found, drawn and shown
export async function showExplored(id: string, plan: DungeonPlan, show = true): Promise<void> {
  await twice(async () => {
    const players = await atlasApi.playersDungeon(plan, id);
    await atlasApi.dungeonPicture(id, await dungeonPicture(plan, players.seen), players.key, show);
  });
}
