'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error';

interface Options<T> {
  value: T;
  enabled: boolean;
  /** Persists the value. Calls never overlap. */
  save: (value: T) => Promise<void>;
  delay?: number;
}

/**
 * Debounced auto-save. Saves `value` `delay` ms after it stops changing,
 * serializes concurrent saves and warns before leaving with unsaved changes.
 */
export function useAutosave<T>({ value, enabled, save, delay = 1200 }: Options<T>) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState('');
  const lastSaved = useRef<string | null>(null);
  const latest = useRef(value);
  const saveRef = useRef(save);
  const running = useRef(false);
  const again = useRef(false);

  latest.current = value;
  saveRef.current = save;

  const run = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    const snapshot = JSON.stringify(latest.current);
    if (snapshot === lastSaved.current) return;

    running.current = true;
    setStatus('saving');
    try {
      await saveRef.current(latest.current);
      lastSaved.current = snapshot;
      setError('');
      setStatus(JSON.stringify(latest.current) === snapshot ? 'saved' : 'unsaved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
      setStatus('error');
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        void run();
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (JSON.stringify(value) === lastSaved.current) return;
    setStatus(s => (s === 'saving' ? s : 'unsaved'));
    const t = setTimeout(run, delay);
    return () => clearTimeout(t);
  }, [value, enabled, delay, run]);

  useEffect(() => {
    if (!enabled || (status !== 'unsaved' && status !== 'saving')) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [enabled, status]);

  /** Marks a value as already persisted (e.g. right after loading it). */
  const markSaved = useCallback((v: T) => {
    lastSaved.current = JSON.stringify(v);
    setStatus('saved');
    setError('');
  }, []);

  /** Forgets the saved state (e.g. for a brand-new document). */
  const reset = useCallback(() => {
    lastSaved.current = null;
    setStatus('idle');
    setError('');
  }, []);

  return { status, error, markSaved, reset, saveNow: run };
}
