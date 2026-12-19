import { isDmSecretsHeading } from '../secrets';
import { plainName } from './check';

// What the dungeon's page says about a room: the list items and paragraphs that name it.
// The DM reads them beside the map at the table; players never get them.

export interface PageLine {
  // The section it is under; '' before the first one
  heading: string;
  text: string;
  // In the DM-only part of the page
  secret: boolean;
}

const ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;
const HEADING = /^#{1,6}\s+(.*)$/;

// Page blocks: a list item with the lines that continue it, or a paragraph
function blocks(body: string): PageLine[] {
  const out: PageLine[] = [];
  let heading = '';
  let secret = false;
  let open: PageLine | null = null;
  for (const line of body.split('\n')) {
    const h = line.match(HEADING);
    if (h) {
      open = null;
      // The page's title is not a section
      if (!line.startsWith('# ')) heading = h[1].trim();
      if (isDmSecretsHeading(line)) secret = true;
      continue;
    }
    if (!line.trim()) {
      open = null;
      continue;
    }
    if (ITEM.test(line) || open === null) {
      open = { heading, text: line.trimEnd(), secret };
      out.push(open);
    } else open.text += `\n${line.trimEnd()}`;
  }
  return out;
}

// A room's name without the article it starts with: the page writes "della Sala dei Registri"
// of the room "La Sala dei Registri"
const ARTICLE = /^(?:the|an?|il|lo|la|i|gli|le|un|una|uno|el|los|las|les|der|die|das|den|dem|des)\s+|^(?:l|un|d|dell|all|nell|sull)['’]\s*/;
export const bare = (name: string) => {
  const plain = plainName(name);
  const short = plain.replace(ARTICLE, '');
  return short || plain;
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (text: string, name: string) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escape(name)}(?:$|[^\\p{L}\\p{N}])`, 'u').test(text);

export function roomLines(body: string, rooms: { id: string; name: string }[], roomId: string): PageLine[] {
  const own = rooms.find(r => r.id === roomId);
  const mine = own ? bare(own.name) : '';
  if (!mine) return [];
  const all = [...new Set(rooms.map(r => bare(r.name)).filter(Boolean))];
  return blocks(body).filter(block => {
    const text = plainName(block.text);
    if (!names(text, mine)) return false;
    // A longer name in the same line takes it
    return !all.some(other => other !== mine && other.length > mine.length && names(other, mine) && names(text, other));
  });
}
