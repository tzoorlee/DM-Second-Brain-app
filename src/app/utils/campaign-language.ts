import fs from 'fs';
import path from 'path';
import { getCampaignRoot } from './vault';
import { getField } from './worldbible';

// The language the open campaign is written in, for the few words the app itself saves in it
// (a room's first name, a session's first title). Never the language of the app.
export type CampaignLanguage = 'en' | 'it';

export function campaignLanguage(): CampaignLanguage {
  const bible = path.join(getCampaignRoot(), 'raw/world-bible.md');
  const said = fs.existsSync(bible) ? getField(fs.readFileSync(bible, 'utf-8'), 'Campaign', 'Output language') : null;
  return /^\W*(ital|it\b)/i.test(said ?? '') ? 'it' : 'en';
}
