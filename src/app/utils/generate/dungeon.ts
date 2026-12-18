import { random } from '../city/geometry';
import type { RoomSize } from '../interior/plan';
import { DungeonLevel, DungeonPlan, DungeonRoom, DungeonRoomKind, DungeonSize, DungeonStyle, LEVELS_BY_SIZE, ROOMS_BY_SIZE, Section, Theme, THEMES_OF, Way, WayKind } from '../dungeon/plan';

// A dungeon from a theme, a size and a seed, with no AI and no names: the theme's usual
// rooms first, spread over the levels, joined from the entrance as a tree with a few loops,
// stairs between levels, and now and then a secret room behind a secret way.

export interface DungeonChoice {
  what: 'dungeon';
  style: DungeonStyle;
  theme: Theme | 'any';
  size: DungeonSize;
  levels: 'any' | 1 | 2 | 3 | 4;
}

// The rooms a theme always has, then those it draws from
type Kinds = Record<DungeonStyle, Partial<Record<Theme, DungeonRoomKind[]>>>;
const CORE: Kinds = {
  built: {
    crypt: ['hall', 'crypt', 'tomb', 'shrine'],
    ruin: ['hall', 'guard-post', 'barracks', 'storeroom'],
    temple: ['hall', 'shrine', 'cell', 'treasury'],
    lair: ['chamber', 'lair', 'storeroom', 'cell'],
    sewer: ['cistern', 'chamber', 'storeroom', 'lair'],
  },
  cave: {
    natural: ['cavern', 'lake', 'fungus', 'cavern'],
    mine: ['camp', 'dig', 'storeroom', 'collapsed'],
    lair: ['cavern', 'nest', 'lair', 'cavern'],
    settled: ['camp', 'storeroom', 'shrine', 'cavern'],
  },
};
const POOL: Kinds = {
  built: {
    crypt: ['crypt', 'tomb', 'tomb', 'shrine', 'hall', 'chamber', 'collapsed', 'cistern', 'treasury'],
    ruin: ['hall', 'guard-post', 'barracks', 'storeroom', 'armoury', 'chamber', 'collapsed', 'throne-room', 'cell'],
    temple: ['shrine', 'hall', 'cell', 'treasury', 'chamber', 'storeroom', 'crypt', 'cistern'],
    lair: ['lair', 'chamber', 'storeroom', 'cell', 'collapsed', 'cistern', 'chamber'],
    sewer: ['cistern', 'chamber', 'storeroom', 'lair', 'collapsed', 'chamber', 'cell'],
  },
  cave: {
    natural: ['cavern', 'cavern', 'cavern', 'lake', 'fungus', 'fungus', 'collapsed', 'nest'],
    mine: ['dig', 'dig', 'dig', 'cavern', 'storeroom', 'collapsed', 'camp', 'lake'],
    lair: ['cavern', 'cavern', 'nest', 'lair', 'fungus', 'collapsed', 'lake', 'storeroom'],
    settled: ['camp', 'camp', 'cavern', 'storeroom', 'fungus', 'lake', 'shrine', 'guard-post', 'cell'],
  },
};
const BIG: DungeonRoomKind[] = ['hall', 'crypt', 'cistern', 'lair', 'throne-room', 'barracks', 'cavern', 'lake', 'dig'];

const between = (r: () => number, [lo, hi]: [number, number]) => lo + Math.floor(r() * (hi - lo + 1));
const near = (a: DungeonRoom, b: DungeonRoom) => Math.hypot(a.x - b.x, (a.y - b.y) * 0.67);

