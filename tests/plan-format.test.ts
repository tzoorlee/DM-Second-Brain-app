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
});
