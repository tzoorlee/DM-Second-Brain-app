// output/names.md, the stock of names ready to use: a group (## , the DM's words) for each
// people or area, and in it the kinds (### , a file format, in English) with one name a line.
// Pure functions; whatever else the DM writes in the file is kept as it is.

export const NAME_KINDS = ['Women', 'Men', 'Anyone', 'Places', 'Districts', 'Inns and shops'] as const;
export type NameKind = (typeof NAME_KINDS)[number];
export type NameGroup = { title: string; kinds: Partial<Record<NameKind, string[]>> };

export const MAX_NAME = 80;
export const isNameKind = (value: unknown): value is NameKind => NAME_KINDS.includes(value as NameKind);

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
// Two names are the same whatever the capitals and accents, and without what follows a comma:
// "Nilde Sardi, detta «Crosta»" is the page "Nilde Sardi"
export const nameKey = (name: string) => fold(name.split(',')[0]);

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
// A name from the AI, made safe for one line of the file. '' when nothing is left.
export const cleanName = (s: string) => {
  const name = oneLine(s.replace(/\[\[|\]\]/g, '')).replace(/^(?:[-*#>]+\s+)+/, '');
  return name.length > MAX_NAME ? '' : name;
};
export const cleanTitle = (s: string) => oneLine(s).replace(/^#+\s*/, '').slice(0, MAX_NAME);

type Line = { group: string; kind: NameKind | null; name: string | null };

// Where each line of the file is, and the name it holds
function read(lines: string[]): Line[] {
  let group = '';
  let kind: NameKind | null = null;
  return lines.map(line => {
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      if (level <= 2) group = level === 2 ? heading[2] : '';
      kind = level === 3 ? (NAME_KINDS.find(k => fold(k) === fold(heading[2])) ?? null) : null;
      return { group, kind, name: null };
    }
    const name = /^\s*[-*]\s+(.*?)\s*$/.exec(line)?.[1];
    return { group, kind, name: group && kind && name ? name : null };
  });
}

export function parseNames(text: string): NameGroup[] {
  const groups: NameGroup[] = [];
  for (const { group, kind, name } of read(text.split(/\r?\n/))) {
    if (!group) continue;
    let found = groups.find(g => g.title === group);
    if (!found) groups.push((found = { title: group, kinds: {} }));
    if (kind && name) (found.kinds[kind] ??= []).push(name);
  }
  return groups;
}

// Adds names at the end of their kind, making the headings that are missing. Never removes or
// moves a line, and leaves out a name the file already has.
export function addNames(text: string, groups: NameGroup[]): { text: string; added: number } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = (text.trim() ? text.replace(/\s*$/, '') : '# Names').split(/\r?\n/);
  const has = new Set(read(lines).flatMap(l => (l.name ? [nameKey(l.name)] : [])));
  let added = 0;
  for (const g of groups) {
    const title = cleanTitle(g.title);
    if (!title) continue;
    for (const kind of NAME_KINDS) {
      const fresh = (g.kinds[kind] ?? []).map(cleanName).filter(name => {
        const key = nameKey(name);
        if (!key || has.has(key)) return false;
        has.add(key);
        return true;
      });
      if (!fresh.length) continue;
      added += fresh.length;
      const at = read(lines);
      const items = fresh.map(name => `- ${name}`);
      const inKind = at.findLastIndex(l => fold(l.group) === fold(title) && l.kind === kind);
      const inGroup = at.findLastIndex(l => l.group !== '' && fold(l.group) === fold(title));
      const after = (i: number) => {
        while (i > 0 && !lines[i].trim()) i--;
        return i + 1;
      };
      if (inKind !== -1) lines.splice(after(inKind), 0, ...(at[after(inKind) - 1].name === null && /^#/.test(lines[after(inKind) - 1]) ? ['', ...items] : items));
      else if (inGroup !== -1) lines.splice(after(inGroup), 0, '', `### ${kind}`, '', ...items);
      else lines.push('', `## ${title}`, '', `### ${kind}`, '', ...items);
    }
  }
  return { text: lines.join(eol) + eol, added };
}
