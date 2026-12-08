import { describe, expect, it } from 'vitest';
import { EMPTY_FRONTS, keepFrontMarks, markSign, parseFronts, setStopped } from '../src/app/utils/fronts-format';

const MD = `# Fronts

Keep them vague.

## The Salt Baron
- **Goal**: control the harbour
- [x] Fishing boats stop going out (session-13)
- [ ] The fishermen disappear
- [ ] The baron's flag flies over the lighthouse

A note of mine.

## The Guild
- **Goal**: find the ledger
- **Stopped**: session-14
- [ ] The fishermen disappear
`;
const BARON = 'The Salt Baron';
const SIGN = 'The fishermen disappear';

describe('fronts file', () => {
  it('reads fronts, signs and states', () => {
    const [baron, guild, ...rest] = parseFronts(MD);
    expect(rest).toEqual([]);
    expect(baron).toEqual({
      name: BARON, goal: 'control the harbour', stopped: false, stoppedSession: null, state: 'active',
      signs: [
        { text: 'Fishing boats stop going out', done: true, session: 13 },
        { text: SIGN, done: false, session: null },
        { text: "The baron's flag flies over the lighthouse", done: false, session: null },
      ],
    });
    expect(guild).toMatchObject({ stopped: true, stoppedSession: 14, state: 'stopped' });
    expect(parseFronts('## A\n- [x] b\n')[0].state).toBe('complete');
    expect(parseFronts('## A\n')[0].state).toBe('active');
    expect(parseFronts(EMPTY_FRONTS)).toEqual([]);
  });

  it('reads signs written by hand, and keeps CRLF', () => {
    const md = '## A\r\n- **Goal:** win\r\n- a\r\n  and more\r\n* [X] b\r\n1. c\r\n  - a note\r\n';
    expect(parseFronts(md)[0]).toMatchObject({ goal: 'win', signs: [{ text: 'a and more', done: false }, { text: 'b', done: true }, { text: 'c', done: false }] });
    expect(markSign(md, 'A', 'a and more', true, 2)).toBe('## A\r\n- **Goal:** win\r\n- [x] a and more (session-02)\r\n* [X] b\r\n1. c\r\n  - a note\r\n');
  });

  it('ticks and unticks one sign of one front', () => {
    const ticked = markSign(MD, BARON, SIGN, true, 15)!;
    expect(ticked).toBe(MD.replace(`- [ ] ${SIGN}`, `- [x] ${SIGN} (session-15)`));
    expect(markSign(ticked, BARON, SIGN, false, 16)).toBe(MD);
    expect(markSign(MD, BARON, SIGN, true, 0)).toContain(`- [x] ${SIGN}\n`);
    expect(markSign(MD, 'Nobody', SIGN, true, 15)).toBeNull();
    expect(markSign(MD, BARON, 'Nothing', true, 15)).toBeNull();
  });

  it('stops and resumes a front', () => {
    const stopped = setStopped(MD, BARON, true, 15)!;
    expect(stopped).toContain('- **Goal**: control the harbour\n- **Stopped**: session-15\n- [x]');
    expect(setStopped(stopped, BARON, false, 16)).toBe(MD);
    expect(parseFronts(setStopped('## A\n- b', 'A', true, 0)!)[0]).toMatchObject({ stopped: true, stoppedSession: null });
    expect(parseFronts('## A\n- **Stopped**: no\n- b\n')[0].stopped).toBe(false);
    expect(setStopped(MD, 'Nobody', true, 15)).toBeNull();
  });

  it('keeps marks made on disk when an older draft is saved', () => {
    const disk = setStopped(markSign(MD, BARON, SIGN, true, 15)!, BARON, true, 15)!;
    const draft = MD.replace('control the harbour', 'own the sea');
    expect(keepFrontMarks(draft, disk, MD)).toBe(disk.replace('control the harbour', 'own the sea'));
    expect(keepFrontMarks(draft, disk)).toBe(disk.replace('control the harbour', 'own the sea'));
  });

  it('lets a change made in the draft win over the file', () => {
    const draft = setStopped(markSign(MD, BARON, 'Fishing boats stop going out', false, 0)!, 'The Guild', false, 0)!;
    expect(keepFrontMarks(draft, MD, MD)).toBe(draft);
  });

  it('reads an indented list of signs, and keeps its indent', () => {
    const md = '## A\n- **Signs**:\n  - [ ] one\n  - [ ] two\n    - a note\n  - [ ] three\n';
    expect(parseFronts(md)[0].signs.map(s => s.text)).toEqual(['one', 'two', 'three']);
    expect(markSign(md, 'A', 'one', true, 3)).toBe(md.replace('- [ ] one', '- [x] one (session-03)'));
  });

  it('reads a sign that starts in bold', () => {
    expect(parseFronts('## A\n- **Boats** stop going out\n')[0].signs).toMatchObject([{ text: '**Boats** stop going out' }]);
  });

  it('keeps a session number the DM corrected', () => {
    const draft = MD.replace('(session-13)', '(session-12)');
    expect(keepFrontMarks(draft, MD, MD)).toBe(draft);
  });
});
