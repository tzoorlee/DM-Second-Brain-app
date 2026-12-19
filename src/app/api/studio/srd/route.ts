import { NextResponse } from 'next/server';
import { chooseRules, isRules } from '../../../utils/srd';
import { getCampaignRoot } from '../../../utils/vault';
import { BadRequest, readJson, studioError } from '../common';

// Step 6: download an SRD edition, or record that the table uses none
export async function POST(request: Request) {
  try {
    getCampaignRoot();
    const { edition } = await readJson(request);
    if (!isRules(edition)) throw new BadRequest('Choose 5.1, 5.2.1 or none.');
    return NextResponse.json(await chooseRules(edition));
  } catch (error) {
    return studioError(error);
  }
}
