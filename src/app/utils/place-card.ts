import { isDmSecretsHeading, splitDmSecrets } from './secrets';

// What the Atlas shows beside the map, cut from a wiki page. No Node imports here, so
// client components can use it too.

export interface CardSection {
  heading: string;
  text: string;
  secret: boolean;
}

// The headings of the template's place pages that help to tell a place
const CARD_HEADINGS = ['Current State', 'Notable Features', 'Notable Places', 'Cities and Places', 'People', 'Resident NPCs', 'Inhabitants'];
const CHRONOLOGY = 'History / Chronology';

// "- (nobody yet)" alone is a template placeholder
const isEmpty = (text: string) => !text || /^[-*] \([^\n]*\)$/.test(text);

function sections(text: string): { heading: string; text: string }[] {
  return text.replace(/\r\n/g, '\n').split(/^(?=## )/m).filter(part => part.startsWith('## ')).map(part => {
    const [first, ...rest] = part.split('\n');
    return { heading: first.slice(3).trim(), text: rest.join('\n').trim() };
  });
}

// Empty when the page has other headings: then the whole page is the card
export function cardSections(body: string): CardSection[] {
  const { publicBody, dmBody } = splitDmSecrets(body.replace(/\r\n/g, '\n'));
  const kept = sections(publicBody)
    .filter(s => CARD_HEADINGS.includes(s.heading) && !isEmpty(s.text))
    .map(s => ({ ...s, secret: false }));
  if (!kept.length) return [];
  const [first, ...rest] = dmBody.split('\n');
  const text = rest.join('\n').trim();
  // The DM-only section runs to the end of the page, later headings included
  return isDmSecretsHeading(first) && !isEmpty(text) ? [...kept, { heading: first.slice(2).trim(), text, secret: true }] : kept;
}

const sessionOf = (text: string) => Number(/\bsess[a-z]*[ -]?(\d+)/i.exec(text)?.[1] ?? 0);

// The latest thing that happened: from a page's chronology, one bullet per event, or from a
// history page, one "## [date | session-NN]" per event. Markdown, or null.
export function latestEvent(text: string): string | null {
  const all = sections(text);
  const chronology = all.find(s => s.heading === CHRONOLOGY);
  const events = chronology
    ? chronology.text.split(/^(?=[-*] )/m).map(e => e.replace(/\n#{3,} [\s\S]*/, '').trim()).filter(e => /^[-*] /.test(e) && !isEmpty(e))
        .map(e => ({ when: e, text: e.slice(2).replace(/\n\s+/g, '\n') }))
    : all.filter(s => /^\[.*\]/.test(s.heading) && !isEmpty(s.text))
        .map(s => ({ when: s.heading, text: `**${s.heading.replace(/^\[(.*?)\]/, '$1')}**\n${s.text}` }));
  if (!events.length) return null;
  return events.reduce((best, e) => (sessionOf(e.when) >= sessionOf(best.when) ? e : best)).text;
}
