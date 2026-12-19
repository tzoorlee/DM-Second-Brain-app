'use client';

import Link from 'next/link';
import React, { useRef, useState } from 'react';
import { getCaretCoordinates } from '../utils/caret';
import type { EntitySummary } from '../utils/search';
import { getTypeColor } from '../utils/types';
import type { SessionNotes } from './useSessionNotes';
import { useT } from '../i18n/lang';

const fileBaseName = (relativePath: string) => relativePath.split('/').pop()?.replace(/\.md$/, '') ?? '';

interface NotesPanelProps {
  notes: SessionNotes;
  // Pages offered after "[["
  entities: EntitySummary[];
  // Extra links for the header
  children?: React.ReactNode;
}

// The session note taker, on the dashboard and at the table
export default function NotesPanel({ notes: session, entities, children }: NotesPanelProps) {
  const t = useT();
  const { title, setTitle, notes, setNotes, sessionNum, saving, saved, status, save } = session;
  // Autocomplete state
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<EntitySummary[]>([]);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0);
  const [suggestionTriggerIndex, setSuggestionTriggerIndex] = useState(-1);
  const [suggestionStyle, setSuggestionStyle] = useState<React.CSSProperties>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Ctrl/Cmd+S anywhere in the note taker saves the recap
  const handleNotesKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  };

  // Open the suggestion list just below the caret, or above it near the bottom edge
  const positionSuggestions = (textarea: HTMLTextAreaElement, caretIndex: number) => {
    const editor = editorRef.current;
    if (!editor) return;
    const caret = getCaretCoordinates(textarea, caretIndex);
    const caretTop = textarea.offsetTop + caret.top - textarea.scrollTop;
    const left = Math.max(8, Math.min(textarea.offsetLeft + caret.left, editor.clientWidth - 236));
    const listHeight = 200;
    if (caretTop + caret.lineHeight + listHeight > textarea.offsetTop + textarea.clientHeight) {
      setSuggestionStyle({ left, bottom: editor.clientHeight - caretTop + 4 });
    } else {
      setSuggestionStyle({ left, top: caretTop + caret.lineHeight + 4 });
    }
  };

  // Textarea key listener for autocomplete triggers
  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setNotes(val);

    const selectionStart = e.target.selectionStart;
    const textBeforeCursor = val.slice(0, selectionStart);

    // Look for last occurrences of "[[" to see if cursor is typing a link
    const lastTrigger = textBeforeCursor.lastIndexOf('[[');
    const lastClosing = textBeforeCursor.lastIndexOf(']]');

    if (lastTrigger !== -1 && lastTrigger > lastClosing && !textBeforeCursor.slice(lastTrigger).includes('\n')) {
      const searchStr = textBeforeCursor.slice(lastTrigger + 2).toLowerCase();
      setSuggestionTriggerIndex(lastTrigger);

      // Titles that start with what was typed come first
      const filtered = entities
        .filter(ent => ent.title.toLowerCase().includes(searchStr) || ent.relativePath.toLowerCase().includes(searchStr))
        .sort((a, b) => Number(b.title.toLowerCase().startsWith(searchStr)) - Number(a.title.toLowerCase().startsWith(searchStr)));

      if (filtered.length > 0) {
        setSuggestions(filtered.slice(0, 8));
        setShowSuggestions(true);
        setActiveSuggestionIndex(0);
        positionSuggestions(e.target, lastTrigger);
      } else {
        setShowSuggestions(false);
      }
    } else {
      setShowSuggestions(false);
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSuggestions && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveSuggestionIndex(prev => (prev + 1) % suggestions.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveSuggestionIndex(prev => (prev - 1 + suggestions.length) % suggestions.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertSuggestion(suggestions[activeSuggestionIndex]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setShowSuggestions(false);
      }
    }
  };

  const insertSuggestion = (entity: EntitySummary) => {
    const val = notes;
    const cursorPosition = textareaRef.current?.selectionStart || 0;

    // Extract base filename (without path or extension) to link cleanly
    const baseName = fileBaseName(entity.relativePath) || entity.title;

    const before = val.slice(0, suggestionTriggerIndex);
    const after = val.slice(cursorPosition);
    const insertedLink = `[[${baseName}]]`;

    const newText = before + insertedLink + after;
    setNotes(newText);
    setShowSuggestions(false);

    // Set cursor focus back and position it after the inserted link
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const newCursorPos = suggestionTriggerIndex + insertedLink.length;
        textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  };

  const wordCount = notes.trim() ? notes.trim().split(/\s+/).length : 0;

  return (
    <div className="notes-panel" onKeyDown={handleNotesKeyDown}>
       <div className="panel-header">
        <h2 style={{ fontSize: '18px', color: '#f87171' }}>{t('✍️ Session Note Taker')}</h2>
<span className="notes-header-side">{children}<span className="badge" style={{ background: 'rgba(239, 68, 68, 0.12)', color: '#f87171', fontSize: '11px' }}>
          {t.x('Next: Session {number}', { number: String(sessionNum ?? 1).padStart(2, '0') })}
        </span></span>
      </div>
      <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <label htmlFor="session-title" className="field-label">{t('Session Title')}</label>
          <input
            id="session-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('Session {number} — e.g. Battle of the Crypt', { number: String(sessionNum ?? 1).padStart(2, '0') })}
          />
        </div>

        <div ref={editorRef} style={{ flex: 1, minHeight: '220px', display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <label htmlFor="session-notes" className="field-label">{t('Raw Recap Notes (Markdown)')}</label>

          <textarea
            id="session-notes"
            ref={textareaRef}
            value={notes}
            onChange={handleTextareaChange}
            onKeyDown={handleTextareaKeyDown}
            onBlur={() => setShowSuggestions(false)}
            onScroll={() => setShowSuggestions(false)}
            placeholder={t('Use [[NPC Name]] or [[Location]] to link entities as you write. Autocomplete will pop up as you type \'[[\'.')}
            aria-autocomplete="list"
            aria-controls="wikilink-suggestions"
            style={{
              flex: 1,
              resize: 'none',
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              lineHeight: '1.6',
              padding: '12px'
            }}
          />

          {/* Autocomplete suggestions, anchored at the caret */}
          {showSuggestions && suggestions.length > 0 && (
            <div id="wikilink-suggestions" role="listbox" className="suggestions" style={suggestionStyle}>
              {suggestions.map((entity, idx) => (
                <div
                  key={entity.relativePath}
                  role="option"
                  aria-selected={idx === activeSuggestionIndex}
                  className={`suggestion${idx === activeSuggestionIndex ? ' active' : ''}`}
                  // mousedown, not click: the textarea must keep focus
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertSuggestion(entity);
                  }}
                  onMouseEnter={() => setActiveSuggestionIndex(idx)}
                >
                  <span style={{ fontWeight: 500 }}>{entity.title}</span>
                  <span style={{ fontSize: '9px', color: getTypeColor(entity.frontmatter.type), alignSelf: 'center', textTransform: 'uppercase', fontWeight: 700 }}>
                    {t(entity.frontmatter.type ?? '')}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
            <span>{t.n(wordCount, '{n} word', '{n} words')}{wordCount > 0 && ` ${t('· draft kept in this browser')}`}</span>
            <span>{t.x('{link} link · {ctrl}+{key} save', { link: <kbd>[[</kbd>, ctrl: <kbd>Ctrl</kbd>, key: <kbd>S</kbd> })}</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button
            type="button"
            onClick={save}
            disabled={saving || !notes.trim()}
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, #a855f7 0%, #9333ea 100%)',
              color: '#fff',
              fontWeight: 'bold',
              padding: '12px',
              ...(saving || !notes.trim() ? { opacity: 0.5, cursor: 'not-allowed' } : {})
            }}
          >
            {saving ? t('Saving…') : t('💾 Save Session Recap')}
          </button>

          {status.type && (
            <div
              className="animate-fade-in"
              role="status"
              style={{
                fontSize: '12px',
                padding: '8px 12px',
                borderRadius: '6px',
                background: status.type === 'success' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                border: `1px solid ${status.type === 'success' ? 'var(--success)' : 'var(--danger)'}`,
                color: status.type === 'success' ? 'var(--success)' : 'var(--danger)',
                textAlign: 'center'
              }}
            >
              {t(status.message)}
            </div>
          )}
          {saved && (
            <Link href="/ingest" className="ingest-now-link">{t('Ingest it now →')}</Link>
          )}
        </div>
      </div>
    </div>
  );
}