export function generateDungeon(choice: DungeonChoice, seed: number): DungeonPlan {
  const { style } = choice;
  // The same numbers as before caves for a built one
  const r = random(seed, style === 'cave' ? 'cave' : 'dungeon', choice.theme, choice.size, choice.levels);
  const themes = THEMES_OF[style];
  const theme: Theme = choice.theme === 'any' || !themes.includes(choice.theme) ? themes[Math.floor(r() * themes.length)] : choice.theme;
  const [core, pool] = [CORE[style][theme]!, POOL[style][theme]!];
  const [least, most] = LEVELS_BY_SIZE[choice.size];
  const levelCount = choice.levels === 'any' ? between(r, [least, most]) : Math.min(most, Math.max(least, choice.levels));
  const total = Math.max(between(r, ROOMS_BY_SIZE[choice.size]), levelCount * 3);

  // The kinds, the entrance's first, the theme's core next
  const kinds: DungeonRoomKind[] = ['entrance', ...core];
  while (kinds.length < total) kinds.push(pool[Math.floor(r() * pool.length)]);
  kinds.length = total;
  // Each level its share, the first a little more
  const counts = Array.from({ length: levelCount }, (_, i) => Math.floor(total / levelCount) + (i < total % levelCount ? 1 : 0));

  let n = 0;
  let s = 0;
  const levels: DungeonLevel[] = [];
  const ways: Way[] = [];
  const addWay = (from: string, to: string, kind: WayKind) => ways.push({ id: `w${ways.length + 1}`, from, to, kind, secret: false });
  let arrival: DungeonRoom | null = null;
  const sectionsLeft = () => 8 - s;
  for (let li = 0; li < levelCount; li++) {
    const count = counts[li];
    // Spots on a loose grid, in an order of the seed's
    const cols = Math.ceil(Math.sqrt(count * 1.5));
    const rows = Math.ceil(count / cols) + 1;
    const spots = Array.from({ length: cols * rows }, (_, k) => [k % cols, Math.floor(k / cols)] as const)
      .map(spot => [spot, r()] as const)
      .sort((a, b) => a[1] - b[1])
      .map(([spot]) => spot);
    const rooms: DungeonRoom[] = [];
    for (let k = 0; k < count; k++) {
      const kind = kinds[n];
      const [cx, cy] = spots[k];
      const size: RoomSize = kind === 'entrance' ? 'small' : BIG.includes(kind) && r() < 0.6 ? 'large' : r() < 0.4 ? 'small' : 'medium';
      const x = Math.round(Math.min(92, Math.max(8, ((cx + 0.5) / cols) * 100 + (r() - 0.5) * (40 / cols))));
      const y = Math.round(Math.min(90, Math.max(10, ((cy + 0.5) / rows) * 100 + (r() - 0.5) * (40 / rows))));
      rooms.push({ id: `r${++n}`, kind, name: '', x, y, size, secret: false, entrance: kind === 'entrance', page: null, guess: true, reason: '' });
    }
    // The tree: from the entrance, or from where the way down arrives, the nearest room next
    const root = li === 0 ? rooms[0] : rooms.reduce((a, b) => (near(a, arrival!) <= near(b, arrival!) ? a : b));
    const joined = [root];
    const degree = new Map(rooms.map(q => [q.id, 0]));
    while (joined.length < rooms.length) {
      let best: [DungeonRoom, DungeonRoom] | null = null;
      for (const a of joined) for (const b of rooms) if (!joined.includes(b) && (!best || near(a, b) < near(...best))) best = [a, b];
      const [a, b] = best!;
      addWay(a.id, b.id, r() < 0.6 ? 'corridor' : 'door');
      degree.set(a.id, degree.get(a.id)! + 1);
      degree.set(b.id, degree.get(b.id)! + 1);
      // A cave's chambers stand close, and open into each other
      if (style === 'cave') {
        b.x = Math.round(a.x + (b.x - a.x) * 0.6);
        b.y = Math.round(a.y + (b.y - a.y) * 0.6);
      }
      joined.push(b);
    }
    if (style === 'cave') {
      // Back to the middle of the sheet
      const middle = (of: (q: DungeonRoom) => number) => Math.round(50 - (Math.min(...rooms.map(of)) + Math.max(...rooms.map(of))) / 2);
      const [dx, dy] = [middle(q => q.x), middle(q => q.y)];
      for (const q of rooms) [q.x, q.y] = [Math.min(92, Math.max(8, q.x + dx)), Math.min(90, Math.max(10, q.y + dy))];
    }
    // A few loops
    for (const a of rooms) {
      if (r() >= 0.15) continue;
      const others = rooms.filter(b => b !== a && !ways.some(w => (w.from === a.id && w.to === b.id) || (w.from === b.id && w.to === a.id))).sort((p, q) => near(a, p) - near(a, q));
      if (others[0]) {
        addWay(a.id, others[0].id, 'corridor');
        degree.set(a.id, degree.get(a.id)! + 1);
        degree.set(others[0].id, degree.get(others[0].id)! + 1);
      }
    }
    // Sections of nearby rooms, from west to east
    const want = Math.max(1, Math.min(sectionsLeft() - (levelCount - li - 1), Math.ceil(count / 5)));
    const sorted = [...rooms].sort((a, b) => a.x - b.x || a.y - b.y);
    const sections: Section[] = [];
    for (let k = 0; k < want; k++) {
      const part = sorted.slice(Math.floor((k * count) / want), Math.floor(((k + 1) * count) / want));
      if (part.length) sections.push({ id: `s${++s}`, name: '', rooms: rooms.filter(q => part.includes(q)) });
    }
    levels.push({ id: `l${li + 1}`, secret: false, sections });
    // The way down, from a room far from where this level is entered
    if (li < levelCount - 1) {
      const from = rooms.filter(q => q !== root).sort((a, b) => near(root, b) - near(root, a))[Math.floor(r() * Math.min(2, rooms.length - 1))] ?? root;
      arrival = from;
      const down: WayKind = r() < 0.6 ? 'stairs' : r() < 0.5 ? 'ladder' : 'shaft';
      ways.push({ id: '', from: from.id, to: `r${n + 1}`, kind: down, secret: false });
    }
  }
  // The ways down point at a placeholder: the nearest room of the level below, where its tree starts
  const all = levels.flatMap(l => l.sections.flatMap(q => q.rooms));
  const levelOf = new Map(levels.flatMap((l, i) => l.sections.flatMap(q => q.rooms.map(room => [room.id, i] as const))));
  for (const w of ways.filter(w => w.id === '')) {
    const from = all.find(q => q.id === w.from)!;
    const below = all.filter(q => levelOf.get(q.id) === levelOf.get(from.id)! + 1);
    w.to = below.reduce((a, b) => (near(a, from) <= near(b, from) ? a : b)).id;
  }
  ways.forEach((w, i) => (w.id = `w${i + 1}`));

  // Secret rooms: leaves of the tree, never the entrance nor a room with a way down or up
  const touches = (id: string) => ways.filter(w => w.from === id || w.to === id);
  const leaves = all.filter(q => !q.entrance && touches(q.id).length === 1 && touches(q.id).every(w => w.kind === 'door' || w.kind === 'corridor'));
  const secrets = Math.floor(all.length / 8);
  for (const q of leaves.map(q => [q, r()] as const).sort((a, b) => a[1] - b[1]).slice(0, secrets).map(([q]) => q)) {
    q.secret = true;
    for (const w of touches(q.id)) {
      w.secret = true;
      w.kind = 'door';
    }
  }
  return { version: 1, seed, style, theme, size: choice.size, levels, ways };
}
