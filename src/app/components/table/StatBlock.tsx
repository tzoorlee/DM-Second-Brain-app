import React from 'react';

// A stat block of the SRD: the little Markdown its files use, which is not the wiki's (tables,
// bold italics), so that what the DM reads is the source's own text.

const TOKEN = /(\*\*\*[^*]+\*\*\*)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)/g;

function inline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const [token, both, bold] = m;
    nodes.push(both ? <strong key={m.index}><em>{both.slice(3, -3)}</em></strong> : bold ? <strong key={m.index}>{bold.slice(2, -2)}</strong> : <em key={m.index}>{token.slice(1, -1)}</em>);
    last = m.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

export default function StatBlock({ text }: { text: string }) {
  // The variants of some blocks are in a quote; the rows of a table stay together, and every other
  // line is on its own, as the levels of a caster's spells are written
  const parts: string[][] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*(?:>\s?)+/, '').trim();
    const last = parts.at(-1);
    if (line.startsWith('|') && last?.at(-1)?.startsWith('|')) last.push(line);
    else parts.push([line]);
  }
  return (
    <div className="stat-block" lang="en">
      {parts.map((lines, i) => {
        const [line] = lines;
        if (!line) return null;
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        if (heading) return <h3 key={i}>{inline(heading[1])}</h3>;
        if (line.startsWith('|')) {
          return (
            <div key={i} className="stat-table">
              <table>
                <thead><tr>{cells(line).map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
                <tbody>{lines.slice(1).filter(l => !/^[\s|:-]+$/.test(l)).map((l, r) => <tr key={r}>{cells(l).map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
        // Some files run three facts together on a line: each on its own is easier to find
        return line.split(/\s*(?=\*\*(?:Senses|Languages|CR)\*\*)/).filter(Boolean).map((fact, j) => <p key={`${i}-${j}`}>{inline(fact)}</p>);
      })}
    </div>
  );
}
