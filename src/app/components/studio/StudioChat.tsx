'use client';

import React, { useEffect, useRef, useState } from 'react';
import ChatText from '../ChatText';
import { Inconsistency, StepWithDraft, studioApi } from './api';
import { useT } from '../../i18n/lang';
import { sourceTitle } from '../../i18n/source-title';

interface StudioChatProps {
  step: StepWithDraft;
  aiAvailable: boolean;
  published: boolean;
  // Shown while the conversation is empty
  questions: string[];
  onChanged: () => void;
  onOpenStep: (n: number) => void;
}

interface Bubble {
  who: 'dm' | 'ai';
  text: string;
}

// The saved conversation, as bubbles: the DM's messages and the AI's text
function bubblesOf(step: StepWithDraft): Bubble[] {
  const bubbles: Bubble[] = [];
  for (const m of step.messages) {
    if (m.role === 'user' && typeof m.content === 'string') bubbles.push({ who: 'dm', text: m.content });
    if (m.role === 'assistant' && Array.isArray(m.content)) {
      const text = m.content.map(b => (b.type === 'text' ? b.text : '')).join('').trim();
      if (text) bubbles.push({ who: 'ai', text });
    }
  }
  return bubbles;
}

export default function StudioChat({ step, aiAvailable, published, questions, onChanged, onOpenStep }: StudioChatProps) {
  const t = useT();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<Bubble[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Pages and recaps read during this exchange
  const [reads, setReads] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  // Braces matter: scrollIntoView returns a promise in recent browsers, and an effect
  // must not return anything but a cleanup function
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [step, pending]);

  if (!aiAvailable) {
    return (
      <section className="studio-chat studio-chat-off" aria-label={t('Chat')}>
        <h2>{t('AI partner')}</h2>
        <p>
          {t.x('The AI isn\'t available. Set {code} in {code2} or run {code3}, then reload. You can still write the draft by hand and approve it.', { code: <code>ANTHROPIC_API_KEY</code>, code2: <code>.env.local</code>, code3: <code>ant auth login</code> })}
        </p>
      </section>
    );
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    setReads([]);
    setPending([{ who: 'dm', text }, { who: 'ai', text: '' }]);
    try {
      await studioApi.chat(step.n, text, event => {
        if (event.type === 'text') setPending(p => [p[0], { who: 'ai', text: p[1].text + event.text }]);
        if (event.type === 'read') setReads(r => (r.includes(event.label) ? r : [...r, event.label]));
        if (event.type === 'error') setError(event.message);
      });
    } finally {
      setPending([]);
      setBusy(false);
      onChanged();
    }
  };

  const resolve = async (issue: Inconsistency, action: 'here' | 'other' | 'keep' | 'deviation') => {
    try {
      if (action === 'other') {
        const { targetStep } = await studioApi.fix(step.n, issue.id);
        if (targetStep === null) setError('That text can’t be changed from here: it is already in the wiki, or it belongs to the world. Adjust this draft, or correct it with + Prepare.');
        else onOpenStep(targetStep);
        return;
      }
      if (action === 'deviation') await studioApi.deviation(`${issue.problem} (${issue.quote})`);
      await studioApi.update(step.n, { inconsistencyId: issue.id, inconsistencyStatus: action === 'here' ? 'fixed' : 'kept' });
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const open = step.inconsistencies.filter(i => i.status === 'open');

  const clear = async () => {
    if (!window.confirm(t('Clear this step\'s conversation? The draft, proposals and issues stay.'))) return;
    await studioApi.update(step.n, { clearMessages: true });
    onChanged();
  };

  return (
    <section className="studio-chat" aria-label={t('Chat')}>
      <div className="studio-messages" aria-live="polite">
        {step.messages.length === 0 && !pending.length && questions.length > 0 && (
          <div className="studio-hint">
            <p>{t('Write what you have in mind, in your own language. To get started:')}</p>
            <ul>{questions.map(q => <li key={q}>{t(q)}</li>)}</ul>
          </div>
        )}
        {[...bubblesOf(step), ...pending].map((b, i) => (
          <div key={i} className={`studio-bubble ${b.who}`}>
            {b.who === 'ai' && b.text ? <ChatText text={b.text} /> : b.text || (busy ? '…' : '')}
          </div>
        ))}
        {reads.length > 0 && <p className="studio-reads">{t.x('Read: {pages}', { pages: reads.map(r => sourceTitle(t, r)).join(', ') })}</p>}
        {open.map(issue => (
          <div key={issue.id} className={`studio-issue ${issue.severity}`} role="alert">
            <strong>{issue.severity === 'warning' ? t('To check') : t('Inconsistency')}</strong> · <code>{issue.file}</code>
            <p>{issue.problem}</p>
            {issue.quote && <blockquote>{issue.quote}</blockquote>}
            <p className="studio-issue-fix">{t.x('Proposed fix: {proposedFix}', { proposedFix: issue.proposedFix })}</p>
            <div className="studio-issue-actions">
              <button type="button" onClick={() => resolve(issue, 'here')}>{t('Fix here')}</button>
              <button type="button" className="secondary" onClick={() => resolve(issue, 'other')}>{t('Fix the other file')}</button>
              {issue.severity === 'warning' && published ? (
                <button type="button" className="secondary" onClick={() => resolve(issue, 'deviation')}>{t('Keep as deviation')}</button>
              ) : (
                <button type="button" className="secondary" onClick={() => resolve(issue, 'keep')}>{t('Keep')}</button>
              )}
            </div>
          </div>
        ))}
        {error && <div className="studio-error" role="alert">{t(error)}</div>}
        <div ref={endRef} />
      </div>
      <form className="studio-send" onSubmit={send}>
        <textarea
          value={message}
          onChange={e => setMessage(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) send(e);
          }}
          placeholder={t('Tell the AI what you have in mind…')}
          aria-label={t('Message')}
          rows={3}
          disabled={busy}
        />
        <div className="studio-send-actions">
          <button type="submit" disabled={busy || !message.trim()}>{busy ? t('Thinking…') : t('Send')}</button>
          {step.messages.length > 0 && (
            <button type="button" className="secondary" onClick={clear} disabled={busy}>{t('Clear conversation')}</button>
          )}
        </div>
      </form>
    </section>
  );
}
