import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CampaignError } from './campaign-error';
import { campaignIdFromName } from './campaigns';
import { Front, markSign, parseFronts, setStopped } from './fronts-format';
import { readRecap, recapNumbers } from './recaps';
import type { FrontMove, StudioModel } from './studio-ai';
import { createItem, itemStatus, latestSession, listItems } from './studio-items';
import { FRONTS_CHECK, FRONTS_RULE } from './studio-prompts';
import { loadStep, saveStep } from './studio-state';
import { FRONTS_FILE, readStepContent, resolveInCampaign, WORLD_BIBLE, writeFileAtomic } from './studio-steps';
import { getCampaignRoot } from './vault';

// The fronts between sessions: after each new recap the AI suggests how they moved, and
// only the DM's answers change output/fronts.md.

export interface Suggestion extends FrontMove {
  id: string;
  // The sign that came true; null when the party stopped the front
  sign: string | null;
}

interface Reminder {
  front: string;
  sign: string;
  item: number;
}

export interface FrontsView {
  fronts: Front[];
  suggestions: Suggestion[];
  // Signs that came true off-screen and whose interlude is still a draft
  reminders: Reminder[];
  // There are recaps the AI has not compared with the fronts yet
  due: boolean;
  // Recaps the last check left out, because there were too many
  skipped: number;
}

interface FrontsState {
  // The last session compared with the fronts
  checked: number;
  suggestions: Suggestion[];
  reminders: Reminder[];
  skipped: number;
}

const STATE_FILE = '.dm-second-brain/studio/fronts.json';
const MAX_RECAPS = 5;

const readRel = (rel: string) => {
  const abs = path.join(getCampaignRoot(), rel);
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : '';
};

const latest = () => recapNumbers().at(-1) ?? 0;

const saveState = (state: FrontsState) => writeFileAtomic(resolveInCampaign(STATE_FILE), JSON.stringify(state, null, 2) + '\n');

function readState(): FrontsState | null {
  try {
    const saved = JSON.parse(readRel(STATE_FILE));
    return typeof saved.checked === 'number' ? { suggestions: [], reminders: [], skipped: 0, ...saved } : null;
  } catch {
    return null;
  }
}

// New fronts start from now: what was played before them is not compared
export function startFronts(): FrontsState {
  const state = readState();
  if (state) return state;
  const fresh: FrontsState = { checked: latest(), suggestions: [], reminders: [], skipped: 0 };
  saveState(fresh);
  return fresh;
}

const hasActive = (fronts: Front[]) => fronts.some(f => f.state === 'active');

// Sessions played while no front was active have nothing to say about later ones
function catchUp(): FrontsState {
  const state = startFronts();
  if (state.checked >= latest()) return state;
  const next = { ...state, checked: latest() };
  saveState(next);
  return next;
}

// Before the Fronts step writes its file
export function beforeFrontsSaved(): void {
  if (!hasActive(parseFronts(readRel(FRONTS_FILE)))) catchUp();
}

const nextSign = (front: Front) => front.signs.find(s => !s.done)?.text ?? null;

// Still about the fronts as they are now: the DM may have edited the file since
const stillValid = (s: Suggestion, fronts: Front[]) => {
  const front = fronts.find(f => f.name === s.front);
  return front?.state === 'active' && (s.kind === 'stopped' || (s.sign !== null && nextSign(front) === s.sign));
};

export function frontsView(): FrontsView {
  const fronts = parseFronts(readRel(FRONTS_FILE));
  if (!fronts.length) return { fronts, suggestions: [], reminders: [], due: false, skipped: 0 };
  const state = hasActive(fronts) ? startFronts() : catchUp();
  const items = listItems();
  return {
    fronts,
    suggestions: state.suggestions.filter(s => stillValid(s, fronts)),
    reminders: state.reminders.filter(r => {
      const item = items.find(i => i.n === r.item);
      const sign = fronts.find(f => f.name === r.front)?.signs.find(s => s.text === r.sign);
      return item && itemStatus(item) === 'draft' && sign?.done;
    }),
    due: hasActive(fronts) && latest() > state.checked,
    skipped: state.skipped,
  };
}

function checkPrompt(fronts: Front[], sessions: number[]): string {
  const interludes = path.join(getCampaignRoot(), 'raw', 'interludes');
  const files = fs.existsSync(interludes) ? fs.readdirSync(interludes).filter(f => f.endsWith('.md') && f !== 'README.md').sort() : [];
  return [
    `### ${FRONTS_FILE}\n${FRONTS_RULE}\n\n${readRel(FRONTS_FILE).trim()}`,
    `### Active fronts and their next sign\n${fronts.map(f => `- ${f.name}: ${nextSign(f) ?? '(no signs)'}`).join('\n')}`,
    `### ${WORLD_BIBLE}\n${readRel(WORLD_BIBLE).trim()}`,
    ...files.map(f => `### raw/interludes/${f}\n${readRel(`raw/interludes/${f}`).trim()}`),
    ...sessions.map(n => `### NEW: recap of session ${n}\n${(readRecap(n) ?? '').trim()}`),
  ].join('\n\n');
}

