'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { inside } from '../../utils/city/geometry';
import { buildInterior } from '../../utils/interior/build';
import { AROUND, drawInterior, floorFrames, INTERIOR_HEIGHT, INTERIOR_WIDTH, roomBoxes } from '../../utils/interior/draw';
import { InteriorPlan, LEVEL_NAMES } from '../../utils/interior/plan';
import { findRoom, moveRoom } from './interior-edit';
import { fitWidth } from './geometry';
import { fixedLabel, labelStyle, pinLabel, placeLabels } from './labels';
import Leads from './Leads';
import { placeNames } from './names';
import { useT } from '../../i18n/lang';

interface InteriorMapProps {
  plan: InteriorPlan;
  // The floor on screen
  floor: string;
  // A room by id
  selected: string | null;
  titleOf: (page: string) => string;
  isHidden: (page: string) => boolean;
  // What players get: nothing to move
  readOnly: boolean;
  onFloor: (id: string) => void;
  onSelect: (key: string | null) => void;
  onChange: (next: InteriorPlan) => void;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };

// One floor of the building, built again at every change, with a handle on each room. The
// picture is the whole building: the floor on screen is cut out of it, with what is around it.
export default function InteriorMap({ plan, floor, selected, titleOf, isHidden, readOnly, onFloor, onSelect, onChange }: InteriorMapProps) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; id: string; moved: boolean } | null>(null);
  const [moving, setMoving] = useState<InteriorPlan | null>(null);
  const p = moving ?? plan;
  const built = useMemo(() => buildInterior(p), [p]);
  // Only numbers and the app's own drawings: no text of the wiki or of the AI gets in here
  const picture = useMemo(() => ({ __html: drawInterior(p, { paper: !moving, floors: built }) }), [p, moving, built]);
  const frames = floorFrames(p);
  const frame = frames.find(f => f.id === floor) ?? frames.find(f => p.floors.find(q => q.id === f.id)?.level === 'ground') ?? frames[0];
  const shown = p.floors.find(f => f.id === frame?.id);
  // What is on screen, in percent of the picture: the floor and what is around it
  const [ax, ay] = [(AROUND / INTERIOR_WIDTH) * 100, (AROUND / INTERIOR_HEIGHT) * 100];
  const view = frame ? { x: frame.x - ax, y: frame.y - ay, w: frame.w + 2 * ax, h: frame.h + 2 * ay } : { x: 0, y: 0, w: 100, h: 100 };
  // A point of the floor, in percent of it, to percent of the screen
  const onView = ([x, y]: [number, number]): [number, number] => (frame ? [((frame.x + (x / 100) * frame.w - view.x) / view.w) * 100, ((frame.y + (y / 100) * frame.h - view.y) / view.h) * 100] : [x, y]);

  useEffect(() => {
    const el = boxRef.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.offsetWidth, h: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Moved by how far the mouse went from where the room was
  const moved = (e: React.PointerEvent): InteriorPlan | null => {
    const d = drag.current;
    if (!d) return null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) d.moved = true;
    const from = findRoom(plan, d.id);
    if (!d.moved || !from) return null;
    const r = frameRef.current!.getBoundingClientRect();
    return moveRoom(plan, d.id, [from.x + ((e.clientX - d.x) / r.width) * 100 * (view.w / (frame?.w ?? 100)), from.y + ((e.clientY - d.y) / r.height) * 100 * (view.h / (frame?.h ?? 100))]);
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
      const from = findRoom(plan, id);
      if (!by || !from || readOnly || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      onChange(moveRoom(plan, id, [from.x + by[0], from.y + by[1]]));
    },
  });

  // The floor fills the box; the whole picture is as much larger
  const [vw, vh] = [(view.w / 100) * INTERIOR_WIDTH, (view.h / 100) * INTERIOR_HEIGHT];
  const width = fitWidth({ w: box.w - 32, h: box.h - 64 }, { w: vw, h: vh });
  const height = (width * vh) / vw;
  const whole = (width * 100) / view.w;
  const boxes = roomBoxes(p, built);
  const rooms = (shown?.rooms ?? []).flatMap(r => {
    const b = boxes.get(r.id);
    if (!b) return [];
    const onScreen = { x: ((b.x - view.x) / view.w) * 100, y: ((b.y - view.y) / view.h) * 100, w: (b.w / view.w) * 100, h: (b.h / view.h) * 100 };
    return [{ ...r, box: onScreen, pin: onView([r.x, r.y]), text: `${r.name}${r.guess && !readOnly ? ' ?' : ''}` }];
  });
  const names = placeNames(rooms.filter(r => r.name && !r.page).map(r => ({ id: r.id, name: r.text, box: r.box })), { w: width, h: height });
  const pinText = (r: (typeof rooms)[number]) => `${titleOf(r.page!)}${r.guess && !readOnly ? ' ?' : ''}`;
  const pins = rooms.filter(r => r.page).map(r => ({ id: r.id, x: r.pin[0], y: r.pin[1], text: pinText(r) }));
  const placed = placeLabels([...[...names].map(([id, n]) => fixedLabel(id, n, n.width, n.height)), ...pins.map(q => pinLabel(q.id, q, q.text, true, width))], { w: width, h: height });
  // A click anywhere in a room chooses it
  const roomAt = (e: React.PointerEvent): string | null => {
    const floor = built.find(f => f.id === frame?.id);
    if (!floor || !frame) return null;
    const r = frameRef.current!.getBoundingClientRect();
    const [x, y] = [((e.clientX - r.left) / r.width) * view.w + view.x, ((e.clientY - r.top) / r.height) * view.h + view.y];
    const [xs, ys] = [floor.outline.map(q => q[0]), floor.outline.map(q => q[1])];
    const to = (n: number, start: number, size: number, all: number[]) => Math.min(...all) + ((n - start) / size) * (Math.max(...all) - Math.min(...all));
    return floor.rooms.find(q => q.merged === null && inside([to(x, frame.x, frame.w, xs), to(y, frame.y, frame.h, ys)], q.poly))?.id ?? null;
  };

  return (
    <div className="interior-view">
      <div className="atlas-actions interior-floors" role="tablist" aria-label={t('Floors')}>
        {p.floors.map(f => (
          <button key={f.id} type="button" role="tab" className="secondary" aria-selected={f.id === frame?.id} disabled={!frames.some(q => q.id === f.id)} onClick={() => onFloor(f.id)}>
            {t(LEVEL_NAMES[f.level])}{f.secret ? ` ${t('(secret)')}` : ''}
          </button>
        ))}
      </div>
      <div ref={boxRef} className="atlas-map land-box" onPointerDown={e => onSelect(roomAt(e))}>
        {frame && shown && (
          <div ref={frameRef} className="land-sheet interior-sheet" style={{ width, height }}>
            <div
              className="land-picture interior-picture"
              style={{ width: whole, height: (whole * INTERIOR_HEIGHT) / INTERIOR_WIDTH, left: -(whole * view.x) / 100, top: -((whole * INTERIOR_HEIGHT) / INTERIOR_WIDTH) * (view.y / 100) }}
              dangerouslySetInnerHTML={picture}
            />
            <Leads places={pins} placed={placed} sheet={{ w: width, h: height }} />
            {rooms.map(r =>
              r.page ? (
                <button
                  key={r.id}
                  type="button"
                  className={`atlas-pin above${isHidden(r.page) ? ' hidden-pin' : ''}${r.id === selected ? ' selected' : ''}`}
                  style={{ left: `${r.pin[0]}%`, top: `${r.pin[1]}%`, ...labelStyle(placed.get(r.id)) }}
                  aria-pressed={r.id === selected}
                  title={isHidden(r.page) ? t('Hidden from players') : undefined}
                  {...handle(r.id)}
                >
                  <i aria-hidden="true" />
                  <span>{pinText(r)}</span>
                </button>
              ) : (r.name || !readOnly) && (
                <button
                  key={r.id}
                  type="button"
                  className={`city-label room dungeon-room${r.name ? ' on-wall' : ''}${r.known ? ' known' : ''}${r.secret ? ' secret' : ''}${r.id === selected ? ' selected' : ''}${r.name ? '' : ' nameless'}`}
                  style={{ left: `${names.get(r.id)?.x ?? r.box.x}%`, top: `${names.get(r.id)?.y ?? r.box.y}%`, width: names.get(r.id)?.width }}
                  aria-pressed={r.id === selected}
                  aria-label={r.name || t('Room with no name: {kind}', { kind: t(r.kind.replace('-', ' ')) })}
                  title={readOnly ? undefined : r.secret ? t('Secret: players don’t see this room') : r.known ? t('Known to players') : t('Only you see this name')}
                  {...handle(r.id)}
                >
                  {r.name ? r.text : <span>{r.kind.replace('-', ' ')}{r.guess ? ' ?' : ''}</span>}
                </button>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
