import { NextResponse } from 'next/server';
import { loadStep, saveStep } from '../../../../../utils/studio-state';
import { CALENDAR_FILE } from '../../../../../utils/calendar-format';
import { FRONTS_FILE, isIngested, isWorldbuildingClosed, readItems, readStepContent, studioSteps, WHEN_STEP } from '../../../../../utils/studio-steps';
import { getCampaignRoot, worldOf } from '../../../../../utils/vault';
import { BadRequest, parseStep, readJson, studioError } from '../../../common';

// The step that owns a campaign file
function ownerOf(file: string, quote: string, current: number): number | null {
  if (file === 'draft') return current;
  if (file === 'raw/house-rules.md') return 5;
  if (file === FRONTS_FILE) return 11;
  if (file === 'raw/worldbuilding/starting-point.md') return 8;
  if (file === CALENDAR_FILE) return 12;
  if (file === WHEN_STEP.file) return WHEN_STEP.n;
  const item = readItems().find(i => i.file === file);
  if (item) return isIngested(file) ? null : item.n;
  if (file.startsWith('raw/worldbuilding/')) return isWorldbuildingClosed() ? null : 7;
  if (file === 'raw/world-bible.md') return [1, 2, 3, 4, 10].find(n => isHere(n) && quote && readStepContent(n).includes(quote)) ?? (worldOf() ? null : 1);
  return null;
}

const isHere = (n: number) => n > 100 || studioSteps().some(s => s.n === n);

// The same, or null when the Studio can't edit it: the wiki, what is already in it, a step
// a world doesn't have
function stepFor(file: string, quote: string, current: number): number | null {
  const n = ownerOf(file, quote, current);
  return n !== null && isHere(n) ? n : null;
}

// "Fix the other file": the inconsistency moves to the step that owns that file
export async function POST(request: Request, { params }: { params: Promise<{ n: string }> }) {
  try {
    getCampaignRoot();
    const n = parseStep((await params).n);
    const body = await readJson(request);
    const state = loadStep(n);
    const issue = state.inconsistencies.find(i => i.id === body.inconsistencyId);
    if (!issue) throw new BadRequest('Unknown inconsistency.');
    const targetStep = stepFor(issue.file, issue.quote, n);
    if (targetStep !== null && targetStep !== n) {
      const target = loadStep(targetStep);
      target.inconsistencies.push({ ...issue, status: 'open' });
      if (target.status === 'approved') target.status = 'in-progress';
      saveStep(target);
      issue.status = 'fixed';
      saveStep(state);
    }
    return NextResponse.json({ targetStep });
  } catch (error) {
    return studioError(error);
  }
}
