'use client';

import { useEffect, useState } from 'react';
import { useT } from '../../i18n/lang';
import MonsterSheet from '../table/MonsterSheet';
import MonstersPanel, { nowKept, type OpenMonster } from '../table/MonstersPanel';
import { MonstersStock } from './Stock';

// Under the choice of the rules: the same search as at the table, to prepare the monsters of
// this world, and their file to correct by hand
export default function MonstersSection({ stamp }: { stamp: number }) {
  const t = useT();
  const [open, setOpen] = useState<OpenMonster | null>(null);
  const [kept, setKept] = useState(0);
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <section className="names-stock" aria-label={t('Monsters')}>
      <h3>{t('Monsters')}</h3>
      <p className="atlas-hint">{t('Open a monster of the SRD and adapt it: you will find it at the table, with the same numbers and the looks of this world.')}</p>
      {open && <MonsterSheet key={`${open.name} ${open.own?.name ?? ''}`} open={open} onClose={() => setOpen(null)} onKept={monster => {
        setOpen(m => nowKept(m, monster));
        setKept(n => n + 1);
      }} />}
      <div hidden={open !== null}>
        <MonstersPanel onOpen={setOpen} stamp={stamp + kept + saved} />
      </div>
      <MonstersStock aiAvailable={false} approvals={kept} onSaved={() => setSaved(n => n + 1)} />
    </section>
  );
}
