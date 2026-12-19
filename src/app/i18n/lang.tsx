'use client';

import React, { createContext, Fragment, useContext } from 'react';
import { Lang, LANG_COOKIE, translate, Values } from './translate';

// What a component says: t('Accept'), t('{n} words', { n }), and t(error) for a message of the
// server. t.n picks between one and many; t.x takes elements among its values.
export interface T {
  (text: string, values?: Values): string;
  n: (n: number, one: string, many: string, values?: Values) => string;
  x: (text: string, values: Record<string, React.ReactNode>) => React.ReactNode;
  num: (n: number) => string;
  lang: Lang;
}

function make(lang: Lang): T {
  const t = (text: string, values?: Values) => translate(lang, text, values);
  return Object.assign(t, {
    lang,
    num: (n: number) => n.toLocaleString(lang),
    n: (n: number, one: string, many: string, values?: Values) => t(n === 1 ? one : many, { n: n.toLocaleString(lang), ...values }),
    x: (text: string, values: Record<string, React.ReactNode>) =>
      t(text, {}).split(/(\{\w+\})/).map((part, i) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1];
        return <Fragment key={i}>{name && name in values ? values[name] : part}</Fragment>;
      }),
  });
}

// Made once, so that they can stand among the dependencies of a hook
const SAID: Record<Lang, T> = { en: make('en'), it: make('it') };
const LangContext = createContext<Lang>('en');

export const LangProvider = ({ lang, children }: { lang: Lang; children: React.ReactNode }) => <LangContext value={lang}>{children}</LangContext>;
export const useT = (): T => SAID[useContext(LangContext)];

export function setLang(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${400 * 24 * 3600}; samesite=lax`;
  window.location.reload();
}
