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
  return (
    <div className="stat-block" lang="en">
      {text.split(/\n\s*\n/).map((block, i) => {
        const lines = block.split('\n').filter(l => l.trim());
        if (!lines.length) return null;
        const heading = /^(#{1,6})\s+(.*)$/.exec(lines[0]);
        if (heading && lines.length === 1) return <h3 key={i}>{inline(heading[2])}</h3>;
        if (lines.every(l => l.trim().startsWith('|'))) {
          const [head, ...rest] = lines;
          return (
            <div key={i} className="stat-table">
              <table>
                <thead><tr>{cells(head).map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
                <tbody>{rest.filter(l => !/^[\s|:-]+$/.test(l)).map((l, r) => <tr key={r}>{cells(l).map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
        // Some files run three facts together on a line: each on its own is easier to find
        const facts = lines.join(' ').split(/\s*(?=\*\*(?:Senses|Languages|CR)\*\*)/).filter(Boolean);
        return facts.map((fact, j) => <p key={`${i}-${j}`}>{inline(fact.replace(/^#{1,6}\s+/, ''))}</p>);
      })}
    </div>
  );
}
