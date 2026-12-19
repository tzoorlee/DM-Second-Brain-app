'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildDungeon, LEVEL_H, LEVEL_W } from '../../utils/dungeon/build';
import type { Seen } from '../../utils/dungeon/check';
import { drawDungeon, DUNGEON_HEIGHT, DUNGEON_WIDTH, levelFrames, roomBoxes } from '../../utils/dungeon/draw';
import { DungeonPlan, DungeonPlay, levelName, roomsOf } from '../../utils/dungeon/plan';
import { findRoom, moveRoom } from './dungeon-edit';
import { fitWidth } from './geometry';
import { placeNames } from './names';
import { useT } from '../../i18n/lang';

interface DungeonMapProps {
  plan: DungeonPlan;
  // The players' picture: only what they have seen, and no handles
  seen?: Seen;
  // At the table: what the party found, marked on the rooms
  play?: DungeonPlay;
  selected: string | null;
  // At the table, or as players see it: rooms are chosen, never moved
  readOnly: boolean;
  onSelect: (id: string | null) => void;
  onChange?: (next: DungeonPlan) => void;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };
const TINTS = ['#d4a017', '#3b82f6', '#7c3aed', '#16a34a', '#dc2626', '#0891b2', '#c2410c', '#db2777'];

// Every level, built again at every change, with a handle on each room. Sections
// are tinted zones over the picture, for the DM only.
export default function DungeonMap({ plan, seen, play, selected, readOnly, onSelect, onChange }: DungeonMapProps) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; id: string; moved: boolean } | null>(null);
  const [moving, setMoving] = useState<DungeonPlan | null>(null);
  const p = moving ?? plan;
  const built = useMemo(() => buildDungeon(p), [p]);
  // Only numbers and the app's own drawings: no text of the wiki or of the AI gets in here
  const picture = useMemo(() => ({ __html: drawDungeon(p, { paper: !moving, seen, levels: built }) }), [p, moving, seen, built]);
  const frames = levelFrames(p, seen?.levels);
  const explored = new Set(play?.explored ?? []);
  const known = new Set(play?.known ?? []);

  useEffect(() => {
    const el = boxRef.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.offsetWidth, h: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A level point, in level units, to percent of the picture
  const at = (level: string, [u, v]: [number, number]): [number, number] => {
    const f = frames.find(q => q.id === level);
    return f ? [f.x + (u / LEVEL_W) * f.w, f.y + (v / LEVEL_H) * f.h] : [-100, -100];
  };

  // Moved by how far the mouse went, in percent of the room's level
  const moved = (e: React.PointerEvent): DungeonPlan | null => {
    const d = drag.current;
    if (!d) return null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) d.moved = true;
    const from = findRoom(plan, d.id);
    const f = from && frames.find(q => q.id === from.level);
    if (!d.moved || !from || !f) return null;
    const r = sheetRef.current!.getBoundingClientRect();
    return moveRoom(plan, d.id, [from.x + ((e.clientX - d.x) / ((r.width * f.w) / 100)) * 100, from.y + ((e.clientY - d.y) / ((r.height * f.h) / 100)) * 100]);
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
      if (next && onChange) onChange(next);
    },
    onPointerCancel: () => {
      drag.current = null;
      setMoving(null);
    },
    onClick: () => onSelect(id),
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = ARROWS[e.key];
      const from = findRoom(plan, id);
      if (!by || !from || readOnly || !onChange || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      onChange(moveRoom(plan, id, [from.x + by[0], from.y + by[1]]));
    },
  });

  const width = fitWidth({ w: box.w - 32, h: box.h - 32 }, { w: DUNGEON_WIDTH, h: DUNGEON_HEIGHT });
  const height = (width * DUNGEON_HEIGHT) / DUNGEON_WIDTH;
  const boxes = roomBoxes(p, seen?.levels, built);
  const rooms = roomsOf(p).flatMap(r => {
    const box = boxes.get(r.id);
    if (!box || (seen && !seen.rooms.includes(r.id))) return [];
    const name = seen && !known.has(r.id) ? '' : r.name;
    return seen && !name ? [] : [{ ...r, name, box, text: `${explored.has(r.id) ? '✓ ' : ''}${name}${r.guess && !readOnly ? ' ?' : ''}` }];
  });
  const names = placeNames(rooms.filter(r => r.name).map(r => ({ id: r.id, name: r.text, box: r.box })), { w: width, h: height });
  // A click anywhere in a room chooses it
  const roomAt = (e: React.PointerEvent): string | null => {
    const r = sheetRef.current!.getBoundingClientRect();
    const [x, y] = [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100];
    const off = ({ box }: (typeof rooms)[number]) => Math.max(Math.abs(x - box.x) / box.w, Math.abs(y - box.y) / box.h);
    return rooms.filter(q => off(q) <= 0.5).sort((a, b) => off(a) - off(b))[0]?.id ?? null;
  };
  const sections = p.levels.flatMap(l => l.sections.map(s => ({ ...s, level: l.id })));

  return (
    <div ref={boxRef} className="atlas-map land-box dungeon-box" onPointerDown={e => onSelect(seen ? null : roomAt(e))}>
      <div ref={sheetRef} className="land-sheet dungeon-sheet" style={{ width, height }}>
        <div className="land-picture" dangerouslySetInnerHTML={picture} />
        {!seen && (
          <svg className="land-shapes dungeon-sections" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {sections.map((s, i) => {
              const outline = built.find(l => l.id === s.level)?.sections.find(q => q.id === s.id)?.outline ?? [];
              return <polygon key={s.id} points={outline.map(pt => at(s.level, pt).join(',')).join(' ')} fill={TINTS[i % TINTS.length]} fillOpacity={0.1} stroke={TINTS[i % TINTS.length]} strokeOpacity={0.6} strokeWidth={0.15} strokeDasharray="0.6 0.4" />;
            })}
          </svg>
        )}
        {frames.map((f, k) => (
          <span key={f.id} className="dungeon-level" style={{ left: `${f.x + f.w / 2}%`, top: `${f.y - 0.7}%` }}>
            {t(levelName(seen ? k : p.levels.findIndex(l => l.id === f.id)))}
          </span>
        ))}
        {!seen &&
          sections.map((s, i) => {
            const outline = built.find(l => l.id === s.level)?.sections.find(q => q.id === s.id)?.outline ?? [];
            if (!s.name || !outline.length) return null;
            const [x, y] = at(s.level, [Math.min(...outline.map(q => q[0])), Math.min(...outline.map(q => q[1]))]);
            return <span key={s.id} className="dungeon-section-name" style={{ left: `${x}%`, top: `${y}%`, color: TINTS[i % TINTS.length] }}>{s.name}</span>;
          })}
        {rooms.map(r => {
          const wall = names.get(r.id);
          const kind = t(r.kind.replace('-', ' '));
          return (
            <button
              key={r.id}
              type="button"
              className={`city-label room dungeon-room${wall ? ' on-wall' : ' nameless'}${known.has(r.id) || !play ? ' known' : ''}${r.secret ? ' secret' : ''}${explored.has(r.id) ? ' explored' : ''}${r.id === selected ? ' selected' : ''}`}
              style={{ left: `${wall?.x ?? r.box.x}%`, top: `${wall?.y ?? r.box.y}%`, width: wall?.width, cursor: readOnly ? 'pointer' : undefined }}
              aria-pressed={r.id === selected}
              aria-label={r.name || t('Room with no name: {kind}', { kind })}
              title={seen ? undefined : r.secret ? t('Secret: players see nothing of it until it is found') : explored.has(r.id) ? t('Explored') : undefined}
              {...(seen ? {} : handle(r.id))}
            >
              {wall ? r.text : <span>{explored.has(r.id) ? '✓ ' : ''}{kind}{r.guess && !readOnly ? ' ?' : ''}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
