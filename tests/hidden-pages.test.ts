import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAllEntities } from '../src/app/utils/wiki';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

describe('Pages players must not read', () => {
  isolateEnv();
  let root: string;
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
  });

  it('never lists a page with broken frontmatter, however often the wiki is read', () => {
    fs.writeFileSync(path.join(root, 'wiki', 'spy.md'), '---\nname: Vex: the spy\npg_known: false\n---\n\n# Vex\n');
    expect(getAllEntities()).toEqual([]);
    expect(getAllEntities()).toEqual([]);
  });

  it('never takes the title from the DM-only section', () => {
    writePage(root, 'npcs/maren.md', { type: 'npc' }, 'An elder.\n\n## Secrets (DM only)\n\n# Maren is the traitor');
    expect(getAllEntities()[0].title).toBe('maren');
  });
});
