'use client';

import React, { useEffect, useRef, useState } from 'react';
import ChatText from '../ChatText';
import { IngestView, SourceInfo } from './api';
import { useT } from '../../i18n/lang';
import { sentText, sourceTitle, START_MESSAGE } from '../../i18n/source-title';

export interface Bubble {
  who: 'dm' | 'ai' | 'staged';
  text: string;
}

// What the page shows while the agent works: its streaming text and the pages it stages
export interface LiveExchange {
  busy: boolean;
  bubbles: Bubble[];
  error: string;
}

const STAGE_TOOLS: Record<string, (input: Record<string, string>) => string> = {
  write_page: i => i.path,
  move_page: i => `${i.from} → ${i.to}`,
  append_log: () => 'log.md',
};

// The saved conversation as bubbles: the DM's words, the agent's text, and "✎ path" for each staged write
export function bubblesOf(view: IngestView): Bubble[] {
  const bubbles: Bubble[] = [];
  // Writes the app refused (checks, or the discussion phase) staged nothing
  const refused = new Set(
    view.messages.flatMap(m => (typeof m.content === 'string' ? [] : m.content))
      .flatMap(b => (b.type === 'tool_result' && b.is_error ? [b.tool_use_id] : [])),
  );
  for (const [i, m] of view.messages.entries()) {
    // The first message is the app's: long instructions to the agent, not the DM's words. What the
    // DM added before the agent answered comes after it.
    if (i === 0 && m.role === 'user') {
      bubbles.push({ who: 'dm', text: START_MESSAGE });
      if (typeof m.content !== 'string') for (const b of m.content.slice(1)) if (b.type === 'text') bubbles.push({ who: 'dm', text: b.text });
      continue;
    }
    if (typeof m.content === 'string') {
      bubbles.push({ who: m.role === 'user' ? 'dm' : 'ai', text: m.content });
      continue;
    }
    const text = m.content.map(b => (b.type === 'text' ? b.text : '')).join('').trim();
    if (text) bubbles.push({ who: m.role === 'user' ? 'dm' : 'ai', text });
    for (const b of m.content) {
      if (b.type === 'tool_use' && STAGE_TOOLS[b.name] && !refused.has(b.id)) bubbles.push({ who: 'staged', text: STAGE_TOOLS[b.name](b.input as Record<string, string>) });
    }
  }
  return bubbles;
}

// After an error, a reload, or a dropped connection the agent may owe an answer: Continue asks for it
export function canContinue(view: IngestView, error: string): boolean {
  if (view.phase === 'working') return true;
  return view.phase === 'discuss' && (!!error || view.messages.at(-1)?.role === 'user');
}

interface IngestChatProps {
  session: SourceInfo;
  view: IngestView | null;
  aiAvailable: boolean;
  // null: this can only be done here
  terminalCommand: string | null;
  live: LiveExchange;
  onStart: () => void;
  onSend: (body: { message?: string; proceed?: true; continue?: true }) => void;
  onDiscard: () => void;
}

