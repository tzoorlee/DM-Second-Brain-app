import { expect, it } from 'vitest';
import { playersText } from '../src/app/components/studio/pitch';

it('gives the players the hook and the truths, and nothing else', () => {
  expect(playersText('## Campaign Hook\nStop the baron.\n\n## Campaign Truths\n- a\n- b\n\n## Mine\nsecret\n')).toBe('Stop the baron.\n\n- a\n- b');
  expect(playersText('## Campaign Hook\n- (one sentence)\n\n## Campaign Truths\n- a\n')).toBe('- a');
  expect(playersText('## Campaign Hook\n\n## Campaign Truths\n')).toBe('');
});
