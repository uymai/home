'use client';

// Game state with undo history, a move clock and board width, shared by the
// solitaire boards. Each game supplies its own pure rules.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useCardGame<G>(initial: () => G, isWon: (g: G) => boolean) {
  const [game, setGame] = useState<G>(initial);
  const [history, setHistory] = useState<G[]>([]);
  const [undos, setUndos] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (startedAt === null || finishedAt !== null) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [startedAt, finishedAt]);

  /** Apply a move. Returns false (and changes nothing) for an illegal one. */
  const commit = useCallback(
    (next: G | null, prev: G, record = true) => {
      if (!next) return false;
      if (record) setHistory((h) => [...h, prev]);
      setGame(next);
      const t = Date.now();
      setNow(t);
      setStartedAt((s) => s ?? t);
      if (isWon(next)) setFinishedAt(t);
      return true;
    },
    [isWon],
  );

  const pushHistory = useCallback((g: G) => setHistory((h) => [...h, g]), []);

  const undo = useCallback(() => {
    if (history.length === 0) return;
    setGame(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
    setUndos((n) => n + 1);
    setFinishedAt(null);
  }, [history]);

  const reset = useCallback((g: G) => {
    setGame(g);
    setHistory([]);
    setUndos(0);
    setStartedAt(null);
    setFinishedAt(null);
  }, []);

  const elapsed = startedAt === null ? 0 : (finishedAt ?? now) - startedAt;
  return { game, commit, pushHistory, undo, canUndo: history.length > 0, reset, undos, elapsed, startedAt, finishedAt };
}

/** Width of a board element, kept up to date as the window resizes. */
export function useBoardWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** Ctrl/Cmd+Z calls undo. */
export function useUndoKey(undo: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);
}

/** Share on phones, copy to the clipboard elsewhere. Returns a note to show. */
export async function shareOrCopy(text: string): Promise<string> {
  try {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ text });
      return '';
    }
    await navigator.clipboard.writeText(text);
    return 'Copied to clipboard';
  } catch {
    return 'Could not share — copy the address bar instead';
  }
}

/** First solve of a daily deal, kept in localStorage under `key`. */
export interface DailyRecord {
  moves: number;
  ms: number;
  undos: number;
  score?: number;
}

export function readDaily(key: string): DailyRecord | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as DailyRecord) : null;
  } catch {
    return null;
  }
}

export function saveDaily(key: string, rec: DailyRecord) {
  try {
    if (!readDaily(key)) window.localStorage.setItem(key, JSON.stringify(rec));
  } catch {
    /* storage unavailable — fine */
  }
}
