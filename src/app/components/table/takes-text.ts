// Whether the focused element takes typed text, so "/" belongs to it. A ticked clue keeps
// the focus on its checkbox, which doesn't.
export function takesText(el: { tagName: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  if (el.tagName === 'INPUT') return !['checkbox', 'radio', 'button'].includes(el.type ?? '');
  return el.tagName === 'TEXTAREA' || el.isContentEditable === true;
}
