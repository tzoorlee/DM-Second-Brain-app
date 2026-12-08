import { NextResponse } from 'next/server';
import { checkFronts } from '../../../../utils/fronts';
import { getStudioModel } from '../../../../utils/studio-model';
import { getCampaignRoot } from '../../../../utils/vault';
import { studioError } from '../../common';

// Compares the fronts with the recaps not checked yet. Does nothing when there are none.
export async function POST() {
  try {
    getCampaignRoot();
    const model = getStudioModel('prep');
    if (!(await model.available())) {
      return NextResponse.json({ error: 'The AI is not available: set ANTHROPIC_API_KEY or run `ant auth login`.' }, { status: 503 });
    }
    return NextResponse.json(await checkFronts(model));
  } catch (error) {
    return studioError(error);
  }
}
