import { describe, expect, it } from 'vitest';
import { addRevealed, readDraft, removeRevealed } from '../src/app/utils/session-notes';

describe('Session notes', () => {
  it('adds a revealed clue on its own line, once', () => {
    expect(addRevealed('', 'a')).toBe('- Revealed: a\n');
    expect(addRevealed('At dawn', 'a')).toBe('At dawn\n- Revealed: a\n');
    expect(addRevealed('- Revealed: a\n', 'a')).toBe('- Revealed: a\n');
    expect(addRevealed('- Revealed: ab\n', 'a')).toBe('- Revealed: ab\n- Revealed: a\n');
  });

  it('removes the line only if the DM did not edit it', () => {
    expect(removeRevealed('x\n- Revealed: a\ny', 'a')).toBe('x\ny');
    expect(removeRevealed('- Revealed: a, from Berto\n', 'a')).toBe('- Revealed: a, from Berto\n');
    expect(removeRevealed('- Revealed: cost $& (all)\n', 'cost $& (all)')).toBe('');
  });

  it('reads a saved draft, whatever the browser kept', () => {
    expect(readDraft('{"title":"T","notes":"N"}')).toEqual({ title: 'T', notes: 'N' });
    for (const bad of [null, '{bad', 'null', '3', '{"notes":4}']) expect(readDraft(bad)).toEqual({ title: '', notes: '' });
  });
});
