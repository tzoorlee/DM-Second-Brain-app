'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { AtlasView, MapView as MapData, PinView } from '../../utils/atlas';
import type { SecretsMode } from '../secrets-mode';
import { imageUrl } from './api';
import { districtLabel, fixedLabel, labelStyle, pinLabel, placeLabels } from './labels';
import Leads from './Leads';
import { placeNames } from './names';
import { clampZoom, fitWidth, nudge, scrollAfterZoom, toPercent } from './geometry';
import { useT } from '../../i18n/lang';

export interface Point {
  x: number;
  y: number;
}

// The Party flag is moved like a pin
export const PARTY = ':party';

interface MapViewProps {
  map: MapData;
  mode: SecretsMode;
  party: AtlasView['party'];
  // The page of the chosen pin, or PARTY
  selected: string | null;
  editing: boolean;
  // A point clicked while editing, waiting for its page
  point: Point | null;
  onSelect: (pin: PinView) => void;
  onSelectParty: () => void;
  onPlace: (point: Point) => void;
  // Settles when the new position is saved or refused
  onMove: (key: string, point: Point) => Promise<void>;
  // An older version: its picture only, nothing over it, nothing to click
  version?: number | null;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };

const pointIn = (sheet: HTMLElement, e: { clientX: number; clientY: number }): Point => {
  const r = sheet.getBoundingClientRect();
  return { x: toPercent(e.clientX, r.left, r.width), y: toPercent(e.clientY, r.top, r.height) };
};

const pinText = (pin: PinView) => (pin.relativePath === null ? `${pin.title} (missing)` : pin.title);
const pick = ({ x, y }: Point) => ({ x, y });

interface SpotProps {
  at: Point;
  editing: boolean;
  selected: boolean;
  className: string;
  title?: string;
  // Where it goes from its point, when not where its class puts it
  shift?: React.CSSProperties;
  children: React.ReactNode;
  // While it moves; null when the move is cancelled
  onMoving: (to: Point | null) => void;
  onDrop: (to: Point) => void;
  onSelect: () => void;
}

