// Links to Watabou's map generators (https://watabou.github.io), already filled in. Used by
// the server and by the browser. The choices are the generators' own words, so most of them
// go into the link as they are.

export const GENERATOR_IDS = ['city', 'village', 'dwelling', 'cave', 'dungeon'] as const;
export type GeneratorId = (typeof GENERATOR_IDS)[number];

// How a map was drawn
export interface Drawing {
  generator: GeneratorId;
  // Sent to Watabou's site; empty to keep it here
  name: string;
  people: number | null;
  choices: string[];
  seed: number;
}

export interface Generator {
  label: string;
  path: string;
  people: boolean;
  // At most one choice from each
  groups: { label: string; options: string[] }[];
  extras: string[];
}

export const MAX_PEOPLE = 1_000_000;
export const MAX_SEED = 999_999_999;

export const GENERATORS: Record<GeneratorId, Generator> = {
  city: {
    label: 'City or town',
    path: 'city-generator',
    people: true,
    groups: [{ label: 'Sea', options: ['sea east', 'sea north', 'sea west', 'sea south'] }],
    extras: ['river', 'walls', 'citadel', 'temple', 'plaza', 'shanty town', 'farms', 'crossroads'],
  },
  village: {
    label: 'Village',
    path: 'village-generator',
    people: true,
    groups: [
      { label: 'Water', options: ['river', 'coast', 'island', 'pond', 'confluence', 'estuary'] },
      { label: 'Road', options: ['highway', 'crossroads', 'dead end', 'isolated'] },
      { label: 'Houses', options: ['sparse', 'dense'] },
      { label: 'Ground', options: ['sand', 'snow'] },
    ],
    extras: ['farmland', 'uncultivated', 'no orchards', 'no square', 'grove', 'palisade', 'organic'],
  },
  dwelling: {
    label: 'Inn or house',
    path: 'dwellings',
    people: false,
    groups: [
      { label: 'Rooms', options: ['tavern', 'gothic'] },
      { label: 'Size', options: ['small', 'medium', 'large'] },
      { label: 'Height', options: ['low', 'tall'] },
    ],
    extras: ['basement', 'square', 'spiral', 'hallways', 'blank', 'transparent'],
  },
  cave: {
    label: 'Cave or glade',
    path: 'cave-generator',
    people: false,
    groups: [
      { label: 'Place', options: ['cave', 'glade'] },
      { label: 'Size', options: ['small', 'medium', 'large', 'huge'] },
      { label: 'Layout', options: ['hub', 'chambers', 'burrows'] },
      { label: 'Entrances', options: ['sealed', 'entrance', 'passage', 'junction'] },
      { label: 'Water', options: ['dry', 'wet', 'flooded'] },
    ],
    extras: ['road', 'tight'],
  },
  dungeon: {
    label: 'Dungeon',
    path: 'one-page-dungeon',
    people: false,
    groups: [
      { label: 'Kind', options: ['temple', 'tomb', 'dwelling'] },
      { label: 'Size', options: ['small', 'medium', 'large'] },
      { label: 'Layout', options: ['winding', 'compact'] },
      { label: 'Rooms', options: ['cramped', 'spacious'] },
      { label: 'Water', options: ['dry', 'wet', 'flooded'] },
      { label: 'Secret rooms', options: ['secret', 'no secrets'] },
      { label: 'Second way in', options: ['backdoor', 'no backdoor'] },
      { label: 'Stairs down', options: ['single-level', 'multi-level'] },
      { label: 'Symmetry', options: ['ordered', 'chaotic'] },
    ],
    extras: ['crumbling', 'treasure', 'dangerous', 'round', 'colonnades'],
  },
};

// Choices whose word doesn't say enough
export const HINTS: Record<string, string> = {
  entrance: 'one entrance',
  passage: 'two entrances',
  junction: 'many entrances',
  sealed: 'no entrance',
  blank: 'few windows',
  transparent: 'many windows',
  spiral: 'spiral stairs',
  square: 'rectangular plan',
  hallways: 'more corridors',
  organic: 'winding roads',
  tight: 'caves close together',
  dangerous: 'more dead bodies',
};

export function generatorFor(type: string | undefined): GeneratorId {
  const t = type?.toLowerCase();
  return t === 'city' || t === 'dungeon' ? t : 'village';
}

// The choices this generator knows, the first of each group
export function cleanChoices(generator: GeneratorId, choices: string[]): string[] {
  const { groups, extras } = GENERATORS[generator];
  const taken = new Set<unknown>();
  return choices.filter(choice => {
    const key = groups.find(g => g.options.includes(choice)) ?? (extras.includes(choice) ? choice : null);
    if (key === null || taken.has(key)) return false;
    taken.add(key);
    return true;
  });
}

const SEA: Record<string, string> = { 'sea east': '0', 'sea north': '0.5', 'sea west': '1', 'sea south': '1.5' };

// Their names in the city generator's link
const CITY_FLAGS: Record<string, string> = { 'shanty town': 'shantytown', crossroads: 'hub' };

// How many districts a city of this many people has
const citySize = (people: number | null) => (people === null ? 15 : Math.min(100, Math.max(6, Math.ceil(0.9 * people ** 0.385))));

export function watabouUrl({ generator, name, people, choices, seed }: Drawing): string {
  const known = cleanChoices(generator, choices);
  const params = new URLSearchParams({ seed: String(seed) });
  if (name.trim()) params.set('name', name.trim());
  const take = (...options: string[]) => known.find(c => options.includes(c));
  let tags = known;

  if (generator === 'city') {
    if (people !== null) params.set('population', String(people));
    params.set('size', String(citySize(people)));
    for (const flag of GENERATORS.city.extras) params.set(CITY_FLAGS[flag] ?? flag, known.includes(flag) ? '1' : '0');
    const sea = take(...Object.keys(SEA));
    params.set('coast', sea ? '1' : '0');
    if (sea) params.set('sea', SEA[sea]);
    tags = [];
  } else if (generator === 'village') {
    if (people !== null) params.set('pop', String(people));
    const style = take('sand', 'snow');
    if (style) params.set('style', style);
    tags = known.filter(c => c !== style);
  } else if (generator === 'dwelling') {
    const rooms = take('tavern', 'gothic');
    if (rooms) params.set('rooms', rooms);
    params.set('view', 'plan');
    tags = known.filter(c => c !== rooms);
  } else if (generator === 'cave') {
    params.set('glade', take('glade') ? '1' : '0');
    tags = known.filter(c => c !== 'cave' && c !== 'glade');
  }
  if (tags.length) params.set('tags', tags.join(','));
  return `https://watabou.github.io/${GENERATORS[generator].path}/?${params}`;
}

export const newSeed = () => 1 + Math.floor(Math.random() * MAX_SEED);
