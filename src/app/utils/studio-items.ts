import fs from 'fs';
import path from 'path';
import { CampaignError } from './campaign-error';
import { campaignIdFromName } from './campaigns';
import { nextSessionNumber, planFile, readRecap } from './session-plan';
import { campaignHasSessions, isIngested, ITEMS_FILE, readItems, resolveInCampaign, StudioItem, writeFileAtomic } from './studio-steps';
import { isSourceIngested } from './ingest-sources';
import { getCampaignRoot, isWorldOpen } from './vault';

export type ItemStatus = 'draft' | 'written' | 'ingested' | 'played';

const SESSION = /^session-(\d+)\.md$/;

// "session-14" for the highest-numbered recap in raw/sessions/, null before play
export function latestSession(): string | null {
  const dir = path.join(getCampaignRoot(), 'raw', 'sessions');
  if (!fs.existsSync(dir)) return null;
  const numbers = fs.readdirSync(dir).map(f => f.match(SESSION)).filter(m => m).map(m => m![1]);
  if (!numbers.length) return null;
  return `session-${numbers.sort((a, b) => Number(b) - Number(a))[0]}`;
}

export const listItems = (): StudioItem[] => readItems();

export function itemStatus(item: StudioItem): ItemStatus {
  if (item.kind === 'session') {
    if (readRecap(item.session!) !== null) return 'played';
  } else if (isIngested(item.file)) return 'ingested';
  return fs.existsSync(path.join(getCampaignRoot(), item.file)) ? 'written' : 'draft';
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const nextNumber = (items: StudioItem[]) => Math.max(100, ...items.map(i => i.n)) + 1;

const saveItems = (items: StudioItem[]) => writeFileAtomic(resolveInCampaign(ITEMS_FILE), JSON.stringify(items, null, 2) + '\n');

// "+ Session": the next session's plan, one per session, before the first one too
export function openSessionPlan(): StudioItem {
  if (isWorldOpen()) throw new CampaignError('A world has no sessions: open one of its campaigns.', 409);
  const session = nextSessionNumber();
  const items = readItems();
  const existing = items.find(i => i.kind === 'session' && i.session === session);
  if (existing) return existing;
  const item: StudioItem = { n: nextNumber(items), kind: 'session', title: `Session ${session}`, file: planFile(session), session };
  saveItems([...items, item]);
  return item;
}

// A campaign prepares more once it is played, a world once its first design is in the wiki
export const canPrepare = () => (isWorldOpen() ? isSourceIngested('design-initial') : campaignHasSessions());

// A new preparation (raw/worldbuilding/<date>-<slug>.md) or interlude
// (raw/interludes/<date>-<slug>.md, never in a world).
export function createItem(
  kind: 'prepare' | 'interlude',
  title: string,
  extras: { dateInWorld?: string; afterSession?: string },
  today = new Date(),
): StudioItem {
  if (kind === 'interlude' && isWorldOpen()) throw new CampaignError('A world has no interludes: open one of its campaigns.', 409);
  if (!canPrepare()) {
    throw new CampaignError(isWorldOpen() ? 'Ingest the design of the world first: until then, its steps hold it.' : 'Preparations and interludes start after your first session.', 409);
  }
  const name = title.replace(/\s+/g, ' ').trim();
  const slug = campaignIdFromName(name);
  if (!slug) throw new CampaignError('Give it a title with some letters or numbers.', 400);
  if (kind === 'interlude') {
    if (!extras.dateInWorld?.trim()) throw new CampaignError('Give the in-world date the interlude happened.', 400);
    if (!/^session-\d+$/.test(extras.afterSession ?? '')) throw new CampaignError('after_session must look like session-14.', 400);
  }

  const items = readItems();
  const folder = kind === 'prepare' ? 'raw/worldbuilding' : 'raw/interludes';
  const taken = (file: string) => items.some(i => i.file === file) || fs.existsSync(path.join(getCampaignRoot(), file));
  let file = `${folder}/${ymd(today)}-${slug}.md`;
  for (let k = 2; taken(file); k++) file = `${folder}/${ymd(today)}-${slug}-${k}.md`;

  const item: StudioItem = {
    n: nextNumber(items),
    kind,
    title: name,
    file,
    ...(kind === 'interlude' ? { dateInWorld: extras.dateInWorld!.trim().replace(/"/g, ''), afterSession: extras.afterSession } : {}),
  };
  saveItems([...items, item]);
  return item;
}
