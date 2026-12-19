import crypto from 'crypto';
import path from 'path';
import { z } from 'zod';
import { CampaignError } from './campaign-error';
import { conventions, languageOf, MAX_REQUEST, MAX_TEXT, NAMES_FILE, placeNow, readIn, rulesIn, taken, type Place } from './names';
import { cleanName, nameKey, parseNames } from './names-format';
import { addPeople, cleanPerson, isPersonKind, parsePeople, PERSON_KINDS, personKey, type PeopleGroup, type Person } from './people-format';
import type { StudioModel } from './studio-ai';
import { PEOPLE_ASK_SYSTEM, PEOPLE_SYSTEM } from './studio-prompts';
import { writeFileAtomic } from './studio-steps';

// The stock of people ready to play, beside the stock of names and with its rules: it belongs to
// the world, or to a campaign with no world, and what was used stays in the campaign. DM only:
// no ingest and no other AI conversation reads it.

export const PEOPLE_FILE = 'output/people.md';
const STATE = '.dm-second-brain/people.json';

// used: the people taken from the stock here. rules: what the AI last read, in the vault that owns the stock.
const StateSchema = z.object({ version: z.literal(1), used: z.array(z.string()), rules: z.string().nullable() });
type State = z.infer<typeof StateSchema>;

export interface PeopleView {
  // The stock without the people already met
  groups: PeopleGroup[];
  // The world that owns the stock; null when it is of the open vault, which can change it
  world: string | null;
  // The whole file, only where it can be changed
  text: string | null;
  // What the AI read changed since
  older: boolean;
  // The open vault, sent back with every change
  vault: string;
}

function readState(root: string): State {
  const text = readIn(root, STATE);
  if (!text) return { version: 1, used: [], rules: null };
  try {
    return StateSchema.parse(JSON.parse(text));
  } catch {
    throw new CampaignError(`${STATE} can't be read: fix it, or move it away to start again.`, 500);
  }
}
const saveState = (root: string, state: State) => writeFileAtomic(path.join(root, STATE), JSON.stringify(state, null, 2) + '\n');

// What the AI may know of the world. Never the geography, the lore pillars or the wiki: they
// hold secrets, and a stranger must not give one away.
const READ = ['Naming Conventions', 'Tone and Atmosphere', 'Things that do NOT exist in this world', 'Style notes for the agent'];
const material = (root: string) => READ.map(h => [h, rulesIn(root, h)]).filter(([, text]) => text).map(([h, text]) => `# ${h}\n${text}`).join('\n\n');
const mark = (root: string) => crypto.createHash('sha256').update(material(root)).digest('hex').slice(0, 16);

export const peopleView = () => viewOf(placeNow());

function viewOf(place: Place): PeopleView {
  const root = place.owner;
  const text = readIn(root, PEOPLE_FILE);
  const met = new Set(readState(place.campaign).used);
  const { rules } = readState(root);
  return {
    groups: parsePeople(text).map(g => ({
      title: g.title,
      kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, people]) => [k, people.filter(p => !met.has(personKey(p)))]).filter(([, people]) => people.length)),
    })),
    world: place.world,
    text: place.world === null ? text : null,
    older: rules !== null && rules !== mark(root),
    vault: place.id,
  };
}

function requireOwner(vault?: string): Place {
  const place = placeNow(vault);
  if (place.world !== null) throw new CampaignError('These people are the world’s: open the world to change them.', 409);
  return place;
}

// `base` is the file as the DM opened it: people added meanwhile are never lost
export function savePeople(text: string, base: string, vault?: string): PeopleView {
  const place = requireOwner(vault);
  if (text.length > MAX_TEXT) throw new CampaignError('The list of people is too long.', 400);
  if (readIn(place.owner, PEOPLE_FILE) !== base) throw new CampaignError('The people changed meanwhile: reload the page.', 409);
  writeFileAtomic(path.join(place.owner, PEOPLE_FILE), text);
  return viewOf(place);
}

// What the model answers
export type PersonIdea = Person;
export interface PeopleIdea {
  title: string;
  women: PersonIdea[];
  men: PersonIdea[];
  anyone: PersonIdea[];
}

type Filled = PeopleView & { added: number };
const running = new Map<string, Promise<Filled>>();

