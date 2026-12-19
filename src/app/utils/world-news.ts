import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { CALENDAR_FILE, compareDates, HARPTOS, parseCalendar } from './calendar-format';
import { CampaignError } from './campaign-error';
import { latestIngestedSession, openIngest, sessionDate } from './ingest-sources';
import { WORLD_BIBLE, writeFileAtomic } from './studio-steps';
import { Batch, FactsFile, factsFileOf, factsFilesOf, isBatchIn, isFactsIdTaken, liveBatches, readFactsFile, SentFact, writeFactsFile } from './world-batches';
import { getField } from './worldbible';

// "News from the world": the facts other groups brought, and the DM's answer to each in this
// campaign. How pages and maps go through them is in world-link.ts.

const STATE = '.dm-second-brain/world-news.json';
// Who a file of accepted facts is from, in the campaign's own raw/facts/
const FROM_WORLD = 'world';

const ANSWERS = ['accept', 'postpone', 'ignore'] as const;
export type NewsAnswer = (typeof ANSWERS)[number];
export const isNewsAnswer = (value: unknown): value is NewsAnswer => ANSWERS.includes(value as NewsAnswer);

// after: the last session when it was postponed. written: it came with the world's own text.
const AnswerSchema = z.object({ answer: z.enum(ANSWERS), after: z.number().optional(), written: z.boolean().optional() });
const StateSchema = z.object({ version: z.literal(1), answers: z.record(z.string(), AnswerSchema) });
type Answers = z.infer<typeof StateSchema>['answers'];

export interface NewsFact {
  id: string;
  date: string;
  text: string;
  // The campaign it comes from
  from: string;
  map: boolean;
  // ask: waits for the DM. later: not yet, by this campaign's present. accepted: to be
  // written here. writing: in the file that waits for an ingest here. written: it is in.
  state: 'ask' | 'later' | 'postponed' | 'accepted' | 'writing' | 'written' | 'ignored';
  // Its date and the present can't be compared
  undated: boolean;
  // Part of it is in the pages or maps here: too late to ignore it
  arrived: boolean;
}

export interface WorldNewsView {
  present: string | null;
  facts: NewsFact[];
  // The file waiting for an ingest here, by its source id
  writing: string | null;
}

export function readAnswers(campaign: string): Answers {
  const file = path.join(campaign, STATE);
  if (!fs.existsSync(file)) return {};
  try {
    return StateSchema.parse(JSON.parse(fs.readFileSync(file, 'utf-8'))).answers;
  } catch {
    throw new CampaignError(`${STATE} can't be read: fix it to follow the world again.`, 500);
  }
}

const saveAnswers = (campaign: string, answers: Answers) => writeFileAtomic(path.join(campaign, STATE), JSON.stringify({ version: 1, answers }, null, 2) + '\n');

// The facts in a file of the world. What 0.35.0 recorded has no text of its own: if its file
// is gone too, the DM can still answer.
export function factsIn(world: string, batch: Batch): SentFact[] {
  if (batch.sent) return batch.sent;
  const file = path.join(world, factsFileOf(batch.id));
  if (fs.existsSync(file)) return readFactsFile(fs.readFileSync(file, 'utf-8')).facts;
  return (batch.facts ?? []).map(id => ({ id, date: '', text: `(${factsFileOf(batch.id)} is gone from the world: what it said is not known)`, pages: [], map: null }));
}

// The accepted facts an ingest of this campaign wrote
export const ingestedHere = (campaign: string) => new Set(factsFilesOf(campaign, FROM_WORLD).filter(f => f.ingested).flatMap(f => f.facts));

// They came with the world's pages: nothing is left to write
export function markWritten(campaign: string, ids: string[]): void {
  if (!ids.length) return;
  const answers = readAnswers(campaign);
  saveAnswers(campaign, { ...answers, ...Object.fromEntries(ids.map(id => [id, { answer: 'accept' as const, written: true }])) });
}

// The date of the last session in the wiki, or before the first the campaign's start date
function presentOf(campaign: string): string | null {
  const last = latestIngestedSession();
  if (last) return sessionDate(last);
  const bible = path.join(campaign, WORLD_BIBLE);
  return (fs.existsSync(bible) && getField(fs.readFileSync(bible, 'utf-8'), 'Campaign', 'Start date in the world')) || null;
}

function calendarOf(world: string) {
  const file = path.join(world, CALENDAR_FILE);
  const calendar = fs.existsSync(file) ? parseCalendar(fs.readFileSync(file, 'utf-8')) : HARPTOS;
  // The wiki is born with the months of Harptos
  return calendar.entries.length ? calendar : HARPTOS;
}

export const pageMark = (b: Batch, p: { path: string }) => `${b.id} ${p.path}`;
export const mapMark = (b: Batch, id: string) => `${b.id} map:${id}`;

