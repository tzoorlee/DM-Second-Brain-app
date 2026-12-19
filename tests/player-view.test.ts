import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { newIngest, readWikiPage, stageMove, stagePage } from '../src/app/utils/ingest-state';
import { highlights, playerView, publicChanges } from '../src/app/utils/player-view';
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

  it('says when a design ingest hides a page, and nothing in a world, which has no players', () => {
    writePage(root, 'npcs/a.md', { type: 'npc', pg_known: true }, '# a');
    const hide = () => {
      const s = newIngest('design-initial');
      readWikiPage(s, 'npcs/a.md');
      stagePage(s, 'npcs/a.md', md('pg_known: false'));
      return highlights(s);
    };
    expect(hide()).toEqual({ 'npcs/a.md': 'Players will no longer see this page' });
    const world = path.join(path.dirname(root), 'w', 'world');
    fs.mkdirSync(path.dirname(world));
    fs.renameSync(root, world);
    fs.writeFileSync(path.join(path.dirname(world), 'dm-second-brain-world.json'), '{}');
    process.env.VAULT_PATH = world;
    expect(hide()).toEqual({});
  });

  it('says what to check first in a session: what opens up, secrets that moved, new statuses', () => {
    const secret = '\n\n## Secrets (DM only)\n\n- A spy.\n- Old.';
    const page = (front: string, body: string) => `---\ntype: npc\n${front}\n---\n\n# X\n\n${body}\n`;
    const cases: Record<string, [string | null, string, string | undefined]> = {
      'npcs/met.md': [page('pg_known: false', 'a'), page('pg_known: true', 'a'), 'Players will now see this page'],
      'npcs/out.md': [page('a: 1', `x${secret}`), page('a: 1', 'x\n\nA spy.\n\n## Secrets (DM only)\n\n- Old.'), 'A secret is now public'],
      'npcs/told.md': [page('a: 1', 'x\n\n## Secrets (DM only)\n\n- He never looks into [[glass|mirrors]] and covered those of the tower.'), page('a: 1', 'x\n\nHe had covered all mirrors of the tower.'), 'A secret is now public'],
      'npcs/reworded.md': [page('a: 1', 'Crane keeps the tower.\n\n## Secrets (DM only)\n\n- Crane of the tower knows about her debt and could use it.\n- (none for now)'), page('a: 1', 'Crane keeps the tower. He works the salt pans. (none for now)\n\n## Secrets (DM only)\n\n- Where Crane lives now is not settled.'), undefined],
      'npcs/dead.md': [page('status: alive', 'a'), page('status: dead', 'a'), 'Status: alive → dead'],
      'npcs/hidden.md': [page('pg_known: true', 'a'), page('pg_known: false', 'a'), 'Players will no longer see this page'],
      'npcs/routine.md': [page('status: alive', `a${secret}`), page('status: alive', `a b${secret}\n- More.`), undefined],
      'npcs/new.md': [null, page('status: alive', 'a'), undefined],
    };
    for (const [p, [before]] of Object.entries(cases)) {
      if (before === null) continue;
      fs.mkdirSync(path.join(root, 'wiki/npcs'), { recursive: true });
      fs.writeFileSync(path.join(root, 'wiki', p), before);
    }
    const s = newIngest('session-01');
    for (const [p, [, after]] of Object.entries(cases)) {
      readWikiPage(s, p);
      stagePage(s, p, after);
    }
    stagePage(s, 'index.md', '# Index\n');
    expect(highlights(s)).toEqual(Object.fromEntries(Object.entries(cases).flatMap(([p, [, , why]]) => (why ? [[p, why]] : []))));
  });
});
