import fs from 'fs';
import path from 'path';
import {
  ACTIVE_CAMPAIGN_FILE,
  ActiveVault,
  getCampaignsDir,
  getVaultMode,
  getVaultStatus,
  isValidCampaignId,
  readActive,
  readVaultFormat,
  readWorldFormat,
  SUPPORTED_WORLD_FORMATS,
  TEMPLATE_RELEASE,
  VaultFormatCheck,
  VaultMode,
  WORLD_CAMPAIGNS,
  WORLD_MARKER_FILE,
  WORLD_VAULT,
} from './vault';
import { setField } from './worldbible';
import { isSourceIngested } from './ingest-sources';
import { followWorld, openWorld, standAlone } from './world-link';
import { downloadTemplateArchive, extractTemplate } from './template';

import { CampaignError } from './campaign-error';

export { CampaignError };

export interface CampaignSummary {
  id: string;
  title: string;
  vaultFormat: number | null;
  supported: boolean;
  // Why an unsupported campaign can't be opened
  problem?: 'unsupported-format' | 'bad-marker';
}

export interface WorldSummary {
  id: string;
  title: string;
  supported: boolean;
  problem?: 'unsupported-format' | 'bad-marker';
  campaigns: CampaignSummary[];
  // Its design is in its wiki, so campaigns can be made in it
  ready: boolean;
}

// Answer of GET /api/campaigns
export interface CampaignsInfo {
  mode: VaultMode;
  // What is open, and its title; `worldTitle` is of the world it is or belongs to
  active: ActiveVault | null;
  activeTitle: string | null;
  worldTitle: string | null;
  // What happens in the campaign that is open can go to its world
  joinsWorld: boolean;
  worlds: WorldSummary[];
  // The campaigns with no world
  campaigns: CampaignSummary[];
}

// "La Valle di Silverbrook" → "la-valle-di-silverbrook"; '' when nothing usable is left
export function campaignIdFromName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
}

const TEMPLATE_INDEX_TITLE = 'Campaign Index';

