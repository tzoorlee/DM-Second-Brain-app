'use client';

import { useEffect, useState } from 'react';
import type { PageLine } from '../../utils/dungeon/lines';
import { DungeonPlan, DungeonPlay, roomsOf, wayName } from '../../utils/dungeon/plan';
import { isApart, PlayChange } from '../../utils/dungeon/play';
import { LinkProps, WikiInline } from '../WikiMarkdown';
import { atlasApi } from './api';
import { useT } from '../../i18n/lang';

interface DungeonRoomProps {
  // The dungeon's map, and its page
  mapId: string;
  page: { page: string; title: string } | null;
  plan: DungeonPlan;
  play: DungeonPlay;
  room: string;
  busy: boolean;
  // For the links in the page's lines
  links: LinkProps;
  titleOf: (page: string) => string;
  onPlay: (change: PlayChange, show: boolean) => void;
  onOpenPage: (page: string) => void;
  onClose: () => void;
}

// A list item without its bullet, on one line: the page wraps where it likes
const lineText = (text: string) => text.replace(/^\s*[-*+]\s+/, '').replace(/\s*\n\s*/g, ' ');

const word = (kind: string) => kind.replace(/-/g, ' ');

// At the table: what the dungeon's page says about the room clicked, and what the party did
export default function DungeonRoom({ mapId, page, plan, play, room, busy, links, titleOf, onPlay, onOpenPage, onClose }: DungeonRoomProps) {
  const t = useT();
  const [lines, setLines] = useState<{ room: string; lines: PageLine[]; page: string | null; error: string } | null>(null);
  const r = roomsOf(plan).find(q => q.id === room);

  useEffect(() => {
    let live = true;
    atlasApi
      .roomLines(mapId, room)
      .then(answer => live && setLines({ room, ...answer, error: '' }))
      .catch(err => live && setLines({ room, lines: [], page: null, error: (err as Error).message }));
    return () => {
      live = false;
    };
  }, [mapId, room, r?.name]);

  if (!r) return null;
  const explored = play.explored.includes(r.id);
  const known = play.known.includes(r.id);
  const found = play.found.includes(r.id);
  const secretWays = plan.ways.filter(w => w.secret && (w.from === r.id || w.to === r.id));
  const apart = isApart(play, plan, r.id);
  const nameOf = (id: string) => {
    const q = roomsOf(plan).find(x => x.id === id);
    return q ? q.name || t(word(q.kind)) : id;
  };
  const shown = lines?.room === room ? lines : null;
  // Under each heading, in the page's order
  const groups = (shown?.lines ?? []).reduce<{ heading: string; lines: PageLine[] }[]>((all, line) => {
    const last = all[all.length - 1];
    if (last && last.heading === line.heading) last.lines.push(line);
    else all.push({ heading: line.heading, lines: [line] });
    return all;
  }, []);

  return (
    <div className="atlas-edit">
      <h2>{r.name || t(word(r.kind))}</h2>
      <p className="atlas-hint">
        {t(word(r.kind))}
        {r.secret ? ` ${t('· secret')}` : ''}
        {explored ? ` ${t('· explored')}` : ''}
        {known ? ` ${t('· players know its name')}` : ''}
      </p>
      <div className="atlas-actions">
        {!explored && (
          <button type="button" disabled={busy} title={t('Marks it explored and shows players the new picture')} onClick={() => onPlay({ what: 'explored', id: r.id, on: true }, true)}>
            {t('Explore and show')}
          </button>
        )}
        <button type="button" className="secondary" disabled={busy} aria-pressed={explored} onClick={() => onPlay({ what: 'explored', id: r.id, on: !explored }, false)}>
          {t('Explored')}
        </button>
        {r.name && (
          <button type="button" className="secondary" disabled={busy} aria-pressed={known} onClick={() => onPlay({ what: 'known', id: r.id, on: !known }, false)}>
            {t('Name known')}
          </button>
        )}
        {r.secret && (
          <button type="button" className="secondary" disabled={busy} aria-pressed={found} onClick={() => onPlay({ what: 'found', id: r.id, on: !found }, false)}>
            {t('Found')}
          </button>
        )}
      </div>
      {secretWays.length > 0 && (
        <>
          <h3>{t('Secret ways')}</h3>
          <ul className="land-notes">
            {secretWays.map(w => (
              <li key={w.id}>
                <label className="atlas-check">
                  <input type="checkbox" disabled={busy} checked={play.found.includes(w.id)} onChange={e => onPlay({ what: 'found', id: w.id, on: e.target.checked }, false)} />
                  {t.x('{kind} to {name}: found', { kind: t(wayName(plan.style, w.kind)), name: nameOf(w.from === r.id ? w.to : w.from) })}
                </label>
              </li>
            ))}
          </ul>
          {apart && <p className="atlas-hint">{t('Players see this room apart from the others: tick the way the party came by.')}</p>}
        </>
      )}

      <h3>{t('On the page')}</h3>
      {!shown ? (
        <p className="atlas-hint">{t('Reading the page…')}</p>
      ) : shown.error ? (
        <p className="studio-error" role="alert">{t(shown.error)}</p>
      ) : groups.length ? (
        <div className="dungeon-lines">
          {groups.map((g, i) => (
            <section key={i}>
              {g.heading && <h4>{g.heading}</h4>}
              {g.lines.map((line, k) => (
                <p key={k} className={line.secret ? 'secret' : undefined}><WikiInline text={lineText(line.text)} {...links} /></p>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <p className="atlas-hint">{t.x('The page says nothing about this room{why}.', { why: r.name ? ` ${t('(no line names “{name}”)', { name: r.name })}` : t(': give it a name the page uses') })}</p>
      )}
      <div className="atlas-actions">
        {shown?.page && <button type="button" className="secondary" onClick={() => onOpenPage(shown.page!)}>{t.x('Open {title}', { title: titleOf(shown.page) })}</button>}
        {page && <button type="button" className="secondary" onClick={() => onOpenPage(page.page)}>{t.x('Open {title}', { title: page.title })}</button>}
        <button type="button" className="secondary" onClick={onClose}>{t('Close')}</button>
      </div>
    </div>
  );
}
