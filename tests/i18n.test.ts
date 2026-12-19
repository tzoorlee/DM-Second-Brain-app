import { CONTINUE_MESSAGE, PROCEED_MESSAGE } from '../src/app/utils/ingest-prompts';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { IT } from '../src/app/i18n/it';
import { MESSAGES } from '../src/app/i18n/it-messages';
import { appNote, sentText, sourceTitle } from '../src/app/i18n/source-title';
import { langOf, PLACE, translate } from '../src/app/i18n/translate';

const SRC = path.join(__dirname, '../src/app');
const files = (end: string) =>
  fs.readdirSync(SRC, { recursive: true }).map(String).filter(f => f.endsWith(end) && !f.startsWith('i18n/it')).map(f => ({
    f, source: ts.createSourceFile(f, fs.readFileSync(path.join(SRC, f), 'utf-8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS),
  }));
const walk = (node: ts.Node, visit: (n: ts.Node) => void) => { visit(node); ts.forEachChild(node, n => walk(n, visit)); };
const places = (text: string) => [...text.matchAll(PLACE)].map(m => m[0]).sort();
const ALL = { ...IT, ...MESSAGES };
const it_ = (text: string, values?: Record<string, string | number>) => translate('it', text, values);

// The texts written in a call of t, t.n or t.x
function keysOf(node: ts.Expression): string[] {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...keysOf(node.whenTrue), ...keysOf(node.whenFalse)];
  return ts.isParenthesizedExpression(node) ? keysOf(node.expression) : [];
}
const calls = (source: ts.SourceFile) => {
  const keys: string[] = [];
  walk(source, n => {
    if (!ts.isCallExpression(n)) return;
    const called = n.expression.getText();
    if (called === 't' || called === 't.x') keys.push(...keysOf(n.arguments[0]));
    if (called === 't.n') keys.push(...keysOf(n.arguments[1]), ...keysOf(n.arguments[2]));
  });
  return keys;
};

describe('the language', () => {
  it('is the one chosen, or else the browser’s first', () => {
    expect(langOf('en', 'it-IT')).toBe('en');
    expect(langOf('it', 'en')).toBe('it');
    expect(langOf(undefined, 'it-IT,it;q=0.9,en;q=0.8')).toBe('it');
    expect(langOf(undefined, 'en-US,it;q=0.5')).toBe('en');
    expect(langOf('xx', null)).toBe('en');
  });
});

describe('translate', () => {
  it('fills the values, and leaves braces written by the DM alone', () => {
    expect(translate('en', 'Open {name}', { name: 'The {title} inn' })).toBe('Open The {title} inn');
    expect(it_('Open {name}', { name: 'The {name} inn' })).toBe('Apri The {name} inn');
  });
  it('never shows the note of a key', () => {
    expect(translate('en', 'secret##f')).toBe('secret');
    expect(it_('secret##f')).toBe('segreta');
  });
  it('says in English what has no translation', () => {
    expect(it_('Something the DM wrote')).toBe('Something the DM wrote');
    expect(it_('constructor')).toBe('constructor');
  });
  it('recognises a message with its values in it', () => {
    expect(it_('There is no world "valdombra".')).toBe('Non c’è nessun mondo «valdombra».');
    expect(it_('Level 2')).toBe('Livello 2');
    expect(it_('raw/interludes/x.md can\'t be ingested: add date_in_world to its frontmatter.')).toBe('Non si può fare l’ingest di raw/interludes/x.md: aggiungi date_in_world al suo frontmatter.');
    expect(it_('Request failed (500).')).toBe('Richiesta non riuscita (500).');
    expect(it_('The burning (after session 3) is not in the wiki yet.')).toBe('The burning (dopo la sessione 3): non è ancora nella wiki.');
  });
  it('keeps the heading a message quotes', () => {
    const message = '"## Segreti" marks DM-only text: the heading must be exactly "## Secrets (DM only)", or the app can\'t hide it from players.';
    expect(translate('en', message)).toBe(message);
    expect(it_(message)).toBe('«## Segreti» segna testo solo per il DM: il titolo deve essere esattamente «## Secrets (DM only)», o l’app non può nasconderlo ai giocatori.');
  });
  it('translates the words of the app in a message, never the names the DM gave', () => {
    expect(it_('There is no world "library".')).toBe('Non c’è nessun mondo «library».');
    expect(it_('castle: not in the wiki')).toBe('castle: non è nella wiki');
    expect(it_('ruined-pans: too many areas')).toBe('saline in rovina: troppe aree');
    expect(it_('Session 4 is not in the wiki yet.')).toBe('Sessione 4: non è ancora nella wiki.');
    expect(it_('Status: alive → dead')).toBe('Stato: in vita → morto');
    expect(it_('That dungeon is not valid: an id twice, r4: wrong levels.')).toBe('Quel dungeon non è valido: un id due volte, r4: livelli sbagliati.');
  });
  it('leaves a message in English as it is', () => {
    expect(translate('en', 'There is no world "{x}".')).toBe('There is no world "{x}".');
  });
});

describe('sourceTitle', () => {
  it('translates only the titles the app makes', () => {
    expect(sourceTitle(it_, 'Session 12')).toBe('Sessione 12');
    expect(sourceTitle(it_, 'News from Valdombra (1)')).toBe('Novità da Valdombra (1)');
    expect(sourceTitle(it_, 'Facts from Le brume (2)')).toBe('Fatti da Le brume (2)');
    expect(sourceTitle(it_, 'Initial design')).toBe('Design iniziale');
    expect(sourceTitle(it_, 'There is no hope (after session 3)')).toBe('There is no hope (dopo la sessione 3)');
    expect(sourceTitle(it_, 'There is no hope.')).toBe('There is no hope.');
  });
});

it('appNote translates only what the app wrote in a history', () => {
  expect(appNote(it_, 'Back to v2')).toBe('Ritorno alla v2');
  expect(appNote(it_, 'From the world Cellar')).toBe('Dal mondo Cellar');
  expect(appNote(it_, 'The tower burns')).toBe('The tower burns');
});

it('sentText translates only the messages the app sends for the DM', () => {
  expect(sentText(it_, PROCEED_MESSAGE)).toBe('Procedi: fai adesso tutte le modifiche, poi concludi.');
  expect(sentText(it_, CONTINUE_MESSAGE)).toBe('Continua da dove eri rimasto.');
  expect(sentText(it_, `Kitchen\n\n${PROCEED_MESSAGE}`)).toBe('Kitchen\n\nProcedi: fai adesso tutte le modifiche, poi concludi.');
  expect(sentText(it_, 'Kitchen')).toBe('Kitchen');
});

describe('the dictionary', () => {
  it('has every text of the pages', () => {
    const missing = files('.tsx').flatMap(({ f, source }) => calls(source).filter(k => !(k in ALL)).map(k => `${f}: ${k}`));
    expect(missing).toEqual([]);
  });
  it('keeps the values of each text', () => {
    expect(Object.entries(ALL).filter(([en, italian]) => places(en).join() !== places(italian).join())).toEqual([]);
  });
  it('has no text that nothing says any more', () => {
    const said = new Set<string>();
    for (const { source } of [...files('.tsx'), ...files('.ts')]) {
      walk(source, n => {
        if (ts.isStringLiteralLike(n)) for (const k of [n.text, n.text.replace(/[-_]/g, ' ')]) said.add(k.toLowerCase());
        if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name)) said.add(n.name.text.toLowerCase().replace(/_/g, ' '));
      });
    }
    // States of the wiki's pages: the template's words, which the app never writes itself
    const STATES = ['pending', 'cleared', 'disbanded', 'forgotten', 'extinct', 'lost', 'partly-revealed', 'complete', 'completed', 'failed', 'abandoned', 'resolved', 'alive', 'dead', 'missing', 'inactive', 'destroyed', 'retired', 'planned', 'ongoing', 'hidden', 'region history', 'city history', 'faction history'];
    expect(Object.keys(IT).map(k => k.replace('##detail', '')).filter(k => !said.has(k.toLowerCase()) && !STATES.includes(k))).toEqual([]);
  });
  it('has every text of the pages, also those out of t', () => {
    const bare: string[] = [];
    for (const { f, source } of files('.tsx')) {
      walk(source, n => { if (ts.isJsxText(n) && /[A-Za-z]{2}/.test(n.text) && !/^(code|pre|kbd)$/.test(ts.isJsxElement(n.parent) ? n.parent.openingElement.tagName.getText() : '')) bare.push(`${f}: ${n.text.trim()}`); });
      walk(source, n => {
        if (ts.isJsxAttribute(n) && /^(title|placeholder|aria-label|alt|label)$/.test(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer) && /[A-Za-z]{2}/.test(n.initializer.text)) bare.push(`${f}: ${n.initializer.text}`);
      });
    }
    // Names of files and dates, the same in every language
    expect(bare.filter(b => !/: (session-14|812|1492-Flamerule-03|pg_known: false|raw\/srd\/)$/.test(b))).toEqual([]);
  });
});

