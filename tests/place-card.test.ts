import { beforeEach, describe, expect, it } from 'vitest';
import { GET } from '../src/app/api/entity/route';
import { cardSections, latestEvent } from '../src/app/utils/place-card';
import { getEntity } from '../src/app/utils/search';
import { createMap, updateMap } from '../src/app/utils/atlas';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';
import fs from 'fs';
import path from 'path';

const body = (...headings: string[]) => `# Title\n\n${headings.map(h => `## ${h}\n- about ${h}\n`).join('\n')}`;

describe('cardSections', () => {
  it.each([
    ['city', ['Current State', 'Notable Places', 'Resident NPCs', 'Factions Present', 'Links', 'Secrets (DM only)']],
    ['region', ['Current State', 'Cities and Places', 'Factions Present', 'Links', 'Secrets (DM only)']],
    ['dungeon', ['Current State', 'Notable Features', 'Inhabitants', 'History / Chronology', 'Secrets (DM only)']],
    ['location', ['Current State', 'Notable Features', 'People', 'History / Chronology', 'Secrets (DM only)']],
  ])('cuts the sections of a %s', (_type, headings) => {
    const kept = headings.filter(h => !['Factions Present', 'Links', 'History / Chronology'].includes(h));
    expect(cardSections(body(...headings))).toEqual(kept.map(h => ({ heading: h, text: `- about ${h}`, secret: h.startsWith('Secrets') })));
  });

  it('has no sections for a page with other headings', () => {
    expect(cardSections(body('Stato attuale', 'Aspetto'))).toEqual([]);
    expect(cardSections('Just text')).toEqual([]);
  });

  it('is not a card with the secrets alone: the rest of the page would be lost', () => {
    expect(cardSections(body('Aspetto', 'Segreti (solo DM)'))).toEqual([]);
  });

  it('keeps everything from the DM heading on, under its own name', () => {
    const [, secret] = cardSections(`${body('Current State')}\n## Segreti (solo DM)\n- a\n\n## People\n- hidden one\n`);
    expect(secret).toEqual({ heading: 'Segreti (solo DM)', text: '- a\n\n## People\n- hidden one', secret: true });
  });

  it('drops empty sections and placeholders, and reads CRLF', () => {
    expect(cardSections('## Current State\r\n- a\r\n\r\n## People\r\n- (nessuno)\r\n\r\n## Notable Features\r\n\r\n').map(s => s.heading)).toEqual(['Current State']);
  });
});

describe('latestEvent', () => {
  it('takes the event of the latest session, in any order', () => {
    expect(latestEvent('## History / Chronology\n- 1492 (session 3): three\n- 1492 (session-05): five\n  and more\n- 1492 (session 4): four\n\n## Links\n- (session 9)')).toBe('1492 (session-05): five\nand more');
    expect(latestEvent('## History / Chronology\n- once\n- later')).toBe('later');
    expect(latestEvent('## History / Chronology\n- a (session12)\n- b (session9)')).toBe('a (session12)');
    expect(latestEvent('## History / Chronology\n### Before\n- a\n\n### Now\n- b\n\n### Later')).toBe('b');
    expect(latestEvent('## History / Chronology\n- a (session 2)\n- b (session 2)')).toBe('b (session 2)');
  });

  it('reads a history page', () => {
    expect(latestEvent('# X — History\n\n> Append only: `## [date | session]`.\n\n## [1492-K-10 | session-01]\n- one\n\n## [1492-K-14 | session-04]\n- four\n- again')).toBe('**1492-K-14 | session-04**\n- four\n- again');
  });

  it('finds nothing where there is nothing', () => {
    for (const text of ['', '# X', '## History / Chronology\n- (nessuna)\n', '## History / Chronology\n']) expect(latestEvent(text)).toBeNull();
  });
});

describe('the page behind the card', () => {
  isolateEnv();
  let root: string;
  const city = 'locations/cities/carda.md';
  const history = (known: boolean) =>
    writePage(root, 'locations/cities/carda-history.md', { type: 'city-history', pg_known: known }, '# H\n\n## [1 | session-01]\n- seen\n\n## Secrets (DM only)\n\n## [2 | session-09]\n- hidden');
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, city, { type: 'city', history_page: '[[carda-history]]' }, '# Carda');
  });

  it('reads the history page, and skips a hidden one for players', () => {
    expect(getEntity(city, 'dm')!.lastEvent).toBeNull();
    history(true);
    for (const mode of ['dm', 'player'] as const) expect(getEntity(city, mode)!.lastEvent).toBe('**1 | session-01**\n- seen');
    history(false);
    expect(getEntity(city, 'dm')!.lastEvent).toContain('seen');
    expect(getEntity(city, 'player')!.lastEvent).toBeNull();
  });

  it('never takes an event from the DM-only section', () => {
    writePage(root, 'locations/places/x.md', { type: 'location' }, '# X\n\n## Secrets (DM only)\n\n## History / Chronology\n- hidden (session 1)');
    expect(getEntity('locations/places/x.md', 'dm')!.lastEvent).toBeNull();
  });

  it('answers the map to open, and still answers when the atlas is broken', async () => {
    const get = async (mode: string) => (await GET(new Request(`http://x?${new URLSearchParams({ path: city, mode })}`))).json();
    const id = createMap('City', 'carda', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect([(await get('dm')).map, (await get('player')).map]).toEqual([id, null]);
    updateMap(id, { shown: true });
    expect((await get('player')).map).toBe(id);
    fs.writeFileSync(path.join(root, 'output/maps/atlas.json'), '{');
    expect(await get('dm')).toMatchObject({ title: 'Carda', map: null });
  });
});
