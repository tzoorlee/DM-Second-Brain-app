import { CITY_HEIGHT, CITY_WIDTH } from '../city/build';
import { random } from '../city/geometry';
import { CityPlace, CityPlan, freeCityId, Gate, Landmark } from '../city/plan';
import type { Choice } from './choice';
import { settle } from './city';

// A castle from its seed: the keep on the far side from the gate, a few buildings round the
// courtyard, a gate and sometimes a postern, a moat when the DM wants one. The wall's size comes
// from the seed alone (castle.ts).

const plain = { guess: false, reason: '' };
const OTHERS: Landmark[] = ['hall', 'chapel', 'stable', 'barracks', 'tower', 'warehouse'];
// Half the room each takes on the picture, drawn large
const ROOM: Partial<Record<Landmark, number>> = { keep: 60, hall: 55, warehouse: 55, barracks: 50, stable: 45, chapel: 40, tower: 32 };
const CENTRE: [number, number] = [CITY_WIDTH / 2, CITY_HEIGHT / 2];
const toPercent = ([x, y]: [number, number]) => ({ x: Math.round((x / CITY_WIDTH) * 1000) / 10, y: Math.round((y / CITY_HEIGHT) * 1000) / 10 });
const at = (angle: number, far: number): [number, number] => [CENTRE[0] + Math.cos(angle) * far, CENTRE[1] + Math.sin(angle) * far];
const gap = (a: number, b: number) => Math.abs(((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

export function generateCastle(choice: Extract<Choice, { what: 'castle' }>, seed: number): CityPlan {
  const next = random(seed, 'castle', choice.moat);
  const moat = choice.moat === 'yes' || (choice.moat === 'any' && next() < 0.4);
  // The gate, on the wall; the postern, when there is one, on another side
  const door = next() * Math.PI * 2;
  const doors = [door, ...(next() < 0.3 ? [door + Math.PI * (0.75 + next() * 0.5)] : [])];
  const gates: Gate[] = doors.map((a, i) => {
    const { x, y } = toPercent(at(a, 240));
    return { id: `g${i + 1}`, name: '', known: false, x, y, road: null, ...plain };
  });

  // The keep away from the gate, then the others round the courtyard, off the way in
  const stand: { angle: number; far: number; room: number; landmark: Landmark }[] = [];
  const keepAngle = door + Math.PI + (next() - 0.5) * 0.8;
  stand.push({ angle: keepAngle, far: 95 + next() * 30, room: ROOM.keep!, landmark: 'keep' });
  const wanted = 2 + Math.floor(next() * 4);
  const pool = [...OTHERS];
  for (let tries = 0; stand.length - 1 < wanted && tries < 40 && pool.length; tries++) {
    const landmark = pool.splice(Math.floor(next() * pool.length), 1)[0];
    const room = ROOM[landmark]!;
    const angle = next() * Math.PI * 2;
    const far = 110 + next() * 40;
    const [x, y] = at(angle, far);
    const free = doors.every(d => gap(angle, d) > 0.55) && stand.every(s => Math.hypot(...at(s.angle, s.far).map((v, k) => v - [x, y][k]) as [number, number]) > s.room + room);
    if (free) stand.push({ angle, far, room, landmark });
    else pool.push(landmark);
  }
  const places: CityPlace[] = [];
  for (const s of stand) places.push({ page: null, id: freeCityId('a', places), ...toPercent(at(s.angle, s.far)), landmark: s.landmark, ...plain });

  return settle({
    version: 1, seed, size: 'castle', walls: true, water: { kind: 'none', angle: 0, harbour: false },
    squares: [{ id: 's1', x: 50, y: 50, ...plain }],
    districts: [],
    gates,
    places,
    surroundings: [],
    ...(moat ? { moat: true as const } : {}),
  });
}