describe('what the server says', () => {
  // Every message thrown, or answered as an error, with something in place of its values
  const ERRORS = /^(CampaignError|VaultUnavailableError|StudioError)$/;
  const sample = (n: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(n)) return [n.text];
    if (ts.isTemplateExpression(n)) return [n.head.text + n.templateSpans.map((s, i) => `X${i}${s.literal.text}`).join('')];
    if (ts.isConditionalExpression(n)) return [...sample(n.whenTrue), ...sample(n.whenFalse)];
    if (ts.isBinaryExpression(n)) return sample(n.right);
    return [];
  };
  const said = files('.ts').flatMap(({ f, source }) => {
    const out: string[] = [];
    walk(source, n => {
      if (ts.isNewExpression(n) && ERRORS.test(n.expression.getText()) && n.arguments?.[0]) out.push(...sample(n.arguments[0]));
      if (f.startsWith('components/') && ts.isNewExpression(n) && n.expression.getText() === 'Error' && n.arguments?.[0]) out.push(...sample(n.arguments[0]));
      if (ts.isPropertyAssignment(n) && n.name.getText() === 'error') out.push(...sample(n.initializer));
      if (ts.isPropertyAssignment(n) && /^(message|warning|note|notice|reason|notBuilding|notDungeon|problem)$/.test(n.name.getText())) out.push(...sample(n.initializer).filter(t => / /.test(t)));
      if (ts.isCallExpression(n) && /^(dropped|problems|notes|out)\.push$/.test(n.expression.getText())) out.push(...n.arguments.flatMap(sample).filter(t => /[a-z] [a-z]/.test(t) && !/[<{]/.test(t)));
    });
    return out.filter(Boolean).map(t => ({ f, t }));
  });
  it('is found in the code', () => expect(said.length).toBeGreaterThan(200));
  // Made of words that have their own sentences, each in the dictionary
  const WHOLE = ['Give the X0 a name.', 'X0 that makes no sense', 'X0 X1'];
  it('has its Italian', () => {
    expect(said.filter(({ t }) => it_(t) === t && !WHOLE.includes(t)).map(({ f, t }) => `${f}: ${t}`)).toEqual([]);
  });
});

it('neither the AI nor a file is ever told the language of the app', () => {
  const server = files('.ts').filter(({ f }) => f.startsWith('utils/') || f.startsWith('api/'));
  expect(server.length).toBeGreaterThan(50);
  expect(server.filter(({ source }) => /i18n|dm-second-brain-language/.test(source.text)).map(({ f }) => f)).toEqual([]);
});