async function runCheck(model: StudioModel, root: string): Promise<FrontsView> {
  const before = frontsView();
  if (!before.due) return before;
  const active = before.fronts.filter(f => f.state === 'active');
  const unchecked = recapNumbers().filter(n => n > startFronts().checked);
  const moves = await model.checkFronts(FRONTS_CHECK, checkPrompt(active, unchecked.slice(-MAX_RECAPS)));

  // The DM may have opened another campaign, or edited the fronts, while the model answered
  if (getCampaignRoot() !== root) throw new CampaignError('Another campaign was opened during the check.', 409);
  const found: Suggestion[] = [];
  for (const move of moves) {
    const front = active.find(f => f.name === move.front);
    if (!front || found.some(s => s.front === front.name)) continue;
    const sign = move.kind === 'stopped' ? null : nextSign(front);
    if (move.kind !== 'stopped' && sign === null) continue;
    found.push({ ...move, id: crypto.randomBytes(4).toString('hex'), sign });
  }
  const state = startFronts();
  const kept = state.suggestions.filter(s => !found.some(f => f.front === s.front));
  saveState({ ...state, checked: unchecked.at(-1)!, skipped: Math.max(0, unchecked.length - MAX_RECAPS), suggestions: [...kept, ...found] });
  return frontsView();
}

// One running check per campaign: two open tabs share it instead of paying twice
const running = new Map<string, Promise<FrontsView>>();

export function checkFronts(model: StudioModel): Promise<FrontsView> {
  const root = getCampaignRoot();
  const current = running.get(root);
  if (current) return current;
  const check = runCheck(model, root).finally(() => running.delete(root));
  running.set(root, check);
  return check;
}

function edit(next: string | null) {
  if (next === null) throw new CampaignError('That front or sign is no longer in the file: reload the page.', 404);
  writeFileAtomic(resolveInCampaign(FRONTS_FILE), next);
}

export const setSign = (front: string, sign: string, done: boolean): void => edit(markSign(readRel(FRONTS_FILE), front, sign, done, latest()));

export const setFrontStopped = (front: string, stopped: boolean): void => edit(setStopped(readRel(FRONTS_FILE), front, stopped, latest()));

function pending(id: string): Suggestion {
  const found = frontsView().suggestions.find(s => s.id === id);
  if (!found) throw new CampaignError('That suggestion no longer applies: reload the page.', 404);
  return found;
}

export function dismissSuggestion(id: string): void {
  pending(id);
  const state = startFronts();
  saveState({ ...state, suggestions: state.suggestions.filter(s => s.id !== id) });
}

const MAX_TITLE = 60;

// Signs can be whole sentences: a title keeps the first part, or as many words as fit
function shortTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim().replace(/[.,;:]+$/, '');
  if (clean.length <= MAX_TITLE) return clean;
  const first = clean.split(/[.;:] /)[0];
  // A very short first part is more likely an abbreviation ("St. ")
  if (first.length >= 15 && first.length <= MAX_TITLE) return first;
  const cut = clean.slice(0, MAX_TITLE);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : MAX_TITLE - 1).replace(/[.,;:]+$/, '')}…`;
}

// A sign that came true off-screen becomes an interlude for the DM to finish: only what
// is written in raw/ is history. The others are already told by the recap.
export function acceptSuggestion(id: string, dateInWorld = ''): { item: number | null } {
  const { front, sign, kind, title: given, interlude } = pending(id);
  let item: number | null = null;
  if (kind === 'off-screen') {
    const afterSession = latestSession() ?? undefined;
    // File names need Latin letters or numbers
    const title = [given ?? '', sign!].map(shortTitle).find(campaignIdFromName) ?? `Interlude after ${afterSession}`;
    // First, because it refuses an empty date: then nothing has changed
    item = createItem('interlude', title, { dateInWorld, afterSession }).n;
    saveStep({ ...loadStep(item), status: 'in-progress', draft: `${readStepContent(item)}${interlude.trim() || sign}\n` });
  }
  if (sign === null) setFrontStopped(front, true);
  else setSign(front, sign, true);
  const state = startFronts();
  saveState({
    ...state,
    suggestions: state.suggestions.filter(s => s.id !== id),
    reminders: item === null ? state.reminders : [...state.reminders, { front, sign: sign!, item }],
  });
  return { item };
}
