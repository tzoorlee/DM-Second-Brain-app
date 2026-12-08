import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { canStart, fallbackLogLine, interludeInfo, isSourceId, isSourceIngested, latestIngestedSession, listSources, openIngest, terminalCommand } from '../src/app/utils/ingest-sources';
import { isolateEnv, makeCampaign, makeTempDir } from './helpers';

let root: string;

const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const setPhase = (id: string, phase: string) => write(`.dm-second-brain/ingest/${id}/state.json`, JSON.stringify({ id, phase }));

describe('Ingest sources', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    for (const n of ['10', '01', '02', '03', '04']) write(`raw/sessions/session-${n}.md`, `# Session ${n}\n`);
    write('raw/sessions/README.md', 'readme');
    write(
      'wiki/log.md',
      '# Log\n\n## [2026-01-01 | session-01] ingest — the crypt\n\n## [2026-01-08] ingest — raw/sessions/session-02.md\n',
    );
    setPhase('session-03', 'working');
  });

  it('lists sessions in numeric order with their status', () => {
    const session = (n: string, status: string) => ({
      id: `session-${n}`, kind: 'session', title: `Session ${Number(n)}`, files: [`raw/sessions/session-${n}.md`], status,
    });
    expect(listSources()).toEqual([
      session('01', 'ingested'), session('02', 'ingested'), session('03', 'in-progress'), session('04', 'not-ingested'), session('10', 'not-ingested'),
    ]);
  });

  it('knows ingested sessions by log tag or file path', () => {
    expect(isSourceIngested('session-01')).toBe(true);
    expect(isSourceIngested('session-02')).toBe(true);
    expect(isSourceIngested('session-03')).toBe(false);
    // session-1 must not match session-10
    write('wiki/log.md', '## [x | session-10] ingest\n');
    expect(isSourceIngested('session-01')).toBe(false);
  });

  it('finds the open ingest; applied and discarded ones are closed', () => {
    expect(openIngest()).toBe('session-03');
    setPhase('session-03', 'discarded');
    expect(openIngest()).toBeNull();
    expect(listSources()[2].status).toBe('not-ingested');
  });

  it('starts sessions only in order and one at a time', () => {
    expect(canStart('session-04')).toEqual({ ok: false, reason: 'session-03 is in progress' });
    expect(canStart('session-01')).toEqual({ ok: false, reason: 'session-01 is already ingested' });
    expect(canStart('session-07')).toEqual({ ok: false, reason: 'There is no session-07.' });
    setPhase('session-03', 'discarded');
    expect(canStart('session-04')).toEqual({ ok: false, reason: 'ingest session-03 first' });
    expect(canStart('session-03')).toEqual({ ok: true });
  });

  it('does not restart the open ingest: it is resumed instead', () => {
    expect(canStart('session-03')).toEqual({ ok: false, reason: 'session-03 is in progress' });
  });

  describe('design', () => {
    const files = ['regions.md', 'lore/Old Gods.md', 'README.md', '2026-10-20-the-frozen-north.md', '2026-10-05-the-old-mill.md', '2026-10-21-Bad Name.md'];
    beforeEach(() => {
      for (const f of files) write(`raw/worldbuilding/${f}`, `# ${f}\n`);
      setPhase('session-03', 'discarded');
    });
    const design = () => listSources().filter(s => s.kind !== 'session');

    it('lists undated files (subfolders too, README out) as the initial design and dated files in date order', () => {
      expect(design().map(s => s.id)).toEqual(['design-initial', 'design-2026-10-05-the-old-mill', 'design-2026-10-20-the-frozen-north', 'design-invalid-0']);
      expect(design()[0]).toEqual({
        id: 'design-initial', kind: 'design-initial', title: 'Initial design', status: 'not-ingested',
        files: ['raw/worldbuilding/lore/Old Gods.md', 'raw/worldbuilding/regions.md'],
      });
      expect(design()[1]).toMatchObject({ kind: 'design', title: '2026-10-05 · the-old-mill', files: ['raw/worldbuilding/2026-10-05-the-old-mill.md'] });
      expect(design()[3]).toMatchObject({ status: 'invalid-name', files: ['raw/worldbuilding/2026-10-21-Bad Name.md'] });
      expect(canStart('design-invalid-0').ok).toBe(false);
      expect(isSourceId('design-invalid-0')).toBe(false);
      for (const id of ['session-3', 'design-initial', 'design-2026-10-05-the-old-mill']) expect(isSourceId(id)).toBe(true);
      for (const id of ['design-../x', 'design-2026-1-1-x', 'design-', 'Design-initial', 'design-2026-10-05-Old']) expect(isSourceId(id)).toBe(false);
    });

    it('detects the initial design from a terminal log line, not from a dated one', () => {
      write('wiki/log.md', '# Log\n\n## [design] design — Frozen (raw/worldbuilding/2026-10-20-the-frozen-north.md)\n');
      expect(isSourceIngested('design-initial')).toBe(false);
      expect(isSourceIngested('design-2026-10-20-the-frozen-north')).toBe(true);
      write('wiki/log.md', '# Log\n\n## [design] design — World of Eldoria\n');
      expect(isSourceIngested('design-initial')).toBe(true);
    });

    it('queues a same-day "-2" Prepare after the original', () => {
      write('raw/worldbuilding/2026-10-05-the-old-mill-2.md', '# Mill again\n');
      write('raw/worldbuilding/2026-10-05-the-old-mill-10.md', '# Mill tenth\n');
      const ids = design().map(s => s.id);
      expect(ids.indexOf('design-2026-10-05-the-old-mill')).toBeLessThan(ids.indexOf('design-2026-10-05-the-old-mill-2'));
      expect(ids.indexOf('design-2026-10-05-the-old-mill-2')).toBeLessThan(ids.indexOf('design-2026-10-05-the-old-mill-10'));
      expect(ids.indexOf('design-2026-10-05-the-old-mill-10')).toBeLessThan(ids.indexOf('design-2026-10-20-the-frozen-north'));
    });

    it('accepts terminal design lines written loosely', () => {
      for (const line of ['## [design] Design - World of Eldoria', '## [design] design – Eldoria', '## [setup]  DESIGN — Eldoria']) {
        write('wiki/log.md', `# Log\n\n${line}\n`);
        expect(isSourceIngested('design-initial')).toBe(true);
      }
      write('wiki/log.md', '# Log\n\n## [x | session-01] ingest — the design of the crypt\n');
      expect(isSourceIngested('design-initial')).toBe(false);
    });

    it('survives a broken symlink in raw/worldbuilding', () => {
      fs.symlinkSync(path.join(root, 'nowhere.md'), path.join(root, 'raw/worldbuilding/broken.md'));
      expect(design().map(s => s.id)).toContain('design-initial');
      expect(design()[0].files).not.toContain('raw/worldbuilding/broken.md');
    });

    it('keeps queues separate, with one open ingest in all', () => {
      expect(canStart('design-initial')).toEqual({ ok: true });
      expect(canStart('design-2026-10-05-the-old-mill')).toEqual({ ok: false, reason: 'ingest design-initial first' });
      setPhase('design-initial', 'working');
      expect(canStart('session-03')).toEqual({ ok: false, reason: 'design-initial is in progress' });
      expect(openIngest()).toBe('design-initial');
    });

    it('has no initial design without undated files', () => {
      for (const f of ['regions.md', 'lore/Old Gods.md']) fs.rmSync(path.join(root, 'raw/worldbuilding', f));
      expect(design()[0].id).toBe('design-2026-10-05-the-old-mill');
      expect(canStart('design-2026-10-05-the-old-mill')).toEqual({ ok: true });
    });

    it('names the fallback log line and the terminal command of each kind', () => {
      expect(fallbackLogLine('design-initial')).toBe('## [design] design — applied from the app (raw/worldbuilding/)');
      expect(fallbackLogLine('design-2026-10-05-the-old-mill')).toBe('## [design] design — applied from the app (raw/worldbuilding/2026-10-05-the-old-mill.md)');
      expect(fallbackLogLine('session-04')).toBe('## [unknown date | session-04] ingest — applied from the app (raw/sessions/session-04.md)');
      expect(terminalCommand('design-initial')).toBe('claude "design ingest of raw/worldbuilding"');
      expect(terminalCommand('design-2026-10-05-the-old-mill')).toBe('claude "design ingest of raw/worldbuilding/2026-10-05-the-old-mill.md"');
      expect(terminalCommand('session-04')).toBe('claude "ingest raw/sessions/session-04.md"');
    });
  });

  describe('interludes', () => {
    const interlude = (name: string, after: string, date = '"1492-06-03"') =>
      write(`raw/interludes/${name}.md`, `---\ndate_in_world: ${date}\nafter_session: ${after}\n---\n\n# The ${name.slice(11)}\n`);
    const log = (...lines: string[]) => write('wiki/log.md', `# Log\n\n${lines.join('\n')}\n`);
    const session = (n: string) => `## [x | session-${n}] ingest — s`;
    const interludes = () => listSources().filter(s => s.kind === 'interlude');
    beforeEach(() => setPhase('session-03', 'discarded'));

    it("an interlude's log line does not make its session ingested", () => {
      interlude('2026-01-01-fire', 'session-03');
      log('## [1492 | session-03] interlude — Fire (raw/interludes/2026-01-01-fire.md)');
      expect(isSourceIngested('session-03')).toBe(false);
      expect(isSourceIngested('interlude-2026-01-01-fire')).toBe(true);
      log('## [1492 | session-03] Interlude at the inn');
      expect(isSourceIngested('session-03')).toBe(true);
    });

    it('lists them between sessions and design, by session then date', () => {
      write('raw/interludes/README.md', 'readme');
      write('raw/worldbuilding/regions.md', '# r');
      interlude('2026-01-03-fire', 'session-02');
      interlude('2026-01-05-fog-10', 'session-03');
      interlude('2026-01-05-fog-2', 'session-03');
      interlude('2026-01-01-late', 'session-04');
      expect(listSources().slice(5).map(s => s.id)).toEqual([
        'interlude-2026-01-03-fire', 'interlude-2026-01-05-fog-2', 'interlude-2026-01-05-fog-10', 'interlude-2026-01-01-late', 'design-initial',
      ]);
      expect(interludes()[0]).toEqual({
        id: 'interlude-2026-01-03-fire', kind: 'interlude', title: 'The fire (after session 2)', files: ['raw/interludes/2026-01-03-fire.md'], status: 'not-ingested',
      });
      expect(isSourceId('interlude-2026-01-03-fire')).toBe(true);
      for (const id of ['interlude-invalid-0', 'interlude-../x', 'interlude-fire']) expect(isSourceId(id)).toBe(false);
    });

    it('reads frontmatter written by hand', () => {
      for (const after of ['14', 'session-14', 'session-014']) {
        interlude('2026-01-01-a', after, '1492-06-03');
        expect(interludeInfo('interlude-2026-01-01-a')).toEqual({ date: '1492-06-03', after: 14 });
      }
    });

    it('says what to fix, and blocks nothing else', () => {
      log(...['01', '02', '03', '04', '10'].map(session));
      write('raw/interludes/Bad Name.md', '# x');
      write('raw/interludes/2026-01-01-nodate.md', '---\nafter_session: session-01\n---\n');
      interlude('2026-01-01-zero', 'session-0');
      interlude('2026-01-01-typo', 'the last one');
      write('raw/interludes/2026-01-01-yaml.md', '---\na: [\n---\n');
      interlude('2026-01-02-good', 'session-03');
      const notes = () => Object.fromEntries(interludes().filter(s => s.status === 'invalid-name').map(s => [s.files[0].slice(15), s.note]));
      expect(notes()).toEqual({
        'Bad Name.md': expect.stringContaining('rename it YYYY-MM-DD-<slug>.md'),
        '2026-01-01-nodate.md': expect.stringContaining('add date_in_world'),
        '2026-01-01-zero.md': expect.stringContaining('add after_session: session-NN'),
        '2026-01-01-typo.md': expect.stringContaining('add after_session: session-NN'),
        '2026-01-01-yaml.md': expect.stringContaining('frontmatter'),
      });
      expect(notes()).toEqual(notes());
      expect(canStart('interlude-2026-01-01-nodate')).toMatchObject({ ok: false, reason: expect.stringContaining('date_in_world') });
      expect(canStart('interlude-2026-01-02-good')).toEqual({ ok: true });
    });

    it('never asks to fix a file already ingested, and keeps an open ingest reachable', () => {
      write('raw/interludes/Old Fire.md', '# x');
      write('raw/interludes/2026-01-01-old.md', '# x');
      write('raw/interludes/2026-01-02-open.md', '# x');
      log('## [x] interlude (raw/interludes/Old Fire.md)', '## [x] interlude (raw/interludes/2026-01-01-old.md)');
      setPhase('interlude-2026-01-02-open', 'review');
      expect(interludes().map(s => [s.id, s.status])).toEqual([
        ['interlude-2026-01-01-old', 'ingested'], ['interlude-2026-01-02-open', 'in-progress'],
      ]);
    });

    it('waits for the sessions before it and for earlier interludes', () => {
      interlude('2026-01-02-b', 'session-04');
      log(session('01'), session('02'), session('03'));
      expect(canStart('interlude-2026-01-02-b')).toEqual({ ok: false, reason: 'ingest session-04 first' });
      log(session('01'), session('02'), session('03'), session('04'));
      expect(canStart('interlude-2026-01-02-b')).toEqual({ ok: true });
      expect(latestIngestedSession()).toBe(4);
      interlude('2026-01-09-a', 'session-02');
      expect(canStart('interlude-2026-01-02-b')).toEqual({ ok: false, reason: 'ingest interlude-2026-01-09-a first' });
      expect(canStart('interlude-2026-01-09-a')).toEqual({ ok: true });
    });

    it('waits for a recap not saved yet', () => {
      log(...['01', '02', '03', '04', '10'].map(session));
      interlude('2026-01-02-b', 'session-11');
      expect(canStart('interlude-2026-01-02-b')).toEqual({ ok: false, reason: 'save the recap of session 11 first' });
    });

    it('never blocks a session, only notes it', () => {
      log(session('01'), session('02'));
      interlude('2026-01-02-b', 'session-03');
      const note = (id: string) => listSources().find(s => s.id === id)!.note;
      expect(note('session-03')).toBeUndefined();
      expect(note('session-04')).toContain('The b (after session 3)');
      log(session('01'), session('02'), session('03'));
      expect(canStart('session-04')).toEqual({ ok: true });
    });

    it('tells an interlude line from a session line by the file it names', () => {
      const ingested = (line: string) => {
        log(line);
        return isSourceIngested('session-03');
      };
      for (const line of [
        '## [d | session-03] interludio — F (raw/interludes/2026-01-01-f.md)',
        '- [d | session-03] interlude — F (raw/interludes/2026-01-01-f.md)',
        '## [d | session-03] **interlude** — F',
      ]) expect(ingested(line)).toBe(false);
      for (const line of [
        '## [d | session-03] interlude — Night (raw/sessions/session-03.md)',
        '## [d | session-03] ingest — after raw/interludes/2026-01-01-f.md',
      ]) expect(ingested(line)).toBe(true);
    });

    it('reads numbers and dates as written, not as YAML converts them', () => {
      interlude('2026-01-01-a', '014', '1492-13-02');
      expect(interludeInfo('interlude-2026-01-01-a')).toEqual({ date: '1492-13-02', after: 14 });
      interlude('2026-01-01-b', '"session-14"  # last played', '0045-01-02 # spring');
      expect(interludeInfo('interlude-2026-01-01-b')).toEqual({ date: '0045-01-02', after: 14 });
    });

    it('keeps an open ingest in the list when its file is renamed or deleted', () => {
      setPhase('interlude-2026-01-01-gone', 'review');
      expect(interludes()).toMatchObject([{ id: 'interlude-2026-01-01-gone', status: 'in-progress', note: expect.stringContaining('renamed or deleted') }]);
    });

    it('names its fallback log line and terminal command', () => {
      interlude('2026-01-02-b', 'session-14', '1492-06-03');
      const id = 'interlude-2026-01-02-b';
      expect(fallbackLogLine(id)).toBe('## [1492-06-03 | session-14] interlude — applied from the app (raw/interludes/2026-01-02-b.md)');
      expect(terminalCommand(id)).toBe('claude "interlude ingest of raw/interludes/2026-01-02-b.md"');
      write('raw/interludes/2026-01-02-b.md', '# x');
      expect(fallbackLogLine(id)).toContain('## [unknown date | unknown session] interlude —');
    });
  });
});
