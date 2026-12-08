import { describe, expect, it } from 'vitest';
import { latestRequest } from '../src/app/components/latest-request';
import { parseMode } from '../src/app/components/secrets-mode';

describe('Secrets mode', () => {
  it('starts in DM view and fails safe on anything unknown', () => {
    expect([null, 'dm', 'player', 'junk'].map(parseMode)).toEqual(['dm', 'dm', 'player', 'player']);
  });

  it('tells a late answer from the latest one', () => {
    const requests = latestRequest();
    const first = requests.next();
    expect(first()).toBe(true);
    const second = requests.next();
    expect([first(), second()]).toEqual([false, true]);
  });
});
