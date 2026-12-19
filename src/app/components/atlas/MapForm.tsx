'use client';

import { FormEvent, useState } from 'react';
import type { EntitySummary } from '../../utils/search';
import { IMAGE_TYPES } from './api';
import { placesIn, slugOf } from './geometry';
import { useT } from '../../i18n/lang';

interface MapFormProps {
  entities: EntitySummary[];
  initial?: { name: string; place: string | null };
  // A new map needs its picture
  withFile: boolean;
  busy: boolean;
  submitLabel: string;
  onSubmit: (name: string, place: string | null, file: File | null) => void;
  // A second way to go on
  other?: { label: string; onSubmit: (name: string, place: string | null) => void };
  onCancel?: () => void;
}

// A map's name and the place it shows
export default function MapForm({ entities, initial, withFile, busy, submitLabel, onSubmit, other, onCancel }: MapFormProps) {
  const t = useT();
  const [name, setName] = useState(initial?.name ?? '');
  const [place, setPlace] = useState(initial?.place ?? '');
  const [file, setFile] = useState<File | null>(null);
  const places = placesIn(entities);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(name, place || null, file);
  };
  return (
    <form className="atlas-form" onSubmit={submit}>
      {withFile && (
        <label>
          {t('Picture (PNG, JPEG or WebP, up to 30 MB)')}
          <input type="file" accept={IMAGE_TYPES} onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </label>
      )}
      <label>
        {t('Name')}
        <input value={name} maxLength={100} onChange={e => setName(e.target.value)} />
      </label>
      <label>
        {t('It is the map of')}
        <select
          value={place}
          onChange={e => {
            setPlace(e.target.value);
            const title = places.find(p => slugOf(p.relativePath) === e.target.value)?.title;
            if (title && !name.trim()) setName(title);
          }}
        >
          <option value="">{t('The whole world')}</option>
          {place && !places.some(p => slugOf(p.relativePath) === place) && <option value={place}>{place}</option>}
          {places.map(p => <option key={p.relativePath} value={slugOf(p.relativePath)}>{p.title}</option>)}
        </select>
      </label>
      <div className="atlas-actions">
        <button type="submit" disabled={busy || !name.trim() || (withFile && !file)}>{t(submitLabel)}</button>
        {other && <button type="button" className="secondary" disabled={busy || !name.trim()} onClick={() => other.onSubmit(name, place || null)}>{t(other.label)}</button>}
        {onCancel && <button type="button" className="secondary" onClick={onCancel}>{t('Cancel')}</button>}
      </div>
    </form>
  );
}
