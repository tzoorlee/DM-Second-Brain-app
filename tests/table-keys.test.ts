import { expect, it } from 'vitest';
import { takesText } from '../src/app/components/table/takes-text';

it('leaves "/" to fields that take text, not to a ticked clue', () => {
  const el = (tagName: string, type?: string, isContentEditable = false) => ({ tagName, type, isContentEditable });
  expect([el('TEXTAREA'), el('INPUT', 'search'), el('INPUT', 'text'), el('DIV', undefined, true)].map(takesText)).toEqual([true, true, true, true]);
  expect([null, el('INPUT', 'checkbox'), el('BUTTON', 'button'), el('BODY')].map(takesText)).toEqual([false, false, false, false]);
});
