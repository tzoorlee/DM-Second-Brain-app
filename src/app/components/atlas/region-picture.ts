import { drawRegion, HEIGHT, WIDTH } from '../../utils/region/draw';
import type { Geography } from '../../utils/region/geography';
import { atlasApi } from './api';

const SCALE = 2;

// The land as a JPEG, in base64. Drawn by the browser: nothing leaves this computer.
async function toPicture(geography: Geography): Promise<string> {
  const url = URL.createObjectURL(new Blob([drawRegion(geography)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [WIDTH * SCALE, HEIGHT * SCALE];
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  } catch {
    throw new Error('The browser could not draw the picture: try again.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Draws both pictures and saves them with the land. Answers the map's id.
export async function saveRegion(map: { id: string | null; name: string; place: string | null }, geography: Geography): Promise<string> {
  const image = await toPicture(geography);
  const send = async () => {
    const players = await atlasApi.playersRegion(geography);
    return atlasApi.saveRegion({ id: map.id, name: map.name, place: map.place, geography, image, playersImage: await toPicture(players.geography), playersKey: players.key });
  };
  try {
    return (await send()).id;
  } catch (err) {
    // A page was shown or hidden while drawing
    if (!/meanwhile/.test((err as Error).message)) throw err;
    return (await send()).id;
  }
}
