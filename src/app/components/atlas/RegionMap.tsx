'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { drawRegion, HEIGHT, outlines, WIDTH } from '../../utils/region/draw';
import { Geography, linePoints, placeKey, Point } from '../../utils/region/geography';
import { fitWidth } from './geometry';
import { labelStyle, pinLabel, placeLabels } from './labels';
import Leads from './Leads';
import { insertPoint, moveArea, movePlace, movePoint, noPage, pointsOf, removePoint } from './region-edit';
import { useT } from '../../i18n/lang';

interface RegionMapProps {
  geography: Geography;
  // A place's page, or the id of an area or line
  selected: string | null;
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  // What players get: nothing to move
  readOnly: boolean;
  onSelect: (key: string | null) => void;
  onChange: (next: Geography) => void;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };

// Room around the map for what runs past its edge
const MARGIN = 36;

const path = (points: Point[], closed: boolean) => 'M' + points.map(p => p.join(' ')).join('L') + (closed ? 'Z' : '');

// Points past the edge have their handle just outside it
const shown = (n: number) => `${Math.min(102, Math.max(-2, n))}%`;

// The land, drawn again at every change, with handles to move what is on it
export default function RegionMap({ geography, selected, titleOf, isHidden, readOnly, onSelect, onChange }: RegionMapProps) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; move: (dx: number, dy: number) => Geography; moved: boolean } | null>(null);
  const [moving, setMoving] = useState<Geography | null>(null);
  const g = moving ?? geography;
  // Only numbers and the app's own drawings: no text of the wiki or of the AI gets in here
  const picture = useMemo(() => ({ __html: drawRegion(g, { paper: !moving }) }), [g, moving]);
  const shapes = useMemo(() => outlines(g), [g]);

  useEffect(() => {
    const el = boxRef.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.offsetWidth - 2 * MARGIN, h: el.offsetHeight - 2 * MARGIN }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Everything moves by how far the mouse went, so that points past the edge can move too
  const grab = (e: React.PointerEvent, move: (dx: number, dy: number) => Geography) => {
    if (e.button !== 0 || readOnly) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, move, moved: false };
  };
  const dragged = (e: React.PointerEvent): Geography | null => {
    const d = drag.current;
    if (!d) return null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) d.moved = true;
    const r = sheetRef.current!.getBoundingClientRect();
    return d.moved ? d.move(((e.clientX - d.x) / r.width) * 100, ((e.clientY - d.y) / r.height) * 100) : null;
  };
  const handlers = {
    onPointerMove: (e: React.PointerEvent) => {
      const next = dragged(e);
      if (next) setMoving(next);
    },
    onPointerUp: (e: React.PointerEvent) => {
      const next = dragged(e);
      drag.current = null;
      setMoving(null);
      if (next) onChange(next);
    },
    onPointerCancel: () => {
      drag.current = null;
      setMoving(null);
    },
  };
  const arrows = (move: (dx: number, dy: number) => Geography) => (e: React.KeyboardEvent) => {
    const by = ARROWS[e.key];
    if (!by || readOnly || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    onChange(move(...by));
  };

  const width = fitWidth(box, { w: WIDTH, h: HEIGHT });
  const height = (width * HEIGHT) / WIDTH;
  const textOf = (p: Geography['places'][number]) => `${p.page ? titleOf(p.page) : noPage(t, p.mark)}${p.guess && !readOnly ? ' ?' : ''}`;
  // No name over another: they settle once what moves is let go
  const placed = placeLabels(geography.places.map(p => pinLabel(placeKey(p), p, textOf(p), true, width)), { w: width, h: height });
  const area = g.areas.find(a => a.id === selected);
  const line = g.lines.find(l => l.id === selected);
  const points = selected && !readOnly ? pointsOf(g, selected) : [];
  // Halfway between two points, to add one there: where it goes in the list, and where it is
  const all = line ? linePoints(g, line) : points;
  const halves = readOnly ? [] : all.slice(0, area ? undefined : -1).map((p, i) => {
    const q = all[(i + 1) % all.length];
    return { i: area ? i + 1 : line?.from ? i : i + 1, at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as Point };
  });

  return (
    <div ref={boxRef} className="atlas-map land-box" onPointerDown={() => onSelect(null)}>
      <div ref={sheetRef} className="land-sheet" style={{ width, height }}>
        <div className="land-picture" dangerouslySetInnerHTML={picture} />
        {!readOnly && (
          <svg className="land-shapes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[...g.areas, ...g.lines].map(item => {
              const isArea = 'points' in item;
              return (
                <path
                  key={item.id}
                  d={path(shapes[item.id], isArea)}
                  className={`${isArea ? 'land-area' : 'land-line'}${item.id === selected ? ' selected' : ''}`}
                  onPointerDown={e => {
                    e.stopPropagation();
                    // The first click chooses it, so that a whole sea isn't moved by mistake
                    if (item.id !== selected) onSelect(item.id);
                    else if (isArea) grab(e, (dx, dy) => moveArea(geography, item.id, dx, dy));
                  }}
                  {...handlers}
                />
              );
            })}
            {line && <path d={path(shapes[line.id], false)} className="land-chosen" />}
            {area && <path d={path(shapes[area.id], true)} className="land-chosen" />}
          </svg>
        )}
        <Leads places={g.places.map(p => ({ id: placeKey(p), x: p.x, y: p.y }))} placed={placed} sheet={{ w: width, h: height }} />
        {g.places.map(p => {
          const key = placeKey(p);
          const hidden = p.page !== null && isHidden(p.page);
          const move = (dx: number, dy: number) => {
            const from = geography.places.find(q => placeKey(q) === key)!;
            return movePlace(geography, key, from.x + dx, from.y + dy);
          };
          return (
            <button
              key={key}
              type="button"
              className={`atlas-pin above${hidden ? ' hidden-pin' : ''}${key === selected ? ' selected' : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, ...labelStyle(placed.get(key)) }}
              aria-pressed={key === selected}
              title={hidden ? t('Hidden from players') : undefined}
              onPointerDown={e => {
                e.stopPropagation();
                onSelect(key);
                grab(e, move);
              }}
              {...handlers}
              onClick={() => onSelect(key)}
              onKeyDown={arrows(move)}
            >
              <i aria-hidden="true" />
              <span>{textOf(p)}</span>
            </button>
          );
        })}
        {halves.map(({ i, at }) => (
          <span
            key={`half-${i}`}
            className="land-handle half"
            style={{ left: shown(at[0]), top: shown(at[1]) }}
            title={t('Drag to add a point')}
            onPointerDown={e => grab(e, (dx, dy) => insertPoint(geography, selected!, i, [at[0] + dx, at[1] + dy]))}
            {...handlers}
          />
        ))}
        {points.map(([x, y], i) => {
          const move = (dx: number, dy: number) => {
            const from = pointsOf(geography, selected!)[i];
            return movePoint(geography, selected!, i, [from[0] + dx, from[1] + dy]);
          };
          const drop = () => onChange(removePoint(geography, selected!, i));
          return (
            <button
              key={i}
              type="button"
              className="land-handle"
              style={{ left: shown(x), top: shown(y) }}
              aria-label={t('Point {n}', { n: i + 1 })}
              title={t('Drag to move, double-click to remove')}
              onPointerDown={e => grab(e, move)}
              {...handlers}
              onDoubleClick={drop}
              onKeyDown={e => {
                if (e.key !== 'Delete' && e.key !== 'Backspace') return arrows(move)(e);
                e.preventDefault();
                drop();
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
