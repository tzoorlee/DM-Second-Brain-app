import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { CampaignError } from '../src/app/utils/campaign-error';
import { downloadSrd, isAllowedSrdPath, setNoSrd, SRD_SOURCES } from '../src/app/utils/srd';
import { getField } from '../src/app/utils/worldbible';
import { isolateEnv, makeArchive, makeCampaign, makeTempDir } from './helpers';

let root: string;
const srd = (...p: string[]) => path.join(root, 'raw', 'srd', ...p);
const bible = () => fs.readFileSync(path.join(root, 'raw', 'world-bible.md'), 'utf-8');

const fixture = () =>
  makeArchive(
    'dnd.srd.5.1-7c343e5',
    {
      'Legal.md': '# Legal',
      'README.md': '# Repo readme',
      'Races/Elf.md': '# Elf',
      'Spells/Fireball.md': '# Fireball',
      'Spells/image.png': 'png',
      'Spells (Alt)/Spells A.md': 'again',
      'Changelog.md': 'x',
      'docs_original/srd.pdf': 'pdf',
      '.github/workflow.yml': 'x',
    },
    { 'Races/link.md': '../Legal.md' },
  );

describe('SRD download', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    fs.mkdirSync(srd(), { recursive: true });
    fs.writeFileSync(srd('README.md'), '# SRD — put it here');
    fs.writeFileSync(path.join(root, 'raw', 'world-bible.md'), '# World Bible\n\n## Campaign\n- **Name**: Test\n- **Rules edition**: (SRD 5.1 | SRD 5.2.1 | none)\n');
    process.env.VAULT_PATH = root;
  });

  it('pins both editions to a commit', () => {
    expect(SRD_SOURCES['5.1'].commit).toBe('7c343e598583f92bc74f80b197e40bdb20b165f1');
    expect(SRD_SOURCES['5.2.1'].commit).toBe('e1d005dfbb15e3db966037431abdba4ee4c2b692');
  });

  // The folders each repository really has
  it.each([['5.1', 'Legal.md'], ['5.1', 'Races/Elf.md'], ['5.1', 'Monsters/Dragons/Red.md'], ['5.2.1', 'Legal.md'], ['5.2.1', '07_Spells/Fireball.md'], ['5.2.1', '11_Monsters/Dragons/Red.md']] as const)('%s allows %s', (edition, p) =>
    expect(isAllowedSrdPath(edition, p, false)).toBe(true),
  );
  it.each(['README.md', 'Changelog.md', 'docs_original/srd.pdf', 'Spells/image.png', 'Spells (Alt)/a.md', '../x.md', 'Races/../../x.md', '01_Races/a.md', ''])('5.1 rejects %s', p =>
    expect(isAllowedSrdPath('5.1', p, false)).toBe(false),
  );
  it.each(['README.md', 'Spells/Fireball.md', '1_Races/a.md', '07_Spells/image.png'])('5.2.1 rejects %s', p => expect(isAllowedSrdPath('5.2.1', p, false)).toBe(false));

  it('refuses a download with the license and no rules', async () => {
    const archive = () => makeArchive('dnd.srd.5.1-x', { 'Legal.md': '# Legal', 'Elsewhere/Elf.md': '# Elf' }, {});
    await expect(downloadSrd('5.1', archive)).rejects.toThrow(/no rules/);
    expect(fs.readdirSync(srd())).toEqual(['README.md']);
  });

  it('downloads only the SRD files, keeps the README and writes the attribution', async () => {
    let url = '';
    const result = await downloadSrd('5.1', async u => {
      url = u;
      return fixture();
    });
    expect(url).toBe('https://codeload.github.com/oldmanumby/dnd.srd.5.1/tar.gz/7c343e598583f92bc74f80b197e40bdb20b165f1');
    expect(result.files).toBe(3);
    expect(fs.readFileSync(srd('Races', 'Elf.md'), 'utf-8')).toBe('# Elf');
    expect(fs.existsSync(srd('docs_original'))).toBe(false);
    expect(fs.existsSync(srd('Spells', 'image.png'))).toBe(false);
    expect(() => fs.lstatSync(srd('Races', 'link.md'))).toThrow();
    expect(fs.readFileSync(srd('README.md'), 'utf-8')).toBe('# SRD — put it here');
    expect(fs.readFileSync(srd('ATTRIBUTION.md'), 'utf-8')).toContain('Creative Commons Attribution 4.0');
    expect(fs.readFileSync(srd('ATTRIBUTION.md'), 'utf-8')).toContain('7c343e598583f92bc74f80b197e40bdb20b165f1');
    expect(getField(bible(), 'Campaign', 'Rules edition')).toBe('SRD 5.1');
    expect(fs.readdirSync(srd()).filter(n => n.startsWith('.'))).toEqual([]);
  });

  it('replaces a previous download', async () => {
    fs.mkdirSync(srd('99_Old'), { recursive: true });
    fs.writeFileSync(srd('99_Old', 'gone.md'), 'old');
    await downloadSrd('5.1', fixture);
    expect(fs.existsSync(srd('99_Old'))).toBe(false);
  });

  it('a failed download leaves the previous SRD untouched', async () => {
    await downloadSrd('5.1', fixture);
    await expect(downloadSrd('5.2.1', async () => Buffer.from('<html>'))).rejects.toBeInstanceOf(CampaignError);
    expect(fs.existsSync(srd('Races', 'Elf.md'))).toBe(true);
    expect(getField(bible(), 'Campaign', 'Rules edition')).toBe('SRD 5.1');
    expect(fs.readdirSync(srd()).filter(n => n.startsWith('.'))).toEqual([]);
  });

  it('"none" only records the choice', () => {
    setNoSrd();
    expect(getField(bible(), 'Campaign', 'Rules edition')).toBe('none');
    expect(fs.readdirSync(srd())).toEqual(['README.md']);
  });
});