// `had`: the files of facts already in the pages here. `settled`: of the others, what is done.
export function newsView(l: { world: string; campaign: string }, { had, settled }: { had: string[]; settled: string[] }, titleOf: (campaign: string) => string): WorldNewsView {
  const answers = readAnswers(l.campaign);
  const files = factsFilesOf(l.campaign, FROM_WORLD);
  const ingested = ingestedHere(l.campaign);
  const waiting = files.find(f => !f.ingested) ?? null;
  const present = presentOf(l.campaign);
  const calendar = calendarOf(l.world);
  const last = latestIngestedSession();
  const facts = liveBatches(l.world).filter(b => b.campaign !== path.basename(l.campaign)).flatMap(b => {
    // A campaign made later has them from the start: nothing to ask
    const known = (id: string) => !had.includes(b.id) || id in answers;
    if (!isBatchIn(l.world, b)) return [];
    const pagesDone = b.pages.filter(p => settled.includes(pageMark(b, p))).length;
    return factsIn(l.world, b).filter(f => known(f.id)).map((f): NewsFact => {
      const given = answers[f.id];
      const order = present === null ? null : compareDates(calendar, f.date, present);
      const state = (): NewsFact['state'] => {
        // Its map may still wait for another fact on the same one
        if (given?.written || ingested.has(f.id) || (given?.answer === 'accept' && pagesDone > 0 && pagesDone === b.pages.length)) return 'written';
        if (given?.answer === 'ignore') return 'ignored';
        if (given?.answer === 'accept') return waiting?.facts.includes(f.id) ? 'writing' : 'accepted';
        if (order !== null && order > 0) return 'later';
        return given?.answer === 'postpone' && last <= (given.after ?? 0) ? 'postponed' : 'ask';
      };
      return { id: f.id, date: f.date, text: f.text, from: titleOf(b.campaign), map: f.map !== null, state: state(), undated: order === null, arrived: given?.answer === 'accept' && (pagesDone > 0 || (f.map !== null && settled.includes(mapMark(b, f.map)))) };
    });
  });
  return { present, facts, writing: waiting?.id ?? null };
}

// What waits for the DM: an answer, or the accepted facts to write
export const newsToLook = (v: WorldNewsView) =>
  v.facts.filter(f => f.state === 'ask').length + (v.facts.some(f => f.state === 'accepted' || f.state === 'writing') ? 1 : 0);

const waitingIn = (campaign: string, view: WorldNewsView) => factsFilesOf(campaign, FROM_WORLD).find(f => f.id === view.writing);

// Writes the file that waits with these facts, or removes it when none is left
function rewrite(l: { campaign: string; title: string }, { id, n }: Pick<FactsFile, 'id' | 'n'>, facts: SentFact[]): void {
  const file = path.join(l.campaign, factsFileOf(id));
  if (facts.length) writeFileAtomic(file, writeFactsFile(FROM_WORLD, l.title, n, facts));
  else fs.rmSync(file, { force: true });
}

const factsOfFile = (campaign: string, id: string) => readFactsFile(fs.readFileSync(path.join(campaign, factsFileOf(id)), 'utf-8')).facts;

function notWhileIngesting(): void {
  if (openIngest()) throw new CampaignError('An ingest is open: finish or discard it first.', 409);
}

export function answerNews(l: { campaign: string; title: string }, view: WorldNewsView, id: string, answer: NewsAnswer): void {
  notWhileIngesting();
  const fact = view.facts.find(f => f.id === id);
  if (!fact) throw new CampaignError('That fact is no longer there: reload the page.', 404);
  if (fact.state === 'written') throw new CampaignError('That fact is already in this campaign: correct its pages instead.', 409);
  if (fact.arrived && answer !== 'accept') throw new CampaignError('Part of that fact is already in this campaign: write the rest, then correct its pages.', 409);
  if (fact.state === 'later') throw new CampaignError('That fact has not happened yet here.', 409);
  // Its page is this campaign's own by now: it can still be accepted, not postponed
  if (fact.state === 'ignored' && answer === 'postpone') throw new CampaignError('An ignored fact can be accepted, not postponed.', 409);
  const waiting = waitingIn(l.campaign, view);
  if (waiting && fact.state === 'writing' && answer !== 'accept') rewrite(l, waiting, factsOfFile(l.campaign, waiting.id).filter(f => f.id !== id));
  saveAnswers(l.campaign, { ...readAnswers(l.campaign), [id]: { answer, ...(answer === 'postpone' ? { after: latestIngestedSession() } : {}) } });
}

// Writes the accepted facts for an ingest of this campaign. Returns the source's id.
export function writeNews(l: { world: string; campaign: string; title: string }, view: WorldNewsView): string {
  notWhileIngesting();
  const accepted = view.facts.filter(f => f.state === 'accepted' || f.state === 'writing').map(f => f.id);
  if (!accepted.length) throw new CampaignError('There are no accepted facts to write.', 400);
  const waiting = waitingIn(l.campaign, view);
  // What the DM corrected in it stays
  const corrected = waiting ? factsOfFile(l.campaign, waiting.id) : [];
  if (waiting && accepted.length === corrected.length && accepted.every(id => waiting.facts.includes(id))) return waiting.id;
  // The map comes by itself, as any map of the world
  const facts = liveBatches(l.world).flatMap(b => factsIn(l.world, b)).filter(f => accepted.includes(f.id)).map(f => corrected.find(c => c.id === f.id) ?? { ...f, map: null });
  if (waiting) {
    rewrite(l, waiting, facts);
    return waiting.id;
  }
  let n = 1;
  const idOf = () => `facts-${FROM_WORLD}-${String(n).padStart(2, '0')}`;
  while (isFactsIdTaken(l.campaign, idOf())) n++;
  rewrite(l, { id: idOf(), n }, facts);
  return idOf();
}
