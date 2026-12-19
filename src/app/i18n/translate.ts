import { IT } from './it';
import { MESSAGES } from './it-messages';
import { sourceTitle } from './source-title';

// The language of the app, not of the campaign: nothing here is ever written in a file or
// told to the AI. The English text is the key, with {names} where values go. A text used with
// two meanings carries a note after ##, which is never shown: 'Open##status'.

export type Lang = 'en' | 'it';
export type Values = Record<string, string | number>;

export const LANG_COOKIE = 'dm-second-brain-language';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'it', name: 'Italiano' }, { id: 'en', name: 'English' }];

// The DM's choice, or else the browser's first language
export const langOf = (cookie: string | undefined, accept: string | null): Lang =>
  cookie === 'it' || cookie === 'en' ? cookie : /^\s*it\b/i.test(accept ?? '') ? 'it' : 'en';

export const PLACE = /\{(\w+)\}/g;
// Only at the end: a message may quote a heading, as "## Secrets (DM only)"
const withoutNote = (text: string) => text.replace(/##[a-z]+$/, '');
// All at once, so that a value with braces in it is left alone
const fill = (text: string, values: Values) => text.replace(PLACE, (all, name: string) => (name in values ? String(values[name]) : all));

// A message made elsewhere, as the server's errors, comes with its values already in it: it is
// recognised by the text around them, among MESSAGES only. Those with more text of their own are tried first.
const exact = (text: string): string | null => (Object.hasOwn(IT, text) ? IT[text] : Object.hasOwn(MESSAGES, text) ? MESSAGES[text] : null);
// The values that are words or messages of the app. The others are names the DM gave: they stay as they are.
const APP_WORDS = new Set(['reason', 'error', 'problem', 'more', 'kind', 'level', 'theme', 'what', 'phase', 'was', 'now']);
function said(name: string, value: string): string {
  if (name === 'faults') return value.split(', ').map(f => exact(f) ?? recognise(f) ?? f).join(', ');
  if (name === 'title') return sourceTitle((text, values) => translate('it', text, values), value);
  return APP_WORDS.has(name) ? (exact(value) ?? exact(value.replace(/-/g, ' ')) ?? recognise(value) ?? value) : value;
}
interface Template { regex: RegExp; names: string[]; italian: string }
let templates: Template[] | null = null;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function recognise(text: string): string | null {
  templates ??= Object.entries(MESSAGES)
    .filter(([key]) => /\{\w+\}/.test(key) && /[A-Za-z]{2}/.test(key.replace(PLACE, '')))
    .map(([key, italian]) => {
      const english = withoutNote(key);
      const parts = english.split(/\{\w+\}/).map(escape);
      return { regex: new RegExp(`^${parts.join('([^]*?)')}$`), names: [...english.matchAll(PLACE)].map(m => m[1]), italian, size: english.replace(PLACE, '').length };
    })
    .sort((a, b) => b.size - a.size);
  for (const { regex, names, italian } of templates) {
    const found = regex.exec(text);
    if (found) return fill(italian, Object.fromEntries(names.map((n, i) => [n, said(n, found[i + 1])])));
  }
  return null;
}

export function translate(lang: Lang, text: string, values?: Values): string {
  if (lang === 'en') return fill(withoutNote(text), values ?? {});
  const italian = exact(text) ?? (values ? null : recognise(text));
  return fill(italian ?? withoutNote(text), values ?? {});
}
