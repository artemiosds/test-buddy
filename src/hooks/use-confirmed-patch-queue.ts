import { useCallback, useRef } from "react";
import { useAutosaveFolha } from "./use-autosave-folha";

/** Keep a patch until the server confirms it; edits arriving in flight remain queued. */
export function useConfirmedPatchQueue<T>({ enabled, save, onError, delay = 800 }: {
  enabled: boolean; save: (value: T) => Promise<void>; onError?: (error: unknown) => void; delay?: number;
}) {
  const pending = useRef(new Map<string, T>());
  const enabledRef = useRef(enabled); enabledRef.current = enabled;
  const saveRef = useRef(save); saveRef.current = save;
  const autosave = useAutosaveFolha({ enabled, delay, onError, run: async () => {
    for (const [key, value] of [...pending.current.entries()]) {
      await saveRef.current(value);
      if (pending.current.get(key) === value) pending.current.delete(key);
    }
    return true;
  } });
  const latest = useRef(autosave); latest.current = autosave;
  const enqueue = useCallback((key: string, value: T) => {
    pending.current.set(key, value);
    latest.current.schedule();
  }, []);
  const flush = useCallback(async () => {
    if (pending.current.size && !enabledRef.current) return false;
    if (pending.current.size && !latest.current.hasPending()) return latest.current.saveNow();
    return latest.current.flush();
  }, []);
  const hasPending = useCallback(() => pending.current.size > 0 || latest.current.hasPending(), []);
  return { enqueue, flush, hasPending, status: autosave.status, retry: autosave.retry };
}
