// output/names.md, the stock of names ready to use: a group (## , the DM's words) for each
// people or area, and in it the kinds (### , a file format, in English) with one name a line.
// Pure functions; whatever else the DM writes in the file is kept as it is.

export const NAME_KINDS = ['Women', 'Men', 'Anyone', 'Places', 'Districts', 'Inns and shops'] as const;
export type NameKind = (typeof NAME_KINDS)[number];
export type NameGroup = { title: string; kinds: Partial<Record<NameKind, string[]>> };

export const MAX_NAME = 80;
export const isNameKind = (value: unknown): value is NameKind => NAME_KINDS.includes(value as NameKind);

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
// Two names are the same whatever the capitals, accents and wiki marks, and without the nickname
// after a full name: "Nilde Sardi, detta «Crosta»" is the page "Nilde Sardi". After a first name
// alone the nickname counts: "Nilde, la Zoppa" is not "Nilde, la Muta".
export const nameKey = (name: string) => {
  const whole = fold(name.replace(/\[\[|\]\]|[*_]/g, ''));
  const bare = whole.split(',')[0].replace(/[«"“][^«"“]*$/, '').trim();
  return bare.includes(' ') ? bare : whole;
};

export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
// A name from the AI, made safe for one line of the file. '' when nothing is left.
export const cleanName = (s: string) => {
  const name = oneLine(s.replace(/\[\[|\]\]/g, '')).replace(/^(?:[-*#>]+\s+)+/, '');
  return name.length > MAX_NAME ? '' : name;
};
export const cleanTitle = (s: string) => oneLine(s).replace(/^#+\s*/, '');

type Line = { group: string; kind: NameKind | null; name: string | null };

// "Women ###" is the heading "Women"
export function withoutClosing(title: string): string {
  let end = title.length;
  while (title[end - 1] === '#') end--;
  return end < title.length && (end === 0 || /\s/.test(title[end - 1])) ? title.slice(0, end).trimEnd() : title;
}

// Where each line of the file is, and the name it holds
export function readLines(lines: string[]): Line[] {
  let group = '';
  let kind: NameKind | null = null;
  // Of the first item under a heading: a list inside it is the DM's notes on that name
  let indent: number | null = null;
  let code = false;
  return lines.map((raw, i) => {
    const line = (i ? raw : raw.replace(/^\uFEFF/, '')).trimEnd();
    if (/^\s*(?:```|~~~)/.test(line)) code = !code;
    const heading = code ? null : /^(#{1,6})(?:\s+(\S.*))?$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const title = withoutClosing(heading[2] ?? '');
      if (level <= 2) group = level === 2 ? title : '';
      kind = level === 3 ? (NAME_KINDS.find(k => fold(k) === fold(title)) ?? null) : null;
      indent = null;
      return { group, kind, name: null };
    }
    const item = code || !group || !kind || /^[-*_\s]*$/.test(line) ? null : /^(\s*)(?:[-*+]|\d+[.)])\s+(\S.*)$/.exec(line);
    if (item) indent ??= item[1].length;
    return { group, kind, name: item && item[1].length <= indent! ? item[2] : null };
  });
}

export function parseNames(text: string): NameGroup[] {
  const groups: NameGroup[] = [];
  for (const { group, kind, name } of readLines(text.split(/\r?\n/))) {
    if (!group) continue;
    let found = groups.find(g => g.title === group);
    if (!found) groups.push((found = { title: group, kinds: {} }));
    if (kind && name) (found.kinds[kind] ??= []).push(name);
  }
  return groups;
}

// What to add to a kind: the lines of each item, the first one its "- "
export type NewItems = { title: string; kinds: Partial<Record<NameKind, string[][]>> };

// Adds items at the end of their kind, making the headings that are missing. Never removes or
// moves a line. `start`: the title of a new file.
export function addItems(text: string, start: string, groups: NewItems[]): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = (text.trim() ? text.trimEnd() : start).split(/\r?\n/);
  for (const g of groups) {
    const full = cleanTitle(g.title);
    if (!full) continue;
    const title = readLines(lines).some(l => fold(l.group) === fold(full)) ? full : full.slice(0, MAX_NAME).trim();
    for (const kind of NAME_KINDS) {
      const items = (g.kinds[kind] ?? []).flat();
      if (!items.length) continue;
      const at = readLines(lines);
      const inKind = at.findLastIndex(l => fold(l.group) === fold(title) && l.kind === kind);
      const inGroup = at.findLastIndex(l => l.group !== '' && fold(l.group) === fold(title));
      const after = (i: number) => {
        while (i > 0 && !lines[i].trim()) i--;
        return i + 1;
      };
      if (inKind !== -1) {
        const end = after(inKind);
        const heading = at.findLastIndex((l, i) => i < end && l.name === null && /^#/.test(lines[i]));
        // As far in as the DM's own list, or what is under an item would be read as another one
        const first = at.findIndex((l, i) => i > heading && i < end && l.name !== null);
        const indent = first === -1 ? '' : /^\s*/.exec(lines[first])![0];
        lines.splice(end, 0, ...(heading === end - 1 ? [''] : []), ...items.map(line => indent + line));
      }
      else if (inGroup !== -1) lines.splice(after(inGroup), 0, '', `### ${kind}`, '', ...items);
      else lines.push('', `## ${title}`, '', `### ${kind}`, '', ...items);
    }
  }
  return lines.join(eol) + eol;
}

// Adds names, leaving out those the file already has
export function addNames(text: string, groups: NameGroup[]): { text: string; added: number } {
  const has = new Set(readLines(text.split(/\r?\n/)).flatMap(l => (l.name ? [nameKey(l.name)] : [])));
  let added = 0;
  const fresh = groups.filter(g => cleanTitle(g.title)).map(g => ({
    title: g.title,
    kinds: Object.fromEntries(NAME_KINDS.map(kind => [kind, (g.kinds[kind] ?? []).map(cleanName).filter(name => {
      const key = nameKey(name);
      if (!key || has.has(key)) return false;
      has.add(key);
      added++;
      return true;
    }).map(name => [`- ${name}`])])),
  }));
  return { text: addItems(text, '# Names', fresh), added };
}
