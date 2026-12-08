'use client';

import { SetStateAction, useCallback, useEffect, useState } from 'react';
import { DRAFT_KEY, readDraft } from '../utils/session-notes';

interface Draft {
  title: string;
  notes: string;
  // Changed in this tab, so to be stored. What comes from another tab is never written
  // back: it could overwrite what was typed there in the meantime.
  local: boolean;
}

const stored = () => {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    // Storage can be unavailable (private window, blocked site data)
    return null;
  }
};

// The session notes shared by the dashboard and the table screen: a draft kept in this
// browser and in step between tabs, saved as the next recap in raw/sessions/.
// `ready` is true once a campaign is open.
export function useSessionNotes(ready: boolean, onSaved?: () => void) {
  const [draft, setDraft] = useState<Draft>({ title: '', notes: '', local: false });
  // The number the next recap will get; null until known
  const [sessionNum, setSessionNum] = useState<number | null>(null);
  const [status, setStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' });
  const [saving, setSaving] = useState(false);
  // After a recap is saved, the way to turn it into wiki pages
  const [saved, setSaved] = useState(false);

  const loadSessionNum = useCallback(async (keepTitle?: string) => {
    try {
      const data = await (await fetch('/api/session')).json();
      if (!data.nextSessionNum) return;
      setSessionNum(data.nextSessionNum);
      setDraft(d => ({ ...d, title: keepTitle || `Session ${String(data.nextSessionNum).padStart(2, '0')} — Untitled` }));
    } catch (e: unknown) {
      console.error('Failed to load next session number', e);
    }
  }, []);

  // Restore any draft, then load the next session number
  useEffect(() => {
    if (!ready) return;
    const init = async () => {
      const { title, notes } = readDraft(stored());
      if (notes) setDraft({ title, notes, local: false });
      await loadSessionNum(notes ? title : undefined);
    };
    init();
  }, [ready, loadSessionNum]);

  // Keep the draft in this browser while notes are unsaved
  useEffect(() => {
    if (!draft.local) return;
    try {
      if (draft.notes.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: draft.title, notes: draft.notes }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Storage can be unavailable
    }
  }, [draft]);

  // Another tab changed the notes, or saved the recap
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== DRAFT_KEY) return;
      setDraft({ ...readDraft(e.newValue), local: false });
      if (e.newValue === null) loadSessionNum();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [loadSessionNum]);

  const setTitle = (title: string) => setDraft(d => ({ ...d, title, local: true }));
  const setNotes = (next: SetStateAction<string>) =>
    setDraft(d => ({ ...d, notes: typeof next === 'function' ? next(d.notes) : next, local: true }));

  const save = async () => {
    if (saving) return;
    if (!draft.notes.trim()) {
      setStatus({ type: 'error', message: 'Session notes cannot be empty!' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: draft.title, content: draft.notes }),
      });
      const data = await res.json();
      if (data.success) {
        setStatus({ type: 'success', message: `Saved successfully as ${data.fileName}!` });
        setSaved(true);
        setNotes('');
        loadSessionNum();
        onSaved?.();
        setTimeout(() => setStatus({ type: null, message: '' }), 5000);
      } else {
        setStatus({ type: 'error', message: data.error || 'Failed to save session' });
      }
    } catch (e: unknown) {
      setStatus({ type: 'error', message: (e as Error).message || 'Server error saving session' });
    } finally {
      setSaving(false);
    }
  };

  return { title: draft.title, setTitle, notes: draft.notes, setNotes, sessionNum, saving, saved, status, save };
}

export type SessionNotes = ReturnType<typeof useSessionNotes>;
