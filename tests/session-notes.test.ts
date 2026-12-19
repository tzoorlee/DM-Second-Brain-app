import { describe, expect, it } from 'vitest';
import { addRevealed, DRAFT_KEY, draftKey, readDraft, removeRevealed, takeDraft } from '../src/app/utils/session-notes';

describe('Session notes', () => {
  it('adds a revealed clue on its own line, once', () => {
    expect(addRevealed('', 'a')).toBe('- Revealed: a\n');
    expect(addRevealed('All’alba', 'a', 'it')).toBe('All’alba\n- Rivelato: a\n');
    expect(removeRevealed('x\n- Rivelato: a\ny', 'a')).toBe('x\ny');
    expect(addRevealed('- Revealed: a\n', 'a', 'it')).toBe('- Revealed: a\n');
    expect(addRevealed('At dawn', 'a')).toBe('At dawn\n- Revealed: a\n');
    expect(addRevealed('- Revealed: a\n', 'a')).toBe('- Revealed: a\n');
    expect(addRevealed('- Revealed: ab\n', 'a')).toBe('- Revealed: ab\n- Revealed: a\n');
  });

  it('removes the line only if the DM did not edit it', () => {
    expect(removeRevealed('x\n- Revealed: a\ny', 'a')).toBe('x\ny');
    expect(removeRevealed('- Revealed: a, from Berto\n', 'a')).toBe('- Revealed: a, from Berto\n');
    expect(removeRevealed('- Revealed: cost $& (all)\n', 'cost $& (all)')).toBe('');
  });

  it('keeps each campaign’s draft on its own, and gives the old shared one to the first opened', () => {
    const kept = new Map([[DRAFT_KEY, '{"title":"T","notes":"old"}'], [draftKey('b'), '{"title":"B","notes":"own"}']]);
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    expect(takeDraft(store, 'b').notes).toBe('own');
    expect(takeDraft(store, 'a')).toEqual({ title: 'T', notes: 'old' });
    expect(takeDraft(store, 'a').notes).toBe('old');
    expect(takeDraft(store, 'c').notes).toBe('');
  });

  it('reads a saved draft, whatever the browser kept', () => {
    expect(readDraft('{"title":"T","notes":"N"}')).toEqual({ title: 'T', notes: 'N' });
    for (const bad of [null, '{bad', 'null', '3', '{"notes":4}']) expect(readDraft(bad)).toEqual({ title: '', notes: '' });
  });
});
