// output/monsters.md, the monsters the DM made their own: a heading with the name, the SRD
// monster each comes from, and how it is here. The labels are a file format, in English. It holds no
// numbers: they are read from the SRD. Pure functions; whatever else the DM writes is kept as it is.

import { cleanName, withoutClosing } from './names-format';
import { cleanLine, plain } from './people-format';

export interface Monster {
  name: string;
  // The name of its stat block in the SRD
  from: string;
  looks: string;
  behaviour: string;
  trait: string;
}
const LABELS = { from: 'From', looks: 'Looks', behaviour: 'Behaviour', trait: 'Trait' } as const;
type Label = keyof typeof LABELS;
const MAX_LINE = 400;

// One with no `From` has no numbers, so it is not a monster to play yet: left out
export function parseMonsters(text: string): Monster[] {
  const found: Monster[] = [];
  let now: Monster | null = null;
  let code = false;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^\s*(?:```|~~~)/.test(line)) code = !code;
    if (code) continue;
    const heading = /^(#{1,6})(?:\s+(\S.*))?$/.exec(line);
    if (heading) {
      if (heading[1].length > 2) continue;
      const name = heading[1].length === 2 ? plain(withoutClosing(heading[2] ?? '')) : '';
      now = name ? { name, from: '', looks: '', behaviour: '', trait: '' } : null;
      if (now) found.push(now);
      continue;
    }
    const said = /^\s*[-*+]\s+[*_]*(from|looks|behaviou?r|trait)[*_]*\s*:(.*)$/i.exec(line);
    if (!now || !said) continue;
    const label = said[1].toLowerCase().replace('behavior', 'behaviour') as Label;
    if (!now[label]) now[label] = plain(said[2]);
  }
  return found.filter(m => m.from);
}

// Made safe for the file. null when something is missing.
export function cleanMonster(m: Monster): Monster | null {
  const clean = { name: cleanName(plain(m.name)), from: cleanName(m.from), looks: cleanLine(m.looks), behaviour: cleanLine(m.behaviour), trait: cleanLine(m.trait) };
  return Object.values(clean).every(s => s && s.length <= MAX_LINE) ? clean : null;
}

// At the end of the file, which otherwise stays as it is
export function addMonster(text: string, m: Monster): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = [`## ${m.name}`, '', ...(Object.keys(LABELS) as Label[]).map(l => `- ${LABELS[l]}: ${m[l]}`)];
  return [text.trim() ? text.trimEnd() : '# Monsters', '', ...lines, ''].join(eol);
}
