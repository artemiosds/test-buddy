import { useCallback, useRef } from "react";

/** Resolve the destination only after persistence, using the latest visible list. */
export function useConfirmedNavigation<T extends { id: string }>(options: {
  items: T[]; currentId?: string | null; select: (item: T) => void; flush: () => Promise<boolean>;
}) {
  const latest = useRef(options);
  latest.current = options;
  const moving = useRef(false);
  const index = options.items.findIndex(item => item.id === options.currentId);
  const move = useCallback(async (direction: -1 | 1) => {
    if (moving.current) return;
    moving.current = true;
    const source = latest.current.currentId;
    try {
      if (!(await latest.current.flush())) throw new Error("As alterações ainda não foram confirmadas. O profissional atual foi mantido.");
      const current = latest.current;
      if (current.currentId !== source) return;
      const position = current.items.findIndex(item => item.id === source);
      const next = position >= 0 ? current.items[position + direction] : undefined;
      if (next) current.select(next);
    } finally { moving.current = false; }
  }, []);
  return { position: index < 0 ? 0 : index + 1, total: options.items.length,
    canPrevious: index > 0, canNext: index >= 0 && index + 1 < options.items.length, move };
}
