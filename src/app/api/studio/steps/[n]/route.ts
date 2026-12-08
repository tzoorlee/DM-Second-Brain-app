import { NextResponse } from 'next/server';
import { carryFrontMarks } from '../../../../utils/fronts-format';
import { applyProposal } from '../../../../utils/studio-ai';
import { loadStep, saveStep, StepState } from '../../../../utils/studio-state';
import { normalizeHeadings } from '../../../../utils/plan-format';
import { getStep, isPlanUnsaved, keepsMarks, readStepContent } from '../../../../utils/studio-steps';
import { getCampaignRoot } from '../../../../utils/vault';
import { BadRequest, parseStep, readJson, studioError } from '../../common';

type Context = { params: Promise<{ n: string }> };

// The step with its text: the draft, or the file. Session plans and fronts also say what
// the text started from, and a plan whether the file is behind the draft.
function withDraft(state: StepState) {
  const draft = state.draft ?? readStepContent(state.n);
  if (!keepsMarks(getStep(state.n).kind)) return { ...state, draft };
  return { ...state, draft, draftBase: state.draft === null ? draft : state.draftBase };
}

const answer = (state: StepState) =>
  NextResponse.json({ ...withDraft(state), unsaved: isPlanUnsaved(state.n, state.draft, state.draftBase) });

export async function GET(_request: Request, { params }: Context) {
  try {
    getCampaignRoot();
    return answer(loadStep(parseStep((await params).n)));
  } catch (error) {
    return studioError(error);
  }
}

// Saves the draft and the DM's decisions on proposals and inconsistencies
export async function PUT(request: Request, { params }: Context) {
  try {
    getCampaignRoot();
    const n = parseStep((await params).n);
    const body = await readJson(request);
    const saved = loadStep(n);
    const state = withDraft(saved);
    const { kind } = getStep(n);
    if (typeof body.draft === 'string') {
      state.draft = kind === 'session' ? normalizeHeadings(body.draft) : body.draft;
      // The page may have been opened before the latest ticks: it says what it started from
      if (keepsMarks(kind) && saved.draft === null && typeof body.base === 'string') state.draftBase = body.base;
    }
    // "Clear conversation": the chat history goes, proposals, issues and usage stay
    if (body.clearMessages === true) state.messages = [];
    if (typeof body.proposalId === 'string') {
      const proposal = state.proposals.find(p => p.id === body.proposalId);
      if (!proposal || !['accepted', 'rejected'].includes(body.proposalStatus as string)) throw new BadRequest('Unknown proposal or status.');
      proposal.status = body.proposalStatus as 'accepted' | 'rejected';
      if (proposal.status === 'accepted') {
        const next = applyProposal(state.draft, proposal.section, proposal.newText);
        state.draft = kind === 'fronts' ? carryFrontMarks(next, state.draft) : next;
      }
    }
    if (typeof body.inconsistencyId === 'string') {
      const issue = state.inconsistencies.find(i => i.id === body.inconsistencyId);
      if (!issue || !['fixed', 'kept'].includes(body.inconsistencyStatus as string)) throw new BadRequest('Unknown inconsistency or status.');
      issue.status = body.inconsistencyStatus as 'fixed' | 'kept';
    }
    if (state.status === 'todo') state.status = 'in-progress';
    saveStep(state);
    return answer(state);
  } catch (error) {
    return studioError(error);
  }
}
