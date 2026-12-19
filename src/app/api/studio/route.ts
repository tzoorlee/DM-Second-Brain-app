import { NextResponse } from 'next/server';
import { dateNames, parseCalendar } from '../../utils/calendar-format';
import { canPrepare, itemStatus, latestSession, listItems } from '../../utils/studio-items';
import { getStudioModel } from '../../utils/studio-model';
import { loadStep } from '../../utils/studio-state';
import fs from 'fs';
import path from 'path';
import { inheritedFrom } from '../../utils/studio-inherited';
import { calendarText, campaignHasSessions, hasWhenStep, isWorldbuildingClosed, stepNumber, studioSteps, WORLD_BIBLE } from '../../utils/studio-steps';
import { getField } from '../../utils/worldbible';
import { getCampaignRoot, isWorldOpen, worldOf } from '../../utils/vault';
import { studioError } from './common';

// The Studio's overview: which steps are done and whether the AI can be used
export async function GET() {
  try {
    const root = getCampaignRoot();
    const model = getStudioModel();
    const biblePath = path.join(root, WORLD_BIBLE);
    const bible = fs.existsSync(biblePath) ? fs.readFileSync(biblePath, 'utf-8') : '';
    return NextResponse.json({
      aiAvailable: await model.available(),
      model: model.name,
      world: isWorldOpen(),
      inWorld: worldOf() !== null,
      // The step is there only when the DM asks for it
      canAddWhen: worldOf() !== null && !hasWhenStep(),
      hasSessions: campaignHasSessions(),
      canPrepare: canPrepare(),
      worldbuildingClosed: isWorldbuildingClosed(),
      // The names a date can hold, from the approved calendar
      dateNames: dateNames(parseCalendar(calendarText())),
      published: /^(Published|Mixed)/i.test(getField(bible, 'Setting', 'World') ?? ''),
      rulesEdition: getField(bible, 'Campaign', 'Rules edition'),
      // Single quotes so $, ` and " in the path stay literal when pasted in a shell
      ingestCommand: `cd '${root.replace(/'/g, `'\\''`)}' && claude "design ingest of raw/worldbuilding"`,
      latestSession: latestSession(),
      prepModel: getStudioModel('prep').name,
      items: listItems().map(item => ({
        ...item,
        status: itemStatus(item),
        usage: loadStep(item.n).usage,
        // A session plan is never ingested
        ingestCommand: item.kind === 'session'
          ? null
          : `cd '${root.replace(/'/g, `'\\''`)}' && claude "${item.kind === 'prepare' ? 'design' : 'interlude'} ingest of ${item.file}"`,
      })),
      inheritedFrom: inheritedFrom(),
      inheritedIngestCommand: inheritedFrom()
        ? `cd '${root.replace(/'/g, `'\\''`)}' && claude "ingest the inherited history in raw/setting/from-${inheritedFrom()!.id}/"`
        : null,
      steps: studioSteps().map(step => {
        const state = loadStep(step.n);
        return { n: step.n, position: stepNumber(step.n), id: step.id, title: step.title, kind: step.kind, status: state.status, usage: state.usage };
      }),
    });
  } catch (error) {
    return studioError(error);
  }
}