// A pin or the flag. While editing it moves with the mouse or with the arrow keys.
function Spot({ at, editing, selected, className, title, shift, children, onMoving, onDrop, onSelect }: SpotProps) {
  // dx and dy: from the point on the map to where the mouse took the label
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const nudged = useRef(false);
  // Saved once, when the arrow is released or the pin loses the focus
  const saveNudge = () => {
    if (nudged.current) onDrop(at);
    nudged.current = false;
  };
  return (
    <button
      type="button"
      className={`${className}${selected ? ' selected' : ''}`}
      style={{ left: `${at.x}%`, top: `${at.y}%`, ...shift }}
      aria-pressed={selected}
      title={title}
      onPointerDown={e => {
        // Not the start of a move of the whole map
        e.stopPropagation();
        if (!editing || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.parentElement!.getBoundingClientRect();
        const [dx, dy] = [e.clientX - r.left - (at.x * r.width) / 100, e.clientY - r.top - (at.y * r.height) / 100];
        drag.current = { x: e.clientX, y: e.clientY, dx, dy, moved: false };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
        if (d.moved) onMoving(pointIn(e.currentTarget.parentElement!, { clientX: e.clientX - d.dx, clientY: e.clientY - d.dy }));
      }}
      onPointerUp={e => {
        const d = drag.current;
        drag.current = null;
        if (d?.moved) onDrop(pointIn(e.currentTarget.parentElement!, { clientX: e.clientX - d.dx, clientY: e.clientY - d.dy }));
      }}
      onPointerCancel={() => {
        drag.current = null;
        onMoving(null);
      }}
      onKeyDown={e => {
        const by = ARROWS[e.key];
        if (!editing || !by || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        nudged.current = true;
        onMoving({ x: nudge(at.x, by[0]), y: nudge(at.y, by[1]) });
      }}
      onKeyUp={e => ARROWS[e.key] && saveNudge()}
      onBlur={saveNudge}
      onClick={e => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {children}
    </button>
  );
}

// The picture with its pins: drag to move around, pinch or use the buttons to zoom
export default function MapView({ map, mode, party, selected, editing, point, onSelect, onSelectParty, onPlace, onMove, version = null }: MapViewProps) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [image, setImage] = useState({ w: 0, h: 0 });
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const anchor = useRef<{ x: number; y: number; fx: number; fy: number; time: number } | null>(null);
  // Where the mouse went down on the map, and whether it moved since: then it's not a click
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const panned = useRef(false);
  // A pin being moved, shown here until its new position is saved
  const [moving, setMoving] = useState<{ key: string; at: Point } | null>(null);

  // Around a point of the window, or the middle of the box
  const zoomBy = (factor: number, pointer?: { x: number; y: number }) => {
    const [el, sheet] = [boxRef.current, sheetRef.current];
    if (!el || !sheet?.offsetWidth) return;
    const box = el.getBoundingClientRect();
    const { x, y } = pointer ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const before = sheet.getBoundingClientRect();
    // A pinch is many small steps. They all aim at its first point: while the map is smaller
    // than the box it can't scroll there yet.
    const last = anchor.current;
    const same = last && Date.now() - last.time < 300 && Math.hypot(last.x - x, last.y - y) < 3;
    const [fx, fy] = same ? [last.fx, last.fy] : [(x - before.left) / before.width, (y - before.top) / before.height];
    anchor.current = { x, y, fx, fy, time: Date.now() };
    zoomRef.current = clampZoom(zoomRef.current * factor);
    flushSync(() => setZoom(zoomRef.current));
    const after = sheet.getBoundingClientRect();
    el.scrollLeft += scrollAfterZoom(x, fx, { start: after.left, size: after.width });
    el.scrollTop += scrollAfterZoom(y, fy, { start: after.top, size: after.height });
  };

  useEffect(() => {
    const el = boxRef.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.offsetWidth, h: el.offsetHeight }));
    observer.observe(el);
    // React's own wheel listener can't stop the browser from zooming the page
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const startPan = (e: React.PointerEvent) => {
    panned.current = false;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = boxRef.current!;
    pan.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
  };

  const movePan = (e: React.PointerEvent) => {
    const start = pan.current;
    if (!start) return;
    const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
    if (Math.hypot(dx, dy) > 4) panned.current = true;
    boxRef.current!.scrollLeft = start.left - dx;
    boxRef.current!.scrollTop = start.top - dy;
  };

  const clickMap = (e: React.MouseEvent) => {
    if (!editing || version !== null || panned.current) return;
    const r = sheetRef.current!.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    onPlace(pointIn(sheetRef.current!, e));
  };

  const save = (key: string, to: Point) => {
    const mine = { key, at: to };
    setMoving(mine);
    onMove(key, to).finally(() => setMoving(m => (m === mine ? null : m)));
  };

  // What a pin and the flag have in common
  const spot = (key: string, saved: Point) => ({
    at: moving?.key === key ? moving.at : saved,
    // A pin of the locked drawing stays where the plan puts it
    editing: editing && !map.fixed?.includes(key),
    selected: selected === key,
    onMoving: (to: Point | null) => setMoving(to && { key, at: to }),
    onDrop: (to: Point) => save(key, to),
  });

  const width = fitWidth(box, image) * zoom;
  const height = image.w ? (width * image.h) / image.w : 0;
  // A region map has a drawing at each place: the name goes over it
  const above = map.above;
  // Names of a dungeon's rooms go on their walls
  const names = useMemo(
    () => placeNames(map.labels.flatMap(l => (l.box ? [{ id: l.id, name: l.name, box: { x: l.x, y: l.y, ...l.box } }] : [])), { w: width, h: height }),
    [map.labels, width, height],
  );
  const flag = party?.map === map.id ? party : null;
  // No name over another. A pin being moved keeps its name where it was: they settle once it is saved.
  const placed = useMemo(
    () =>
      placeLabels(
        [
          ...map.labels.map(l => {
            const wall = names.get(l.id);
            if (wall) return fixedLabel(`label:${l.id}`, wall, wall.width, wall.height);
            if (l.kind === 'floor') return fixedLabel(`label:${l.id}`, l, t(l.name).length * 11 + 14, 24);
            return districtLabel(`label:${l.id}`, l, l.name, l.kind === 'gate');
          }),
          ...(flag ? [fixedLabel(PARTY, flag, 64, 22)] : []),
          ...map.pins.map(p => pinLabel(p.page, p, pinText(p), above, width)),
        ],
        { w: width, h: height },
      ),
    [map.labels, map.pins, names, flag, above, width, height, t],
  );
  const pinAt = (pin: PinView) => (moving?.key === pin.page ? moving.at : pin);
  return (
    <div className="atlas-map">
      <div
        ref={boxRef}
        className={`atlas-box${editing ? ' editing' : ''}`}
        // The whole map fits: scrollbars would only take space from it
        style={{ overflow: zoom > 1 ? 'auto' : 'hidden' }}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={() => (pan.current = null)}
        onPointerCancel={() => (pan.current = null)}
        onClick={clickMap}
      >
        <div ref={sheetRef} className="atlas-sheet" style={{ width, height }}>
          {/* A local picture, different for DM and players: not for the image optimizer, which keeps copies */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl(map, mode, version ?? undefined)}
            alt={t('Map: {name}', { name: map.name })}
            draggable={false}
            onLoad={e => {
              setFailed(false);
              setImage({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
            }}
            onError={() => setFailed(true)}
          />
          {/* Names of districts and gates, under the pins: only those players know, in Player Safe */}
          {image.w > 0 && version === null && map.labels.map(label => {
            const wall = names.get(label.id);
            return (
              <span
                key={label.id}
                className={`city-label${label.kind === 'gate' || label.kind === 'floor' ? ` ${label.kind}` : ''}${wall ? ' room on-wall' : ''}${label.known === false ? ' unknown' : ' known'}`}
                style={{ left: `${wall?.x ?? label.x}%`, top: `${wall?.y ?? label.y}%`, width: wall?.width, ...(wall || label.kind === 'floor' ? null : labelStyle(placed.get(`label:${label.id}`))) }}
                title={label.known === false ? t('Only you see this name') : undefined}
              >
                {label.kind === 'floor' ? t(label.name) : label.name}
              </span>
            );
          })}
          {image.w > 0 && version === null && <Leads places={map.pins.map(p => ({ id: p.page, ...pick(pinAt(p)) }))} placed={placed} sheet={{ w: width, h: height }} />}
          {image.w > 0 && version === null && map.pins.map(pin => (
            <Spot
              key={pin.page}
              {...spot(pin.page, pin)}
              shift={above || placed.get(pin.page)?.spot === -1 ? labelStyle(placed.get(pin.page)) : undefined}
              className={`atlas-pin${above ? ' above' : placed.get(pin.page)?.spot === 1 ? ' flip' : ''}${pin.map ? ' has-map' : ''}${pin.hidden ? ' hidden-pin' : ''}`}
              title={pin.relativePath === null ? t('This page is no longer in the wiki') : pin.hidden ? t('Hidden from players') : undefined}
              onSelect={() => onSelect(pin)}
            >
              <i aria-hidden="true" />
              <span>{pinText(pin)}</span>
            </Spot>
          ))}
          {image.w > 0 && version === null && flag && (
            <Spot {...spot(PARTY, flag)} className="atlas-party" onSelect={onSelectParty}>{t('⚑ Party')}</Spot>
          )}
          {editing && version === null && point && <span className="atlas-point" style={{ left: `${point.x}%`, top: `${point.y}%` }} aria-hidden="true" />}
        </div>
      </div>
      {failed && <p className="atlas-empty" role="alert">{t('The picture of this map can\'t be opened.')}</p>}
      <div className="atlas-zoom" role="group" aria-label={t('Zoom')}>
        <button type="button" className="secondary" onClick={() => zoomBy(1.4)} aria-label={t('Zoom in')}>+</button>
        <button type="button" className="secondary" onClick={() => zoomBy(1 / 1.4)} aria-label={t('Zoom out')}>−</button>
        <button type="button" className="secondary" onClick={() => zoomBy(0)} aria-label={t('Fit the whole map')}>{t('Fit')}</button>
      </div>
    </div>
  );
}
