import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { newIngest, readWikiPage, stageMove, stagePage } from '../src/app/utils/ingest-state';
import { playerView, publicChanges } from '../src/app/utils/player-view';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const md = (front: string, body = '# Hilda\n\nKeeps the inn.') => `---\ntype: npc\n${front}\n---\n\n${body}\n`;

describe('What players see', () => {
  isolateEnv();
  let root: string;
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
  });

  it('is nothing for hidden pages and the wiki meta files', () => {
    expect(playerView('npcs/a.md', null)).toBeNull();
    expect(playerView('npcs/a.md', md('pg_known: false'))).toBeNull();
    expect(playerView('npcs/a.md', '---\ntype: secret\n---\n')).toBeNull();
    for (const p of ['secrets/a.md', 'index.md', 'log.md']) expect(playerView(p, md('pg_known: true'))).toBeNull();
    expect(playerView('npcs/a.md', md('pg_known: "false"'))).not.toBeNull();
    const broken = '---\na: [\n---\ntext';
    expect(playerView('npcs/a.md', broken)).toBe(broken);
    expect(playerView('npcs/a.md', broken)).toBe(broken);
  });

  it('leaves out the secrets and last_updated, and keeps the other fields', () => {
    const before = playerView('npcs/a.md', md('status: alive\nlast_updated: session-01'));
    expect(playerView('npcs/a.md', md('status: alive\nlast_updated: session-02', '# Hilda\n\nKeeps the inn.\n\n## Secrets (DM only)\n\nA spy.'))).toBe(before);
    expect(playerView('npcs/a.md', md('status: dead\nlast_updated: session-01'))).not.toBe(before);
    expect(playerView('npcs/a.md', md('status: alive', '# Hilda\n\nA spy.'))).not.toBe(before);
  });

  it('lists the pages of an interlude or design ingest where it changes', () => {
    fs.mkdirSync(path.join(root, 'raw/interludes'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/interludes/2026-01-01-fire.md'), '# Fire');
    const names = ['public', 'secretly', 'hidden', 'moving'];
    for (const n of names) writePage(root, `npcs/${n}.md`, { type: 'npc', pg_known: n !== 'hidden' }, `# ${n}`);
    const stage = (id: string) => {
      const s = newIngest(id);
      for (const n of names) readWikiPage(s, `npcs/${n}.md`);
      stagePage(s, 'npcs/new-hidden.md', md('pg_known: false'));
      stagePage(s, 'npcs/new-public.md', md('pg_known: true'));
      stagePage(s, 'npcs/public.md', '---\ntype: npc\npg_known: true\n---\n\n# public\n\nBurned.\n');
      stagePage(s, 'npcs/secretly.md', '---\ntype: npc\npg_known: true\n---\n\n# secretly\n\n## Secrets (DM only)\n\nBurned.\n');
      stagePage(s, 'npcs/hidden.md', '---\ntype: npc\npg_known: true\n---\n\n# hidden\n');
      stagePage(s, 'index.md', '# Index\n');
      stageMove(s, 'npcs/moving.md', 'npcs/old/moving.md');
      return publicChanges(s).sort();
    };
    expect(stage('interlude-2026-01-01-fire')).toEqual(['npcs/hidden.md', 'npcs/new-public.md', 'npcs/public.md']);
    expect(stage('design-initial')).toEqual(['npcs/hidden.md', 'npcs/new-public.md', 'npcs/public.md']);
    expect(stage('session-01')).toEqual([]);
  });
});
