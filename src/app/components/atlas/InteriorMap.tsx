'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { drawInterior, floorFrames, INTERIOR_HEIGHT, INTERIOR_WIDTH } from '../../utils/interior/draw';
import { InteriorPlan, LEVEL_NAMES } from '../../utils/interior/plan';
import { findRoom, moveRoom } from './interior-edit';
import { fitWidth } from './geometry';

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
// picture is the whole building: the floor on screen is cut out of it.
export default function InteriorMap({ plan, floor, selected, titleOf, isHidden, readOnly, onFloor, onSelect, onChange }: InteriorMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; id: string; moved: boolean } | null>(null);
  const [moving, setMoving] = useState<InteriorPlan | null>(null);
  const p = moving ?? plan;
  // Only numbers and the app's own drawings: no text of the wiki or of the AI gets in here
  const picture = useMemo(() => ({ __html: drawInterior(p, { paper: !moving }) }), [p, moving]);
  const frames = floorFrames(p);
  const frame = frames.find(f => f.id === floor) ?? frames.find(f => p.floors.find(q => q.id === f.id)?.level === 'ground') ?? frames[0];
  const shown = p.floors.find(f => f.id === frame?.id);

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
    return moveRoom(plan, d.id, [from.x + ((e.clientX - d.x) / r.width) * 100, from.y + ((e.clientY - d.y) / r.height) * 100]);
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
  const fw = frame ? (frame.w / 100) * INTERIOR_WIDTH : INTERIOR_WIDTH;
  const fh = frame ? (frame.h / 100) * INTERIOR_HEIGHT : INTERIOR_HEIGHT;
  const width = fitWidth({ w: box.w - 32, h: box.h - 64 }, { w: fw, h: fh });
  const whole = frame ? (width * 100) / frame.w : width;

  return (
    <div className="interior-view">
      <div className="atlas-actions interior-floors" role="tablist" aria-label="Floors">
        {p.floors.map(f => (
          <button key={f.id} type="button" role="tab" className="secondary" aria-selected={f.id === frame?.id} disabled={!frames.some(q => q.id === f.id)} onClick={() => onFloor(f.id)}>
            {LEVEL_NAMES[f.level]}{f.secret ? ' (secret)' : ''}
          </button>
        ))}
      </div>
      <div ref={boxRef} className="atlas-map land-box" onPointerDown={() => onSelect(null)}>
        {frame && shown && (
          <div ref={frameRef} className="land-sheet interior-sheet" style={{ width, height: (width * fh) / fw }}>
            <div
              className="land-picture interior-picture"
              style={{ width: whole, height: (whole * INTERIOR_HEIGHT) / INTERIOR_WIDTH, left: -(whole * frame.x) / 100, top: -((whole * INTERIOR_HEIGHT) / INTERIOR_WIDTH) * (frame.y / 100) }}
              dangerouslySetInnerHTML={picture}
            />
            {shown.rooms.map(r =>
              r.page ? (
                <button
                  key={r.id}
                  type="button"
                  className={`atlas-pin above${isHidden(r.page) ? ' hidden-pin' : ''}${r.id === selected ? ' selected' : ''}${r.x > 85 ? ' flip' : ''}`}
                  style={{ left: `${r.x}%`, top: `${r.y}%` }}
                  aria-pressed={r.id === selected}
                  title={isHidden(r.page) ? 'Hidden from players' : undefined}
                  {...handle(r.id)}
                >
                  <i aria-hidden="true" />
                  <span>{titleOf(r.page)}{r.guess && !readOnly ? ' ?' : ''}</span>
                </button>
              ) : (r.name || !readOnly) && (
                <button
                  key={r.id}
                  type="button"
                  className={`city-label room${r.known ? ' known' : ''}${r.secret ? ' secret' : ''}${r.id === selected ? ' selected' : ''}${r.name ? '' : ' nameless'}`}
                  style={{ left: `${r.x}%`, top: `${r.y}%` }}
                  aria-pressed={r.id === selected}
                  aria-label={r.name || 'A room'}
                  title={readOnly ? undefined : r.secret ? 'Secret: players don’t see this room' : r.known ? 'Known to players' : 'Only you see this name'}
                  {...handle(r.id)}
                >
                  {r.name}{r.guess && !readOnly ? ' ?' : ''}
                </button>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
