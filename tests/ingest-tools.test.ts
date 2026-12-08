import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { IngestState, newIngest, readStaged } from '../src/app/utils/ingest-state';
import { runTool, toolsFor } from '../src/app/utils/ingest-tools';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

let root: string;
let s: IngestState;
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const page = (title: string, extra = '') => `---\ntype: npc\nname: "${title}"\n---\n\n# ${title}\n${extra}`;

describe('Ingest tools', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    write('raw/sessions/session-03.md', '# Session 3\nThe party returns to the crypt.\n');
    write('raw/world-bible.md', '# World Bible\n');
    write('raw/srd/01_Races/Elf.md', '# Elf\n');
    write('wiki/log.md', '# Log\n\n## [2026-01-01 | session-01] ingest — x\n');
    writePage(root, 'npcs/hilda.md', { type: 'npc', name: 'Hilda' }, '# Hilda\nKeeps the Rusty Tankard tavern.');
    writePage(root, 'quests/active/crypt.md', { type: 'quest', name: 'The Crypt' }, '# The Crypt');
    write('wiki/npcs/_template-npc.md', 'template');
    s = newIngest('session-03');
  });

  it('sends one tool list in both phases (thinking blocks are bound to it), refusing writes while discussing', () => {
    const names = (phase: Parameters<typeof toolsFor>[0]) => toolsFor(phase).map(t => t.name);
    expect(names('discuss')).toEqual(names('working'));
    expect(names('working')).toEqual(['read_source', 'list_pages', 'search_wiki', 'read_page', 'write_page', 'move_page', 'append_log', 'finish']);
    expect(names('review')).toEqual([]);
    expect(toolsFor('working').every(t => t.strict)).toBe(true);
    // the discuss phase refuses write tools even if asked
    s.phase = 'discuss';
    expect(runTool(s, 'write_page', { path: 'npcs/x.md', content: page('X') })).toMatchObject({ isError: true, content: expect.stringMatching(/Proceed/) });
    expect(s.changes).toEqual([]);
  });

  it('reads sources', () => {
    expect(runTool(s, 'read_source', { file: 'session' }).content).toContain('returns to the crypt');
    expect(runTool(s, 'read_source', { file: 'world-bible' }).content).toContain('# World Bible');
    expect(runTool(s, 'read_source', { file: 'house-rules' }).content).toMatch(/no raw\/house-rules\.md/);
    expect(runTool(s, 'read_source', { file: 'srd/01_Races/Elf.md' }).content).toContain('# Elf');
    expect(runTool(s, 'read_source', { file: 'srd/01_Races' }).content).toContain('01_Races/Elf.md');
    expect(runTool(s, 'read_source', { file: 'srd/../world-bible.md' }).isError).toBe(true);
    expect(runTool(s, 'read_source', { file: 'sessions/session-01.md' }).isError).toBe(true);
  });

  it('lists, searches and reads pages, staged ones included', () => {
    s.phase = 'working';
    runTool(s, 'write_page', { path: 'npcs/brother-varn.md', content: page('Brother Varn', 'A cultist of the Order.') });
    expect(runTool(s, 'list_pages', { folder: 'npcs' }).content.split('\n')).toEqual(['npcs/brother-varn.md (staged)', 'npcs/hilda.md']);
    expect(runTool(s, 'list_pages', { folder: '' }).content).toContain('quests/active/crypt.md');
    expect(runTool(s, 'list_pages', { folder: '' }).content).not.toContain('_template');
    expect(runTool(s, 'list_pages', { folder: '' }).content.split('\n')).toContain('log.md');
    expect(runTool(s, 'search_wiki', { query: 'tankard' }).content).toContain('npcs/hilda.md — Hilda');
    expect(runTool(s, 'search_wiki', { query: 'cultist' }).content).toContain('npcs/brother-varn.md (staged)');
    expect(runTool(s, 'read_page', { path: 'npcs/hilda.md' }).content).toContain('Rusty Tankard');
    expect(runTool(s, 'read_page', { path: 'npcs/brother-varn.md' }).content).toContain('cultist');
    expect(runTool(s, 'read_page', { path: 'npcs/nobody.md' }).isError).toBe(true);
  });

  it('checks pages before staging them', () => {
    s.phase = 'working';
    const bad = (p: string, content: string) => {
      const r = runTool(s, 'write_page', { path: p, content });
      expect(r.isError).toBe(true);
      expect(s.changes.find(c => c.path === p)).toBeUndefined();
      return r.content;
    };
    expect(bad('NPCs/x.md', page('X'))).toMatch(/wiki path/);
    expect(bad('npcs/x.md', '---\ntype: [npc\n---\n# X\n')).toMatch(/frontmatter/i);
    expect(bad('npcs/x.md', '---\nname: X\n---\n# X\n')).toMatch(/type/);
    expect(bad('npcs/x.md', '# X\n')).toMatch(/type/);
    expect(bad('npcs/x.md', page('X', '\n## Segreti (solo DM)\nShh.\n'))).toContain('## Secrets (DM only)');
    // DM-only text the app would not hide from players
    for (const heading of ['### Secrets (DM only)', '## Secrets', '**Secrets (DM only)**', '#### DM notes'])
      expect(bad('npcs/x.md', page('X', `\n${heading}\nShh.\n`))).toContain('## Secrets (DM only)');
    // a secret page's own sections are fine
    expect(runTool(s, 'write_page', { path: 'secrets/plot.md', content: '---\ntype: secret\n---\n# Plot\n\n## The Secret\nShh.\n' }).isError).toBeFalsy();
    const ok = runTool(s, 'write_page', { path: 'npcs/x.md', content: page('X', '\n## Secrets (DM only)\nShh.\n') });
    expect(ok.isError).toBeFalsy();
    expect(ok.staged).toEqual({ path: 'npcs/x.md', kind: 'new', review: 'pending' });
    // index.md needs no frontmatter
    expect(runTool(s, 'write_page', { path: 'index.md', content: '# Index\n' }).staged?.kind).toBe('new');
  });

  it('refuses to rewrite an existing page it has not read', () => {
    s.phase = 'working';
    const blind = runTool(s, 'write_page', { path: 'npcs/hilda.md', content: page('Hilda') });
    expect(blind).toMatchObject({ isError: true, content: expect.stringMatching(/read_page/) });
    runTool(s, 'read_page', { path: 'npcs/hilda.md' });
    expect(runTool(s, 'write_page', { path: 'npcs/hilda.md', content: page('Hilda') }).isError).toBeFalsy();
  });

  it('appends log lines to a staged copy of the real log', () => {
    s.phase = 'working';
    const bad = runTool(s, 'append_log', { line: 'session 3 ingested' });
    expect(bad.isError).toBe(true);
    // the example fits sessions and design alike
    expect(bad.content).toContain('## [design] design —');
    expect(bad.content).toContain('| session-NN]');
    runTool(s, 'append_log', { line: '## [2026-02-01 | session-03] ingest — the crypt again' });
    const r = runTool(s, 'append_log', { line: '## [2026-02-01 | session-03] lint — fixed links' });
    expect(r.staged).toEqual({ path: 'log.md', kind: 'changed', review: 'pending' });
    const log = readStaged(s, 'log.md')!;
    expect(log).toContain('## [2026-01-01 | session-01] ingest — x');
    expect(log).toContain('session-03] ingest — the crypt again');
    expect(log).toContain('session-03] lint — fixed links');
    expect(fs.readFileSync(path.join(root, 'wiki/log.md'), 'utf-8')).not.toContain('session-03');
  });

  it('moves pages, refusing an existing destination', () => {
    s.phase = 'working';
    writePage(root, 'quests/completed/crypt.md', { type: 'quest' }, '# Old');
    expect(runTool(s, 'move_page', { from: 'quests/active/crypt.md', to: 'quests/completed/crypt.md' }).isError).toBe(true);
    const r = runTool(s, 'move_page', { from: 'quests/active/crypt.md', to: 'quests/completed/the-crypt.md' });
    expect(r.staged).toMatchObject({ kind: 'moved', from: 'quests/active/crypt.md' });
  });

  it('finish returns the summary; unknown tools are errors', () => {
    s.phase = 'working';
    expect(runTool(s, 'finish', { summary: 'Two new NPCs.' })).toMatchObject({ finished: 'Two new NPCs.' });
    expect(runTool(s, 'delete_everything', {}).isError).toBe(true);
  });

  describe('design', () => {
    let d: IngestState;
    const designPage = (extra: string) => `---\ntype: npc\nname: "Old Varga"\n${extra}---\n\n# Old Varga\n`;
    beforeEach(() => {
      write('raw/worldbuilding/regions.md', '# Regions\nThe Frozen North.\n');
      write('raw/worldbuilding/lore/Old Gods.md', '# Old Gods\n');
      write('raw/worldbuilding/2026-10-05-the-old-mill.md', '# The old mill\n');
      write('wiki/log.md', '# Log\n');
      d = newIngest('design-initial');
      d.phase = 'working';
    });

    it('reads the initial design file by file, and nothing outside the list', () => {
      const list = runTool(d, 'read_source', { file: 'source' }).content;
      expect(list).toContain('source/lore/Old Gods.md');
      expect(list).toContain('source/regions.md');
      expect(list).not.toContain('old-mill');
      expect(runTool(d, 'read_source', { file: 'source/lore/Old Gods.md' }).content).toBe('# Old Gods\n');
      expect(runTool(d, 'read_source', { file: 'session' }).content).toContain('regions.md');
      // every listed line works as it is, and the campaign-relative form too
      for (const line of list.split('\n').filter(l => l.startsWith('source/')))
        expect(runTool(d, 'read_source', { file: line }).isError).toBeFalsy();
      expect(list).toContain('source/lore/Old Gods.md');
      expect(runTool(d, 'read_source', { file: 'source/raw/worldbuilding/regions.md' }).content).toContain('# Regions');
      for (const bad of ['source/../world-bible.md', 'source/2026-10-05-the-old-mill.md', 'source/missing.md'])
        expect(runTool(d, 'read_source', { file: bad }).isError).toBe(true);
      const dated = newIngest('design-2026-10-05-the-old-mill');
      expect(runTool(dated, 'read_source', { file: 'source' }).content).toBe('# The old mill\n');
    });

    it('finds the material by its path too, and nothing else', () => {
      for (const file of ['source/raw/sessions/session-03.md', 'source/sessions/session-03.md', 'raw/sessions/session-03.md'])
        expect(runTool(s, 'read_source', { file }).content).toContain('returns to the crypt');
      for (const file of ['source/raw/sessions/session-02.md', 'raw/world-bible.md', 'source/../sessions/session-03.md'])
        expect(runTool(s, 'read_source', { file }).isError).toBe(true);
    });

    it('keeps "session" as an alias in session ingests', () => {
      expect(runTool(s, 'read_source', { file: 'source' }).content).toContain('returns to the crypt');
    });

    it('requires new design pages to be prepared and from design', () => {
      const bad1 = runTool(d, 'write_page', { path: 'npcs/old-varga.md', content: designPage('canon_status: established\nfirst_seen: design\n') });
      expect(bad1).toMatchObject({ isError: true, content: expect.stringContaining('canon_status: prepared') });
      const bad2 = runTool(d, 'write_page', { path: 'npcs/old-varga.md', content: designPage('canon_status: prepared\n') });
      expect(bad2).toMatchObject({ isError: true, content: expect.stringContaining('first_seen: design') });
      expect(runTool(d, 'write_page', { path: 'npcs/old-varga.md', content: designPage('canon_status: prepared\nfirst_seen: design\npg_known: false\n') }).staged?.kind).toBe('new');
      // rewriting the new page keeps the rule
      expect(runTool(d, 'write_page', { path: 'npcs/old-varga.md', content: designPage('canon_status: established\nfirst_seen: design\n') }).isError).toBe(true);
      // an existing established page can still be updated
      runTool(d, 'read_page', { path: 'npcs/hilda.md' });
      expect(runTool(d, 'write_page', { path: 'npcs/hilda.md', content: '---\ntype: npc\ncanon_status: established\n---\n# Hilda\nNear [[old-varga]].\n' }).isError).toBeFalsy();
      // index.md has no frontmatter, even when the design ingest creates it
      expect(runTool(d, 'write_page', { path: 'index.md', content: '# Index\n' }).isError).toBeFalsy();
      // session ingests may create established pages
      s.phase = 'working';
      expect(runTool(s, 'write_page', { path: 'npcs/old-varga.md', content: designPage('canon_status: established\n') }).isError).toBeFalsy();
    });
  });

  it('keeps what a design ingest plans away from the players', () => {
    write('raw/worldbuilding/regions.md', '# Regions\n');
    const d = newIngest('design-initial');
    d.phase = 'working';
    const put = (type: string, known: string) =>
      runTool(d, 'write_page', { path: `x/${type}.md`, content: `---\ntype: ${type}\ncanon_status: prepared\nfirst_seen: design\n${known}\n---\n\n# X\n` });
    for (const known of ['', 'pg_known: "false"']) expect(put('npc', known)).toMatchObject({ isError: true, content: expect.stringContaining('pg_known') });
    for (const known of ['pg_known: true', 'pg_known: false']) expect(put('npc', known).isError).toBeFalsy();
    for (const type of ['event', 'adventure', 'quest']) {
      expect(put(type, 'pg_known: true')).toMatchObject({ isError: true, content: expect.stringContaining('pg_known: false') });
      expect(put(type, 'pg_known: false').isError).toBeFalsy();
    }
  });

  describe('in an interlude ingest', () => {
    const npc = (front: string, type = 'npc') => `---\ntype: ${type}\n${front}\n---\n\n# X\n`;
    const open = (id: string) => {
      s = newIngest(id);
      s.phase = 'working';
    };
    const put = (p: string, content: string) => runTool(s, 'write_page', { path: p, content });
    beforeEach(() => {
      write('raw/interludes/2026-01-01-fire.md', '# Fire\nIt burned.\n');
      open('interlude-2026-01-01-fire');
    });

    it('reads the interlude', () => {
      expect(runTool(s, 'read_source', { file: 'source' }).content).toContain('It burned.');
    });

    it('requires new pages to be established and to say whether the PCs know them', () => {
      for (const front of ['canon_status: prepared\npg_known: false', 'canon_status: established', 'canon_status: established\npg_known: "false"'])
        expect(put('npcs/x.md', npc(front))).toMatchObject({ isError: true, content: expect.stringMatching(/canon_status: established|pg_known/) });
      expect(put('npcs/x.md', npc('canon_status: established\npg_known: false')).isError).toBeUndefined();
    });

    it('never hides a page the players can see, unlike a session ingest', () => {
      const hide = () => {
        runTool(s, 'read_page', { path: 'npcs/hilda.md' });
        return [
          put('npcs/hilda.md', npc('pg_known: false')),
          put('npcs/hilda.md', npc('a: 1', 'secret')),
          runTool(s, 'move_page', { from: 'quests/active/crypt.md', to: 'secrets/crypt.md' }),
        ].map(r => !!r.isError);
      };
      expect(hide()).toEqual([true, true, true]);
      runTool(s, 'move_page', { from: 'npcs/hilda.md', to: 'npcs/old/hilda.md' });
      expect(put('npcs/old/hilda.md', npc('pg_known: false')).content).toContain('players can already see');
      expect(put('npcs/old/hilda.md', npc('pg_known: true')).isError).toBeUndefined();
      open('session-03');
      expect(hide()).toEqual([false, false, false]);
    });

    it('lets a hidden page with broken YAML be repaired and stay hidden', () => {
      write('wiki/npcs/spy.md', '---\ntype: npc\nname: Vex: the spy\npg_known: false\n---\n\n# Vex\n');
      runTool(s, 'read_page', { path: 'npcs/spy.md' });
      expect(put('npcs/spy.md', npc('name: "Vex: the spy"\npg_known: false')).isError).toBeUndefined();
    });

    it('checks the entries added by rewriting the log', () => {
      const old = runTool(s, 'read_page', { path: 'log.md' }).content;
      expect(put('log.md', `${old}\n## [d | session-03] ingest — oops\n`).isError).toBe(true);
      expect(put('log.md', `${old}\n## [d | session-03] interlude — F (raw/interludes/2026-01-01-fire.md)\n`).isError).toBeUndefined();
    });

    it('logs only interlude lines that name the file', () => {
      const log = (line: string) => !!runTool(s, 'append_log', { line }).isError;
      expect(log('## [1492 | session-03] ingest — Fire (raw/interludes/2026-01-01-fire.md)')).toBe(true);
      expect(log('## [1492 | session-03] interlude — Fire')).toBe(true);
      expect(log('## [1492 | session-03] interlude — Fire (raw/interludes/2026-01-01-fire.md)')).toBe(false);
    });
  });
});