async function runFill(model: StudioModel, place: Place): Promise<Filled> {
  const root = place.owner;
  if (!conventions(root)) throw new CampaignError('Write the naming conventions first, and approve the step.', 409);
  const read = mark(root);
  // A damaged file stops here, before the AI is paid
  readState(root);
  const names = parseNames(readIn(root, NAMES_FILE)).map(g => [g.title, PERSON_KINDS.filter(k => g.kinds[k])] as const).filter(([, kinds]) => kinds.length);
  const people = parsePeople(readIn(root, PEOPLE_FILE)).flatMap(g => Object.values(g.kinds).flat());
  const ideas = await model.proposePeople(PEOPLE_SYSTEM, [
    `# Output language\n${languageOf(root)}`,
    material(root),
    `# Groups in the stock of names, with their kinds\n${names.map(([title, kinds]) => `${title}: ${kinds.join(', ')}`).join('\n') || '(none)'}`,
    `# People already in the stock: give others\n${people.map(p => `${p.who}; ${p.manner}; ${p.wants}`).join('\n') || '(none)'}`,
    'No habit in manner is one of the examples in the style notes, nor a variation of one.',
  ].join('\n\n'));
  // Read again: the DM may have saved a correction while the AI was writing
  const { text, added } = addPeople(readIn(root, PEOPLE_FILE), ideas.map(g => ({ title: g.title, kinds: { Women: g.women, Men: g.men, Anyone: g.anyone } })));
  if (!added) throw new CampaignError('The AI gave no new person: try again.', 502);
  writeFileAtomic(path.join(root, PEOPLE_FILE), text);
  saveState(root, { ...readState(root), rules: read });
  return { ...viewOf(place), added };
}

// Saved at once, so that nothing paid for is lost. One at a time for a vault.
export function fillPeople(model: StudioModel, vault?: string): Promise<Filled> {
  const place = requireOwner(vault);
  const fill = running.get(place.owner) ?? runFill(model, place).finally(() => running.delete(place.owner));
  running.set(place.owner, fill);
  return fill;
}

export function markPersonUsed(key: string, vault?: string): void {
  const root = placeNow(vault).campaign;
  const state = readState(root);
  if (!key || key.length > 4000) throw new CampaignError('Send the person to use.', 400);
  if (!state.used.includes(key)) saveState(root, { ...state, used: [...state.used, key] });
}

// Someone made to measure, at the table. `before`: the names of those it just gave.
export async function askPerson(model: StudioModel, input: { request: string; group: string; kind: string; before: string[] }, vault?: string): Promise<{ person: Person; names: string[] }> {
  const request = input.request.trim().slice(0, MAX_REQUEST);
  if (!request) throw new CampaignError('Say who you need.', 400);
  const place = placeNow(vault);
  const root = place.owner;
  const before = input.before.slice(0, 60);
  // Read before the AI is paid: a damaged file stops here
  const gone = taken(place);
  for (const b of before) gone.add(nameKey(b));
  const manners = parsePeople(readIn(root, PEOPLE_FILE)).flatMap(g => Object.values(g.kinds).flat()).map(p => p.manner).filter(Boolean).slice(0, 100);
  const idea = await model.proposePerson(PEOPLE_ASK_SYSTEM, [
    `# Output language\n${languageOf(root)}`,
    material(root),
    input.group && `# Group chosen\n${input.group}`,
    isPersonKind(input.kind) && `# Kind chosen\n${input.kind}`,
    before.length > 0 && `# People already given: give another\n${before.join('\n')}`,
    manners.length > 0 && `# Habits already taken: give another\n${manners.join('\n')}`,
    `# The DM asks for\n${request}`,
    // Said here too, because a quick answer copies them otherwise
    "The habit in manner is a new one that comes from this person's trade or story: not one of the examples in the style notes, nor a variation of one.",
  ].filter(Boolean).join('\n\n'));
  const person = cleanPerson(idea);
  if (!person) throw new CampaignError('The AI gave no new person: try again.', 502);
  // The best name first. With none left the person is still good.
  const names = idea.names.map(cleanName).filter(n => {
    const free = nameKey(n) && !gone.has(nameKey(n));
    gone.add(nameKey(n));
    return free;
  });
  return { person, names };
}
