import { describe, expect, it } from 'vitest';
import { addClue, emptyPlan, keepMarks, leftoverClues, parsePlan, planForIngest, setClueMark } from '../src/app/utils/plan-format';

describe('Session plan format', () => {
  const plan = (clues: string) => `# Session 15 plan\n\n## Strong start\nThe bell rings.\n\n## Secrets and clues\n${clues}\n\n## Locations\n- [[faro|Il Faro]]: dark\n`;

  it('reads checkbox clues and their marks', () => {
    expect(parsePlan(plan('- [ ] a\n- [x] b\n- [-] c')).clues).toEqual([
      { text: 'a', mark: 'open' }, { text: 'b', mark: 'revealed' }, { text: 'c', mark: 'discarded' }]);
  });
  it('reads clues written by hand', () => {
    expect(parsePlan(plan('- [[ilda|Ilda]] lied\n1. two\n* [X] three').replace(/\n/g, '\r\n')).clues).toEqual([
      { text: '[[ilda|Ilda]] lied', mark: 'open' }, { text: 'two', mark: 'open' }, { text: 'three', mark: 'revealed' }]);
  });
  it('marks a clue by its exact text, giving a plain bullet its checkbox', () => {
    expect(setClueMark(plan('- a\n- [ ] b'), 'a', 'revealed')).toBe(plan('- [x] a\n- [ ] b'));
    expect(setClueMark(plan('- [x] a'), 'a', 'open')).toBe(plan('- [ ] a'));
    expect(setClueMark(plan('- a'), 'A', 'revealed')).toBeNull();
    expect(setClueMark(plan('- a'), 'dark', 'revealed')).toBeNull();
  });
  it('keeps the marks on disk for clues whose text did not change', () => {
    expect(keepMarks(plan('- [ ] a\n- [ ] new'), plan('- [x] a\n- [x] old'))).toBe(plan('- [x] a\n- [ ] new'));
  });
  it('adds a clue once, creating the section when missing', () => {
    expect(parsePlan(addClue(emptyPlan(15), 'a')).clues).toEqual([{ text: 'a', mark: 'open' }]);
    expect(addClue(plan('- [x] a'), 'a')).toBe(plan('- [x] a'));
    expect(parsePlan(addClue('# Plan\n', 'a')).clues).toHaveLength(1);
  });
  it('lists leftover clues: the latest plan wins, and the draft is excluded', () => {
    const plans = [
      { session: 13, markdown: plan('- [ ] a\n- [ ] b\n- [ ] c') },
      { session: 14, markdown: plan('- [-] a\n- [ ] b') },
    ];
    expect(leftoverClues(plans)).toEqual([{ session: 14, text: 'b' }, { session: 13, text: 'c' }]);
    expect(leftoverClues(plans, plan('- [ ] c'))).toEqual([{ session: 14, text: 'b' }]);
  });
  it('points out a leftover clue that a later plan words differently, without hiding it', () => {
    const plans = [
      { session: 1, markdown: plan('- [ ] Ottavio Crane ha ceduto Piero agli Specchi in cambio di un anno di sconto.\n- [ ] Nel registro il debito di Marco risulta saldato, anche se lo aveva rinnovato.') },
      { session: 3, markdown: plan('- [x] Crane ha ceduto [[piero|Piero]] agli Specchi, in cambio di un anno di sconto\n- [ ] Nel registro la riga di Piero risulta saldata, anche se era un bambino.') },
    ];
    const left = leftoverClues(plans);
    expect(left).toHaveLength(3);
    expect(left.filter(c => c.like)).toEqual([
      expect.objectContaining({ session: 1, text: expect.stringContaining('Ottavio'), like: { session: 3, text: expect.stringContaining('[[piero|Piero]]'), mark: 'revealed' } }),
    ]);
    // Reworded in the draft being written
    expect(leftoverClues(plans, plan('- [ ] Il debito di Marco nel registro risulta saldato, anche se lo aveva appena rinnovato')).find(c => c.text.includes('Marco'))?.like).toMatchObject({ session: null, mark: 'open' });
    // Too short to tell
    expect(leftoverClues([{ session: 1, markdown: plan('- [ ] The baron lies') }, { session: 2, markdown: plan('- [x] The baron lies often') }])[0].like).toBeUndefined();
  });
  it('gives ingest only revealed clues and the four reference sections', () => {
    const md = emptyPlan(15).replace('## Scenes\n', '## Scenes\n- SCENE\n').replace('## Strong start\n', '## Strong start\nSTART\n')
      .replace('## Characters\n', '## Characters\n- PC\n').replace('## Secrets and clues\n', '## Secrets and clues\n- [x] OUT\n- [ ] HIDDEN\n- [-] DROPPED\n')
      .replace('## NPCs\n', '## NPCs\n- Berto\n');
    const text = planForIngest(md)!;
    expect(text).toContain('OUT');
    expect(text).toContain('Berto');
    for (const no of ['SCENE', 'START', '- PC', 'HIDDEN', 'DROPPED']) expect(text).not.toContain(no);
    expect(planForIngest(emptyPlan(15))).toBeNull();
  });

  it('reads clues typed as plain lines, and joins wrapped ones', () => {
    expect(parsePlan(plan('The seal was fake\nThe bell is gold\n\n### Maybe\n- [x] The baron was seen\n  at the mill\n- Berto\nlies')).clues).toEqual([
      { text: 'The seal was fake', mark: 'open' }, { text: 'The bell is gold', mark: 'open' },
      { text: 'The baron was seen at the mill', mark: 'revealed' }, { text: 'Berto lies', mark: 'open' }]);
    expect(setClueMark(plan('- The baron was seen\n  at the mill\n- b'), 'The baron was seen at the mill', 'revealed')).toBe(plan('- [x] The baron was seen at the mill\n- b'));
  });

  it('accepts headings in any case', () => {
    const md = '## strong Start\nGo\n\n## Secrets and Clues\n- a\n';
    expect(parsePlan(md).sections['Strong start'].trim()).toBe('Go');
    expect(parsePlan(setClueMark(md, 'a', 'revealed')!).clues).toEqual([{ text: 'a', mark: 'revealed' }]);
    expect(parsePlan(addClue(md, 'b')).clues).toHaveLength(2);
  });

  it('keeps what the DM wrote outside the eight sections, but not for ingest', () => {
    const md = '# Plan\n\nBring snacks\n\n## Music\nDrums\n\n## NPCs\n- Berto\n';
    expect(parsePlan(md).other).toEqual([{ heading: 'Notes', body: 'Bring snacks' }, { heading: 'Music', body: 'Drums' }]);
    expect(parsePlan(emptyPlan(15)).other).toEqual([]);
    expect(planForIngest(md)).not.toMatch(/snacks|Drums/);
  });

  it('lets a mark the DM changed in the draft win over the file', () => {
    const base = plan('- [ ] a\n- [x] b\n- [ ] c');
    const draft = plan('- [-] a\n- [ ] b\n- [ ] c');
    expect(keepMarks(draft, plan('- [ ] a\n- [x] b\n- [x] c'), base)).toBe(plan('- [-] a\n- [ ] b\n- [x] c'));
  });
});
