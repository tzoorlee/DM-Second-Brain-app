'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CITY_HEIGHT, CITY_WIDTH, drawCity } from '../../utils/city/draw';
import type { CityPlan } from '../../utils/city/plan';
import { findItem, moveItem } from './city-edit';
import { districtLabel, labelStyle, pinLabel, placeLabels } from './labels';
import Leads from './Leads';
import { noPage } from './region-edit';
import { placeKey } from '../../utils/region/geography';
import { fitWidth } from './geometry';
import { useT } from '../../i18n/lang';

interface CityMapProps {
  plan: CityPlan;
  // A square, district or gate by id, or a place by page
  selected: string | null;
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  // What players get: nothing to move
  readOnly: boolean;
  onSelect: (key: string | null) => void;
  onChange: (next: CityPlan) => void;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };

// The city, built again at every change, with handles on the points it is built around
export default function CityMap({ plan, selected, titleOf, isHidden, readOnly, onSelect, onChange }: CityMapProps) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; id: string; moved: boolean } | null>(null);
  const [moving, setMoving] = useState<CityPlan | null>(null);
  const p = moving ?? plan;
  // Only numbers and the app's own drawings: no text of the wiki or of the AI gets in here
  const picture = useMemo(() => ({ __html: drawCity(p, { paper: !moving }) }), [p, moving]);

  useEffect(() => {
    const el = boxRef.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.offsetWidth, h: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Moved by how far the mouse went from where the item was
  const moved = (e: React.PointerEvent): CityPlan | null => {
    const d = drag.current;
    if (!d) return null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) d.moved = true;
    const from = findItem(plan, d.id);
    if (!d.moved || !from) return null;
    const r = sheetRef.current!.getBoundingClientRect();
    return moveItem(plan, d.id, from.x + ((e.clientX - d.x) / r.width) * 100, from.y + ((e.clientY - d.y) / r.height) * 100);
  };

  const handle = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      onSelect(id);
      if (e.button !== 0 || readOnly) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY, id, moved: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const next = moved(e);
      if (next) setMoving(next);
    },
    onPointerUp: (e: React.PointerEvent) => {
      const next = moved(e);
      drag.current = null;
      setMoving(null);
      if (next) onChange(next);
    },
    onPointerCancel: () => {
      drag.current = null;
      setMoving(null);
    },
    onClick: () => onSelect(id),
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = ARROWS[e.key];
      const from = findItem(plan, id);
      if (!by || !from || readOnly || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      onChange(moveItem(plan, id, from.x + by[0], from.y + by[1]));
    },
  });

  const width = fitWidth(box, { w: CITY_WIDTH, h: CITY_HEIGHT });
  const height = (width * CITY_HEIGHT) / CITY_WIDTH;
  const guessed = (item: { guess: boolean }) => (item.guess && !readOnly ? ' ?' : '');
  const placeText = (q: CityPlan['places'][number]) => `${q.page ? titleOf(q.page) : noPage(t, q.landmark)}${guessed(q)}`;
  // No name over another: they settle once what moves is let go
  const placed = placeLabels(
    [
      ...plan.districts.filter(d => d.name).map(d => districtLabel(d.id, d, `${d.name}${guessed(d)}`)),
      ...plan.gates.filter(g => g.name).map(g => districtLabel(g.id, g, g.name, true)),
      ...plan.surroundings.flatMap(l => (l.page ? [pinLabel(l.id, l, `${titleOf(l.page)}${guessed(l)}`, true, width)] : [])),
      ...plan.places.map(q => pinLabel(placeKey(q), q, placeText(q), true, width)),
    ],
    { w: width, h: height },
  );
  const pins = [...p.surroundings.filter(l => l.page).map(l => ({ id: l.id, x: l.x, y: l.y })), ...p.places.map(q => ({ id: placeKey(q), x: q.x, y: q.y }))];

  return (
    <div ref={boxRef} className="atlas-map land-box" onPointerDown={() => onSelect(null)}>
      <div ref={sheetRef} className="land-sheet" style={{ width, height }}>
        <div className="land-picture" dangerouslySetInnerHTML={picture} />
        <Leads places={pins} placed={placed} sheet={{ w: width, h: height }} />
        {p.districts.map(d => d.name && (
          <button
            key={d.id}
            type="button"
            className={`city-label${d.known ? ' known' : ''}${d.id === selected ? ' selected' : ''}`}
            style={{ left: `${d.x}%`, top: `${d.y}%`, ...labelStyle(placed.get(d.id)) }}
            aria-pressed={d.id === selected}
            title={readOnly ? undefined : d.known ? t('Known to players') : t('Only you see this name')}
            {...handle(d.id)}
          >
            {d.name}{guessed(d)}
          </button>
        ))}
        {p.gates.filter(g => g.name || !readOnly).map(g => (
          <button
            key={g.id}
            type="button"
            className={`city-label gate${g.known ? ' known' : ''}${g.id === selected ? ' selected' : ''}${g.name ? '' : ' nameless'}`}
            style={{ left: `${g.x}%`, top: `${g.y}%`, ...labelStyle(placed.get(g.id)) }}
            aria-pressed={g.id === selected}
            aria-label={g.name || t('A gate')}
            {...handle(g.id)}
          >
            {g.name}
          </button>
        ))}
        {!readOnly && p.squares.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={`land-handle city-square${s.id === selected ? ' selected' : ''}`}
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
            aria-label={i ? t('Square {n}', { n: i + 1 }) : t('Main square')}
            title={i ? t('A square') : t('The main square: the city grows around it')}
            {...handle(s.id)}
          />
        ))}
        {p.surroundings.map(l => (l.page ? (
          <button
            key={l.id}
            type="button"
            className={`atlas-pin above${isHidden(l.page) ? ' hidden-pin' : ''}${l.id === selected ? ' selected' : ''}`}
            style={{ left: `${l.x}%`, top: `${l.y}%`, ...labelStyle(placed.get(l.id)) }}
            aria-pressed={l.id === selected}
            title={isHidden(l.page) ? t('Hidden from players') : undefined}
            {...handle(l.id)}
          >
            <i aria-hidden="true" />
            <span>{titleOf(l.page)}{guessed(l)}</span>
          </button>
        ) : !readOnly && (
          <button
            key={l.id}
            type="button"
            className={`land-handle city-land${l.id === selected ? ' selected' : ''}`}
            style={{ left: `${l.x}%`, top: `${l.y}%` }}
            aria-label={t(l.kind.replace('-', ' '))}
            title={t(l.kind.replace('-', ' '))}
            {...handle(l.id)}
          />
        )))}
        {p.places.map(q => {
          const key = placeKey(q);
          const hidden = q.page !== null && isHidden(q.page);
          return (
            <button
              key={key}
              type="button"
              className={`atlas-pin above${hidden ? ' hidden-pin' : ''}${key === selected ? ' selected' : ''}`}
              style={{ left: `${q.x}%`, top: `${q.y}%`, ...labelStyle(placed.get(key)) }}
              aria-pressed={key === selected}
              title={hidden ? t('Hidden from players') : undefined}
              {...handle(key)}
            >
              <i aria-hidden="true" />
              <span>{placeText(q)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
