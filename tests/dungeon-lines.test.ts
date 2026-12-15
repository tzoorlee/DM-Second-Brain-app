import { describe, expect, it } from 'vitest';
import { roomLines } from '../src/app/utils/dungeon/lines';

const page = `# La Cripta del Sale

Una cripta scavata nel sale. La Città vecchia è sopra.

## Notable Features
- La **cripta** allagata: acqua salmastra al ginocchio,
  sarcofagi sommersi.
- La Cripta inferiore è asciutta.
- Tra il Pozzo e l'Altare corre un canale.
- L'Atrioventricolare non è una stanza.

## Inhabitants
- [[annegato-del-sale]]: riposa nella cripta.

## Secrets (DM only)
- Sotto il terzo sarcofago della cripta c'è il passaggio.

## History / Chronology
- Session 3: hanno visto la cripta.
`;

const rooms = [
  { id: 'r1', name: 'Cripta' },
  { id: 'r2', name: 'Cripta inferiore' },
  { id: 'r3', name: 'Pozzo' },
  { id: 'r4', name: 'Altare' },
  { id: 'r5', name: 'Atrio' },
  { id: 'r6', name: 'citta' },
  { id: 'r7', name: '' },
];

describe('page lines of a room', () => {
  it('finds a room whatever the case, with its heading and the item continued', () => {
    const lines = roomLines(page, rooms, 'r1');
    expect(lines[0].heading).toBe('');
    expect(lines[1]).toEqual({ heading: 'Notable Features', text: '- La **cripta** allagata: acqua salmastra al ginocchio,\n  sarcofagi sommersi.', secret: false });
    expect(lines.map(l => l.heading)).toEqual(['', 'Notable Features', 'Inhabitants', 'Secrets (DM only)', 'History / Chronology']);
  });

  it('marks what is in the DM-only section, to the end of the page', () => {
    expect(roomLines(page, rooms, 'r1').map(l => l.secret)).toEqual([false, false, false, true, true]);
  });

  it('gives a line to the most specific name in it', () => {
    expect(roomLines(page, rooms, 'r2').map(l => l.text)).toEqual(['- La Cripta inferiore è asciutta.']);
    expect(roomLines(page, rooms, 'r1').some(l => l.text.includes('inferiore'))).toBe(false);
  });

  it('gives a line naming two rooms to both', () => {
    expect(roomLines(page, rooms, 'r3')).toHaveLength(1);
    expect(roomLines(page, rooms, 'r4')).toEqual(roomLines(page, rooms, 'r3'));
  });

  it('matches whole words, with or without accents', () => {
    expect(roomLines(page, rooms, 'r5')).toEqual([]);
    expect(roomLines(page, rooms, 'r6').map(l => l.heading)).toEqual(['']);
  });

  it('finds a room named with its article where the page uses another', () => {
    const body = '## Secrets (DM only)\n- Dietro gli scaffali della Sala dei Registri c\'è una porta.\n- L\'Ossario è allagato.';
    const named = [{ id: 'r1', name: 'La Sala dei Registri' }, { id: 'r2', name: "L'Ossario" }, { id: 'r3', name: 'The Well' }];
    expect(roomLines(body, named, 'r1')).toHaveLength(1);
    expect(roomLines(body, named, 'r2')).toHaveLength(1);
    expect(roomLines('- A well, dry.', named, 'r3')).toHaveLength(1);
  });

  it('finds nothing for a room with no name, or one not in the list', () => {
    expect(roomLines(page, rooms, 'r7')).toEqual([]);
    expect(roomLines(page, rooms, 'r99')).toEqual([]);
  });
});
