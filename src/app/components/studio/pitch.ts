import { getSections } from '../../utils/worldbible';

// What the DM sends to the players: the hook and the truths, without the headings and
// the placeholders in brackets
export function playersText(draft: string): string {
  const sections = getSections(draft, ['Campaign Hook', 'Campaign Truths']);
  return [sections['Campaign Hook'], sections['Campaign Truths']]
    .map(body => body.split('\n').filter(l => !/^\s*(- )?\(.*\)\s*$/.test(l)).join('\n').trim())
    .filter(Boolean)
    .join('\n\n');
}