export default function IngestChat({ session, view, aiAvailable, terminalCommand, live, onStart, onSend, onDiscard }: IngestChatProps) {
  const t = useT();
  const [message, setMessage] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [view, live]);

  const phase = view?.phase;
  const open = phase === 'discuss' || phase === 'working' || phase === 'review';

  if (!aiAvailable && !open) {
    return (
      <section className="studio-chat studio-chat-off" aria-label={t('Chat')}>
        <h2>{t('Ingest agent')}</h2>
        <p>
          {t.x('The AI isn\'t available. Set {code} in {code2} or run {code3}, then reload.', { code: <code>ANTHROPIC_API_KEY</code>, code2: <code>.env.local</code>, code3: <code>ant auth login</code> })}{terminalCommand && ` ${t('Or ingest from a terminal with Claude Code:')}`}
        </p>
        {terminalCommand && <pre className="studio-command">{terminalCommand}</pre>}
      </section>
    );
  }

  if (!view || !open) {
    return (
      <section className="studio-chat studio-chat-off" aria-label={t('Chat')}>
        <h2>{sourceTitle(t, session.title)}</h2>
        {session.status === 'ingested' ? (
          <p>{t('This is already in the wiki.')}</p>
        ) : (
          <>
            <p>
              {t('The agent reads the material, discusses it with you, then prepares the wiki changes. Nothing reaches the wiki until you review and apply them.')}
            </p>
            {session.note && <div className="studio-issue warning" role="status">{t(session.note)} {t('You can ingest this one anyway.')}</div>}
            {phase === 'discarded' && <p className="studio-step-usage">{t('The previous ingest of this was discarded.')}</p>}
            <div>
              <button type="button" onClick={onStart} disabled={live.busy}>{live.busy ? t('Starting…') : t('Start ingest')}</button>
            </div>
            {live.error && <div className="studio-error" role="alert">{t(live.error)}</div>}
          </>
        )}
      </section>
    );
  }

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const text = message.trim();
    if (!text || live.busy) return;
    setMessage('');
    onSend({ message: text });
  };

  const discard = () => {
    if (window.confirm(`${t('Discard the ingest of {title}? The staged changes are deleted; the wiki is untouched.', { title: sourceTitle(t, session.title) })}${session.kind !== 'facts' ? '' : ` ${view.sourceChanged ? t('The facts stay here as you corrected them.') : t('The facts go back to their campaign.')}`}`)) onDiscard();
  };

  return (
    <section className="studio-chat" aria-label={t('Chat')}>
      <div className="studio-messages" aria-live="polite">
        {session.note && <div className="studio-issue warning" role="status">{t(session.note)}</div>}
        {view.sourceChanged && (
          <div className="studio-issue warning" role="alert">
            {t('The material changed after this ingest started. Discard and start again so the agent reads the new version.')}
          </div>
        )}
        {[...bubblesOf(view), ...live.bubbles].map((b, i) =>
          b.who === 'staged' ? (
            <div key={i} className="ingest-staged">✎ {b.text}</div>
          ) : (
            <div key={i} className={`studio-bubble ${b.who}`}>{b.who === 'ai' && b.text ? <ChatText text={b.text} /> : (b.who === 'dm' ? sentText(t, b.text) : b.text) || (live.busy ? '…' : '')}</div>
          ),
        )}
        {live.error && <div className="studio-error" role="alert">{t(live.error)}</div>}
        <div ref={endRef} />
      </div>
      {phase === 'review' ? (
        <div className="studio-send">
          <p className="studio-step-usage">
            {live.busy ? t('Working… the agent is redoing the pages you asked for.') : t('The agent is done: review its changes on the right.')}
          </p>
          <div className="studio-send-actions">
            <button type="button" className="secondary" onClick={discard} disabled={live.busy}>{t('Discard')}</button>
          </div>
        </div>
      ) : (
        <form className="studio-send" onSubmit={send}>
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) send(e);
            }}
            placeholder={phase === 'discuss' ? t('Answer the agent, or Proceed when it has it right…') : t('Tell the agent something…')}
            aria-label={t('Message')}
            rows={3}
            disabled={live.busy || !aiAvailable}
          />
          <div className="studio-send-actions">
            <button type="submit" disabled={live.busy || !message.trim() || !aiAvailable}>{live.busy ? t('Working…') : t('Send')}</button>
            {phase === 'discuss' && (
              <button type="button" onClick={() => onSend({ proceed: true })} disabled={live.busy || !aiAvailable}>{t('Proceed')}</button>
            )}
            {canContinue(view, live.error) && !live.busy && (
              <button type="button" onClick={() => onSend({ continue: true })} disabled={!aiAvailable}>{t('Continue')}</button>
            )}
            <button type="button" className="secondary" onClick={discard} disabled={live.busy}>{t('Discard')}</button>
          </div>
          <p className="studio-step-usage">
            {t.x('Tokens: {input} in · {output} out · {reads} cache reads · {writes} cache writes', { input: t.num(view.usage.input), output: t.num(view.usage.output), reads: t.num(view.usage.cacheRead), writes: t.num(view.usage.cacheWrite ?? 0) })}
          </p>
        </form>
      )}
    </section>
  );
}
