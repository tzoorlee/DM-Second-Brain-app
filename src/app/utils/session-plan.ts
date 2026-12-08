import fs from 'fs';
import path from 'path';
import { CampaignError } from './campaign-error';
import { ClueMark, setClueMark } from './plan-format';
import { resolveInCampaign, writeFileAtomic } from './studio-steps';
import { getCampaignRoot } from './vault';

export { nextSessionNumber, readRecap, recapNumbers } from './recaps';

// The DM's session plans: output/session-NN-plan.md. Not canon, never ingested as a source.

const PLAN = /^session-(\d+)-plan\.md$/;

export const planFile = (session: number): string => `output/session-${String(session).padStart(2, '0')}-plan.md`;

export function readPlan(session: number): string | null {
  const abs = path.join(getCampaignRoot(), planFile(session));
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : null;
}

export function earlierPlans(before: number): { session: number; markdown: string }[] {
  const dir = path.join(getCampaignRoot(), 'output');
  if (!fs.existsSync(dir)) return [];
  const sessions = fs.readdirSync(dir).map(f => Number(PLAN.exec(f)?.[1] ?? NaN)).filter(n => n < before);
  return [...new Set(sessions)].sort((a, b) => a - b).flatMap(session => {
    const markdown = readPlan(session);
    return markdown === null ? [] : [{ session, markdown }];
  });
}

// Marks can change on a played plan too: that is how a leftover clue is discarded
export function markClue(session: number, text: string, mark: ClueMark): void {
  const plan = readPlan(session);
  if (plan === null) throw new CampaignError(`Session ${session} has no plan.`, 404);
  const next = setClueMark(plan, text, mark);
  if (next === null) throw new CampaignError('That clue is no longer in the plan: reload the page.', 404);
  writeFileAtomic(resolveInCampaign(planFile(session)), next);
}
