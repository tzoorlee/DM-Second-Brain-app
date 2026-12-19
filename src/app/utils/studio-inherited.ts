import fs from 'fs';
import path from 'path';
import { getCampaignRoot } from './vault';

// A campaign made from the world of another, before worlds (0.11.0 to 0.33.0). The marker
// tells the Studio to show the "Inherited world" step and where the old history is.
export const INHERITED_FILE = '.dm-second-brain/studio/inherited.json';

export interface Inherited {
  id: string;
  title: string;
}

export function inheritedFrom(): Inherited | null {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), INHERITED_FILE), 'utf-8'));
    return typeof data?.id === 'string' && typeof data?.title === 'string' ? { id: data.id, title: data.title } : null;
  } catch {
    return null;
  }
}

const MAX_CHARS = 3000;

// The inherited history the AI should know: the old index, and the old pages that
// mention the longest words of the message
export function inheritedContext(message: string): string {
  const inherited = inheritedFrom();
  if (!inherited) return '';
  const base = path.join(getCampaignRoot(), 'raw', 'setting', `from-${inherited.id}`);
  if (!fs.existsSync(base)) return '';
  const rel = (p: string) => `raw/setting/from-${inherited.id}/${path.relative(base, p).split(path.sep).join('/')}`;
  const parts: string[] = [];
  const index = path.join(base, 'index.md');
  if (fs.existsSync(index)) parts.push(`### ${rel(index)} (history of "${inherited.title}", unknown to the new players)\n${fs.readFileSync(index, 'utf-8').slice(0, MAX_CHARS)}`);

  const words = message.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3).sort((a, b) => b.length - a.length).slice(0, 3);
  if (!words.length) return parts.join('\n\n');
  const pages = (fs.readdirSync(base, { recursive: true }) as string[])
    .map(f => path.join(base, String(f)))
    .filter(p => p.endsWith('.md') && p !== index && fs.statSync(p).isFile());
  let added = 0;
  for (const page of pages) {
    if (added >= 5) break;
    const text = fs.readFileSync(page, 'utf-8');
    if (!words.some(w => text.toLowerCase().includes(w))) continue;
    parts.push(`### ${rel(page)}\n${text.slice(0, MAX_CHARS)}`);
    added++;
  }
  return parts.join('\n\n');
}
