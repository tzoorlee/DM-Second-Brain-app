import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { CampaignError } from '../src/app/utils/campaign-error';
import { addClue, emptyPlan, leftoverClues, parsePlan, PLAN_HEADINGS } from '../src/app/utils/plan-format';
import { earlierPlans, markClue, nextSessionNumber, readPlan, readRecap, recapNumbers } from '../src/app/utils/session-plan';
import { ownedSections } from '../src/app/utils/studio-ai';
import { itemStatus, openSessionPlan } from '../src/app/utils/studio-items';
import { readStepContent, resolveInCampaign, writeStepContent } from '../src/app/utils/studio-steps';
import { isolateEnv, makeCampaign, makeTempDir } from './helpers';

let root: string;
const write = (name: string, text: string) => {
  fs.mkdirSync(path.join(root, 'raw', 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(root, 'raw', 'sessions', name), text);
};
const recap = (n: number) => write(`session-${String(n).padStart(2, '0')}.md`, `# Session ${n}`);

describe('Session plan files', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
  });

  it('reads recaps by number, however the file is padded', () => {
    expect(nextSessionNumber()).toBe(1);
    write('session-2.md', 'two');
    write('Session-10.md', 'ten');
    write('notes.md', 'x');
    expect(recapNumbers()).toEqual([2, 10]);
    expect(nextSessionNumber()).toBe(11);
    expect([readRecap(2), readRecap(10), readRecap(3)]).toEqual(['two', 'ten', null]);
  });
  it('plans session 1 before play and reopens the same item', () => {
    const item = openSessionPlan();
    expect(item).toMatchObject({ n: 101, kind: 'session', title: 'Session 1', session: 1, file: 'output/session-01-plan.md' });
    expect(openSessionPlan().n).toBe(101);
    expect(readStepContent(101)).toBe(emptyPlan(1));
    expect(ownedSections(101)).toEqual([...PLAN_HEADINGS]);
  });
  it('starts a new item once the recap exists, and the old plan is read-only', () => {
    const first = openSessionPlan();
    writeStepContent(first.n, emptyPlan(1));
    expect(itemStatus(first)).toBe('written');
    recap(1);
    expect(itemStatus(first)).toBe('played');
    expect(() => writeStepContent(first.n, 'x')).toThrow(CampaignError);
    expect(openSessionPlan()).toMatchObject({ n: 102, session: 2 });
  });
  it('keeps ticks made at the table when an older draft is saved', () => {
    const { n } = openSessionPlan();
    writeStepContent(n, addClue(emptyPlan(1), 'a'));
    markClue(1, 'a', 'revealed');
    writeStepContent(n, addClue(emptyPlan(1), 'a'));
    expect(parsePlan(readPlan(1)!).clues).toEqual([{ text: 'a', mark: 'revealed' }]);
  });
  it('can still discard a clue of a played plan', () => {
    writeStepContent(openSessionPlan().n, addClue(emptyPlan(1), 'a'));
    recap(1);
    markClue(1, 'a', 'discarded');
    expect(leftoverClues(earlierPlans(2))).toEqual([]);
    expect(() => markClue(1, 'nope', 'open')).toThrow(CampaignError);
    expect(() => markClue(9, 'a', 'open')).toThrow(CampaignError);
  });
  it('may write only plan files in output/', () => {
    expect(() => resolveInCampaign('output/session-15-plan.md')).not.toThrow();
    for (const no of ['output/recap.md', 'output/x/session-15-plan.md', 'output/session-a-plan.md']) expect(() => resolveInCampaign(no)).toThrow();
  });
});
