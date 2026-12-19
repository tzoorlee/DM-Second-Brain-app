'use client';

import { SetStateAction, useCallback, useEffect, useState } from 'react';
import type { CampaignLanguage } from '../utils/campaign-language';
import { draftKey, readDraft, takeDraft } from '../utils/session-notes';

interface Draft {
  title: string;
  notes: string;
  // Changed in this tab, so to be stored. What comes from another tab is never written
  // back: it could overwrite what was typed there in the meantime.
  local: boolean;
}

const stored = (vault: string) => {
  try {
    return takeDraft(localStorage, vault);
  } catch {
    // Storage can be unavailable (private window, blocked site data)
    return { title: '', notes: '' };
  }
};

// The session notes shared by the dashboard and the table screen: a draft kept in this
// browser and in step between tabs, saved as the next recap in raw/sessions/.
// `ready` is true once a campaign is open.
export function useSessionNotes(ready: boolean, onSaved?: () => void) {
  const [draft, setDraft] = useState<Draft>({ title: '', notes: '', local: false });
  // The number the next recap will get; null until known
  const [sessionNum, setSessionNum] = useState<number | null>(null);
  // The campaign these notes are for; null until known
  const [vault, setVault] = useState<string | null>(null);
  // The campaign's, for what the app writes in the notes
  const [language, setLanguage] = useState<CampaignLanguage>('en');
  const [status, setStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' });
  const [saving, setSaving] = useState(false);
  // After a recap is saved, the way to turn it into wiki pages
  const [saved, setSaved] = useState(false);

  // `restore`: with the draft kept for this campaign. Notes already typed stay, below it.
  const loadSessionNum = useCallback(async (restore = false) => {
    try {
      const data = await (await fetch('/api/session')).json();
      if (!data.nextSessionNum) return;
      setSessionNum(data.nextSessionNum);
      setLanguage(data.language);
      setVault(data.vault);
      const kept = restore ? stored(data.vault) : { title: '', notes: '' };
      setDraft(d => ({
        title: kept.title || data.title,
        notes: kept.notes && d.notes ? `${kept.notes.trimEnd()}\n${d.notes}` : kept.notes || d.notes,
        local: d.local,
      }));
    } catch (e: unknown) {
      console.error('Failed to load next session number', e);
    }
  }, []);

  // Restore any draft, then load the next session number
  useEffect(() => {
    if (!ready) return;
    const init = async () => loadSessionNum(true);
    init();
  }, [ready, loadSessionNum]);

  // Keep the draft in this browser while notes are unsaved
  useEffect(() => {
    if (!draft.local || vault === null) return;
    try {
      if (draft.notes.trim()) localStorage.setItem(draftKey(vault), JSON.stringify({ title: draft.title, notes: draft.notes }));
      else localStorage.removeItem(draftKey(vault));
    } catch {
      // Storage can be unavailable
    }
  }, [draft, vault]);

  // Another tab changed the notes, or saved the recap
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (vault === null || e.key !== draftKey(vault)) return;
      setDraft({ ...readDraft(e.newValue), local: false });
      if (e.newValue === null) loadSessionNum();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [loadSessionNum, vault]);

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
        body: JSON.stringify({ title: draft.title, content: draft.notes, ...(vault === null ? {} : { vault }) }),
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

  return { title: draft.title, setTitle, notes: draft.notes, setNotes, sessionNum, language, saving, saved, status, save };
}

export type SessionNotes = ReturnType<typeof useSessionNotes>;
