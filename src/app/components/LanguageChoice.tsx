'use client';

import { setLang, useT } from '../i18n/lang';
import { LANGS } from '../i18n/translate';

// The language of the app, each in its own name. The campaign keeps the language it is written in.
export default function LanguageChoice() {
  const t = useT();
  return (
    <div className="language-choice" role="group" aria-label={t('Language of the app')}>
      {LANGS.map(({ id, name }) => (
        <button key={id} type="button" lang={id} className="link-button" aria-pressed={t.lang === id} onClick={() => t.lang !== id && setLang(id)}>{name}</button>
      ))}
    </div>
  );
}
