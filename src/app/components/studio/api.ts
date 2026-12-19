import type { Brief } from '../../utils/brief';
import type { FrontsView } from '../../utils/fronts';
import type { ClueMark } from '../../utils/plan-format';
import type { StudioEvent } from '../../utils/studio-ai';
import type { Inconsistency, StepState } from '../../utils/studio-state';

export type { Inconsistency, StepState, StudioEvent };

export interface StepSummary {
  n: number;
  // The number shown: `n` is the step's id
  position: number;
  id: string;
  title: string;
  kind: 'worldbible' | 'file' | 'worldbuilding' | 'srd' | 'summary' | 'inherited' | 'fronts' | 'calendar';
  status: StepState['status'];
  usage: StepState['usage'];
}

// A preparation, interlude or session plan (numbered from 101)
export interface ItemSummary {
  n: number;
  kind: 'prepare' | 'interlude' | 'session';
  title: string;
  file: string;
  session?: number;
  status: 'draft' | 'written' | 'ingested' | 'played';
  usage: StepState['usage'];
  // null for a session plan, which is never ingested
  ingestCommand: string | null;
}

// Answer of GET /api/studio
export interface StudioOverview {
  aiAvailable: boolean;
  model: string;
  prepModel: string;
  latestSession: string | null;
  inheritedFrom: { id: string; title: string } | null;
  inheritedIngestCommand: string | null;
  items: ItemSummary[];
  // A world is open, and not a campaign
  world: boolean;
  // A campaign set in a world, and whether it can ask for When and what changed
  inWorld: boolean;
  canAddWhen: boolean;
  hasSessions: boolean;
  canPrepare: boolean;
  // The world's design is in its wiki: Worldbuilding can't change any more
  worldbuildingClosed: boolean;
  dateNames: string[];
  published: boolean;
  rulesEdition: string | null;
  ingestCommand: string;
  steps: StepSummary[];
}

// `unsaved`: a session plan's draft has changes its file doesn't have yet
export type StepWithDraft = StepState & { draft: string; unsaved?: boolean };

// What the DM can do to the fronts
export type FrontsAction =
  | { action: 'mark'; front: string; sign: string; done: boolean }
  | { action: 'stop'; front: string; stopped: boolean }
  | { action: 'accept'; id: string; dateInWorld?: string }
  | { action: 'dismiss'; id: string };

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status}).`);
  return body as T;
}

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const studioApi = {
  overview: () => fetch('/api/studio', { cache: 'no-store' }).then(r => json<StudioOverview>(r)),
  step: (n: number) => fetch(`/api/studio/steps/${n}`, { cache: 'no-store' }).then(r => json<StepWithDraft>(r)),
  update: (n: number, body: Record<string, unknown>) => send(`/api/studio/steps/${n}`, 'PUT', body).then(r => json<StepWithDraft>(r)),
  approve: (n: number, skipCheck = false) =>
    send(`/api/studio/steps/${n}/approve`, 'POST', { skipCheck }).then(r => json<{ written?: string[]; issues?: Inconsistency[]; notice?: string }>(r)),
  fix: (n: number, inconsistencyId: string) => send(`/api/studio/steps/${n}/fix`, 'POST', { inconsistencyId }).then(r => json<{ targetStep: number | null }>(r)),
  srd: (edition: string) => send('/api/studio/srd', 'POST', { edition }).then(r => json<{ files: number }>(r)),
  createItem: (body: { kind: 'prepare' | 'interlude'; title: string; dateInWorld?: string; afterSession?: string }) =>
    send('/api/studio/items', 'POST', body).then(r => json<{ n: number }>(r)),
  // "+ Session": the next session's plan, created or reopened
  openSessionPlan: () => send('/api/studio/items', 'POST', { kind: 'session' }).then(r => json<{ n: number }>(r)),
  brief: () => fetch('/api/studio/brief', { cache: 'no-store' }).then(r => json<Brief>(r)),
  markClue: (session: number, text: string, mark: ClueMark) =>
    send('/api/plan/clue', 'POST', { session, text, mark }).then(r => json<{ ok: true }>(r)),
  fronts: (body: FrontsAction) => send('/api/studio/fronts', 'POST', body).then(r => json<FrontsView & { item: number | null }>(r)),
  // Runs only when there are new recaps
  checkFronts: () => send('/api/studio/fronts/check', 'POST', {}).then(r => json<FrontsView>(r)),
  deviation: (text: string) => send('/api/studio/deviations', 'POST', { text }).then(r => json<{ ok: true }>(r)),

  // Streams one chat exchange; calls onEvent for every NDJSON line
  async chat(n: number, message: string, onEvent: (e: StudioEvent) => void) {
    try {
      await this.streamChat(n, message, onEvent);
    } catch {
      onEvent({ type: 'error', message: 'The connection dropped before the answer was complete. Reload the page to see whether it was saved.' });
    }
  },

  async streamChat(n: number, message: string, onEvent: (e: StudioEvent) => void) {
    const res = await send('/api/studio/chat', 'POST', { n, message });
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => ({}));
      onEvent({ type: 'error', message: body.error || `Request failed (${res.status}).` });
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      buffer += decoder.decode(read.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) onEvent(JSON.parse(line));
    }
    if (buffer.trim()) onEvent(JSON.parse(buffer));
  },
};

// `- **Label**: value` lines of the step 1 draft
export function draftField(draft: string, label: string): string {
  const m = draft.match(new RegExp(`^- \\*\\*${label}\\*\\*:[ \\t]?(.*)$`, 'm'));
  return m ? m[1].trim() : '';
}

export function withDraftField(draft: string, heading: string, label: string, value: string): string {
  const line = `- **${label}**: ${value}`;
  const re = new RegExp(`^- \\*\\*${label}\\*\\*:.*$`, 'm');
  if (re.test(draft)) return draft.replace(re, () => line);
  const lines = draft.split('\n');
  const at = lines.findIndex(l => l.trim() === `## ${heading}`);
  if (at === -1) return `${draft.replace(/\n*$/, '\n\n')}## ${heading}\n${line}\n`;
  let end = at + 1;
  while (end < lines.length && lines[end].startsWith('- ')) end++;
  lines.splice(end, 0, line);
  return lines.join('\n');
}
