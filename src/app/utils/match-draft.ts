import { z } from 'zod';
import { CampaignError } from './campaign-error';
import type { DraftSource } from './match-wiki';
import { loadStep } from './studio-state';
import { readStepContent, stepHasMaps } from './studio-steps';

// The draft of a Studio step with maps, as the DM last saved it, for Make it match the draft
export function draftFor(step: number, name: string): DraftSource {
  if (!stepHasMaps(step)) throw new CampaignError('This step has no maps.', 400);
  return { text: loadStep(step).draft ?? readStepContent(step), name: name.trim() };
}

export const DraftBody = z.object({ step: z.int().min(0), name: z.string().trim().min(1).max(100) });

// The propose routes read a place's page, or a Studio step's draft: never both. A draft is
// only for Make it match the draft, on a map there is.
export function draftSource(place: string | null, draft: z.infer<typeof DraftBody> | undefined, current: unknown, needsPlace: boolean): DraftSource | undefined {
  if (draft && place !== null) throw new CampaignError('Send a place or a draft, not both.', 400);
  if (!draft) {
    if (needsPlace && place === null) throw new CampaignError('Send the place.', 400);
    return undefined;
  }
  if (!current) throw new CampaignError('Send the map to fit.', 400);
  return draftFor(draft.step, draft.name);
}