// The first heading of wiki/index.md, without " — Index"; the folder name when the
// index is missing or still has the template's heading
export function getCampaignTitle(root: string, fallback = path.basename(root)): string {
  let heading: string | undefined;
  try {
    heading = fs.readFileSync(path.join(root, 'wiki', 'index.md'), 'utf-8').match(/^# (.+)$/m)?.[1];
  } catch {
    heading = undefined;
  }
  const title = heading?.replace(/\s+—\s+Index\s*$/, '').trim();
  return title && title !== TEMPLATE_INDEX_TITLE ? title : fallback;
}

// The folders in `dir` whose names can be ids. Dot folders (like .creating-*) are not.
// statSync follows symlinks, so a campaign linked in from elsewhere is listed too.
function idFolders(dir: string): string[] {
  try {
    return fs.readdirSync(dir).filter(name => isValidCampaignId(name) && isDirectoryPath(path.join(dir, name)));
  } catch {
    // An unreadable CAMPAIGNS_DIR is reported by getVaultStatus()
    return [];
  }
}

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
const support = (format: VaultFormatCheck) => (format.ok ? { supported: true } : { supported: false, problem: format.problem });

function campaignsIn(dir: string): CampaignSummary[] {
  const campaigns: CampaignSummary[] = [];
  for (const id of idFolders(dir)) {
    const root = path.join(dir, id);
    if (!fs.existsSync(path.join(root, 'wiki'))) continue;

    const format = readVaultFormat(root);
    let vaultFormat: number | null = null;
    if (format.ok) {
      vaultFormat = format.vaultFormat;
    } else if (format.problem === 'unsupported-format') {
      const declared: unknown = JSON.parse(fs.readFileSync(path.join(root, 'dm-second-brain.json'), 'utf-8')).vaultFormat;
      vaultFormat = typeof declared === 'number' ? declared : null;
    }
    campaigns.push({ id, title: getCampaignTitle(root), vaultFormat, ...support(format) });
  }
  return campaigns.sort(byTitle);
}

const managedDir = () => (getVaultMode() === 'campaigns-dir' ? getCampaignsDir() : null);

// The campaigns with no world
export function listCampaigns(): CampaignSummary[] {
  const dir = managedDir();
  return dir ? campaignsIn(dir) : [];
}

export function listWorlds(): WorldSummary[] {
  const dir = managedDir();
  if (!dir) return [];
  return idFolders(dir)
    .filter(id => fs.existsSync(path.join(dir, id, WORLD_MARKER_FILE)))
    .map(id => {
      const root = path.join(dir, id, WORLD_VAULT);
      const format = readWorldFormat(path.join(dir, id));
      const vault: VaultFormatCheck = fs.existsSync(path.join(root, 'wiki')) ? readVaultFormat(root) : { ok: false, problem: 'bad-marker', message: '' };
      return {
        id,
        title: getCampaignTitle(root, id),
        ...support(format.ok ? vault : format),
        campaigns: campaignsIn(path.join(dir, id, WORLD_CAMPAIGNS)),
        ready: format.ok && vault.ok && isSourceIngested('design-initial', root),
      };
    })
    .sort(byTitle);
}

function isDirectoryPath(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// Written to a temporary file and renamed, so a reader never sees it half-written
function writeActive(dir: string, active: ActiveVault) {
  const tmp = path.join(dir, `${ACTIVE_CAMPAIGN_FILE}.${process.pid}-${Date.now()}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(active.world === null ? { id: active.campaign } : active) + '\n');
  fs.renameSync(tmp, path.join(dir, ACTIVE_CAMPAIGN_FILE));
}

export function requireCampaignsDir(): string {
  const dir = getCampaignsDir();
  if (getVaultMode() !== 'campaigns-dir' || !dir) {
    throw new CampaignError('Campaigns can only be managed when CAMPAIGNS_DIR is set and VAULT_PATH is not.', 409);
  }
  return dir;
}

// Opens a campaign or a world, for the whole app
export function openVault(active: ActiveVault): void {
  const dir = requireCampaignsDir();
  for (const id of [active.world, active.campaign]) {
    if (id !== null && !isValidCampaignId(id)) throw new CampaignError(`"${id}" is not a campaign id.`, 400);
  }
  const openable = (found: CampaignSummary | WorldSummary | undefined, missing: string, marker: string) => {
    if (!found) throw new CampaignError(missing, 404);
    if (found.problem === 'bad-marker') throw new CampaignError(`"${found.title}" can't be opened: its ${marker} is broken.`, 400);
    if (!found.supported) throw new CampaignError(`"${found.title}" needs a newer version of the app.`, 400);
  };
  const world = active.world === null ? null : listWorlds().find(w => w.id === active.world);
  if (world !== null) openable(world, `There is no world "${active.world}".`, WORLD_MARKER_FILE);
  if (active.campaign !== null) {
    openable((world?.campaigns ?? listCampaigns()).find(c => c.id === active.campaign), `There is no campaign "${active.campaign}".`, 'dm-second-brain.json');
  }
  writeActive(dir, active);
}

export const setActiveCampaign = (id: string): void => openVault({ world: null, campaign: id });

function joinsWorld(): boolean {
  try {
    return getVaultStatus().ok && openWorld()?.alone === false;
  } catch {
    // Its link to the world can't be read: the world's page says so
    return false;
  }
}

export function getCampaignsInfo(): CampaignsInfo {
  const mode = getVaultMode();
  const status = getVaultStatus();
  const active = mode === 'campaigns-dir' && status.ok ? readActive() : null;
  const worlds = listWorlds();
  const world = worlds.find(w => w.id === active?.world);
  return {
    mode,
    active,
    activeTitle: !status.ok ? null : active?.campaign === null ? world!.title : getCampaignTitle(status.root),
    worldTitle: world?.title ?? null,
    joinsWorld: joinsWorld(),
    worlds,
    campaigns: listCampaigns(),
  };
}

// For names in scripts the id can't spell ("Дракон"): campaign, campaign-2, ...
// '' when the name has no letters or numbers at all.
function genericId(dir: string, name: string, word: 'campaign' | 'world'): string {
  if (!/[\p{L}\p{N}]/u.test(name)) return '';
  for (let n = 1; ; n++) {
    const id = n === 1 ? word : `${word}-${n}`;
    if (!fs.existsSync(path.join(dir, id))) return id;
  }
}

export interface CreateOptions {
  // Id of the world the campaign is set in. Without one it stands alone, as all did before
  // worlds: the app no longer offers it.
  world?: string;
  // Nothing that happens in it will ever go to the world: a one-shot, a trial
  alone?: boolean;
}

// The name as typed, tidied, and the id of its folder in `dir`
function nameAndId(dir: string, name: string, word: 'campaign' | 'world'): { name: string; id: string } {
  // Line breaks would split the index heading
  const trimmed = name.replace(/\s+/g, ' ').trim();
  if (!trimmed) throw new CampaignError(`Give the ${word} a name.`, 400);
  if (trimmed.length > 80) throw new CampaignError('Keep the name under 80 characters.', 400);
  const id = campaignIdFromName(trimmed) || genericId(dir, trimmed, word);
  if (!id) throw new CampaignError('Use some letters or numbers in the name.', 400);
  return { name: trimmed, id };
}

// Fills a .creating-* folder and renames it into place at the end, so a failure never
// leaves half a campaign or world behind
async function createFolder(dir: string, id: string, fill: (tmp: string) => Promise<void>): Promise<void> {
  const target = path.join(dir, id);
  const taken = () => new CampaignError(`There is already a folder named "${id}" in your campaigns.`, 409);
  if (fs.existsSync(target)) throw taken();
  const tmp = fs.mkdtempSync(path.join(dir, `.creating-${id}-`));
  try {
    await fill(tmp);
    // Checked again: another request may have created it during the download.
    // On Linux a rename onto an empty folder would silently replace it.
    if (fs.existsSync(target)) throw taken();
    try {
      fs.renameSync(tmp, target);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      throw code === 'EEXIST' || code === 'ENOTEMPTY' ? taken() : error;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function unpackTemplate(archive: Buffer, root: string): Promise<void> {
  try {
    await extractTemplate(archive, root);
  } catch {
    throw new CampaignError('The downloaded template is not a valid archive.', 502);
  }
  if (!readVaultFormat(root).ok || !fs.existsSync(path.join(root, 'dm-second-brain.json'))) {
    throw new CampaignError(`The template release ${TEMPLATE_RELEASE} uses an unsupported vault format.`, 500);
  }
}

function nameVault(root: string, name: string, bibleToo: boolean): void {
  const biblePath = path.join(root, 'raw', 'world-bible.md');
  if (bibleToo && fs.existsSync(biblePath)) fs.writeFileSync(biblePath, setField(fs.readFileSync(biblePath, 'utf-8'), 'Campaign', 'Name', name));
  const indexPath = path.join(root, 'wiki', 'index.md');
  if (fs.existsSync(indexPath)) {
    fs.writeFileSync(indexPath, fs.readFileSync(indexPath, 'utf-8').replace(/^# .*$/m, () => `# ${name} — Index`));
  }
}

// Downloads the pinned template release into a new campaign folder and opens it
export async function createCampaign(
  name: string,
  download: () => Promise<Buffer> = downloadTemplateArchive,
  options: CreateOptions = {},
): Promise<{ id: string }> {
  const dir = requireCampaignsDir();
  const world = options.world === undefined ? null : listWorlds().find(w => w.id === options.world);
  if (options.world !== undefined) {
    if (!world) throw new CampaignError(`There is no world "${options.world}".`, 404);
    if (!world.supported) throw new CampaignError(`"${world.title}" can't be opened.`, 400);
    if (!world.ready) throw new CampaignError(`Ingest the design of "${world.title}" first: a campaign starts from its wiki.`, 409);
  }
  const parent = world ? path.join(dir, world.id, WORLD_CAMPAIGNS) : dir;
  fs.mkdirSync(parent, { recursive: true });
  const { name: title, id } = nameAndId(parent, name, 'campaign');

  await createFolder(parent, id, async tmp => {
    await unpackTemplate(await download(), tmp);
    nameVault(tmp, title, true);
    if (!world) return;
    const root = path.join(dir, world.id, WORLD_VAULT);
    const rules = path.join(root, 'raw', 'house-rules.md');
    if (fs.existsSync(rules)) fs.copyFileSync(rules, path.join(tmp, 'raw', 'house-rules.md'));
    followWorld({ world: root, campaign: tmp, title: world.title }, true);
    if (options.alone) standAlone(tmp);
  });
  writeActive(dir, world ? { world: world.id, campaign: id } : { world: null, campaign: id });
  return { id };
}

// A new world: the template in world/, an empty campaigns/ beside it. Opens it.
export async function createWorld(name: string, download: () => Promise<Buffer> = downloadTemplateArchive): Promise<{ id: string }> {
  const dir = requireCampaignsDir();
  const { name: title, id } = nameAndId(dir, name, 'world');
  await createFolder(dir, id, async tmp => {
    const root = path.join(tmp, WORLD_VAULT);
    fs.mkdirSync(root);
    await unpackTemplate(await download(), root);
    nameVault(root, title, true);
    fs.mkdirSync(path.join(tmp, WORLD_CAMPAIGNS));
    fs.writeFileSync(path.join(tmp, WORLD_MARKER_FILE), JSON.stringify({ worldFormat: SUPPORTED_WORLD_FORMATS.at(-1) }) + '\n');
  });
  writeActive(dir, { world: id, campaign: null });
  return { id };
}
