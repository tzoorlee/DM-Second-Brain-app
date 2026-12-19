'use client';

import Link from 'next/link';
import { FURNITURE_IDS, placeSymbol, symbolDefs, TOP_SYMBOL_IDS } from '../../utils/symbols/top';
import { useT } from '../../i18n/lang';

const OUTSIDE = TOP_SYMBOL_IDS.filter(id => !(FURNITURE_IDS as readonly string[]).includes(id) || id === 'well');

// The catalogue of the symbols drawn on city, village and interior maps, to judge them together
export default function Symbols() {
  const t = useT();
  return (
    <main style={{ height: '100%', overflowY: 'auto', padding: '1.5rem max(1.5rem, calc((100% - 1100px) / 2))' }}>
      <p>
        <Link href="/atlas">{t('← Atlas')}</Link>
      </p>
      <h1>{t('Map symbols')}</h1>
      <p>{t('Drawn once, seen from above, and placed on city, village and interior maps wherever they stand.')}</p>
      <svg width="0" height="0" style={{ position: 'absolute' }} dangerouslySetInnerHTML={{ __html: `<defs>${symbolDefs(TOP_SYMBOL_IDS)}</defs>` }} />
      <h2>{t('Buildings and the land')}</h2>
      <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '1rem', listStyle: 'none', padding: 0 }}>
        {OUTSIDE.map(id => (
          <li key={id} style={{ textAlign: 'center' }}>
            <svg viewBox="0 0 120 120" width="120" height="120" style={{ background: '#e6dcc3', borderRadius: 6 }} dangerouslySetInnerHTML={{ __html: placeSymbol(id, [60, 60], 40) }} />
            <div>{t(id.replace('-', ' '))}</div>
          </li>
        ))}
      </ul>
      <h2>{t('Furniture and fittings')}</h2>
      <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '1rem', listStyle: 'none', padding: 0 }}>
        {FURNITURE_IDS.map(id => (
          <li key={id} style={{ textAlign: 'center' }}>
            <svg viewBox="0 0 120 120" width="120" height="120" style={{ background: '#e6dcc3', borderRadius: 6 }} dangerouslySetInnerHTML={{ __html: placeSymbol(id, [60, 60], 40) }} />
            <div>{t(id.replace('-', ' '))}</div>
          </li>
        ))}
      </ul>
    </main>
  );
}
