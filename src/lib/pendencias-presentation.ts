export type PendenciaOrdem = "recentes" | "prioridade" | "prazo";
type Item = { prioridade?: string | null; prazo?: string | null };
const priorities: Record<string, number> = { critica: 4, alta: 3, media: 2, baixa: 1 };
const due = (value?: string | null) => { const time = value ? Date.parse(value) : NaN; return Number.isFinite(time) ? time : Infinity; };

/** Sort only the fetched page, preserving server pagination and filters. */
export function ordenarPendenciasPagina<T extends Item>(items: readonly T[], order: PendenciaOrdem): T[] {
  if (order === "recentes") return [...items];
  return [...items].sort((a, b) => {
    const priority = (priorities[b.prioridade ?? ""] ?? 0) - (priorities[a.prioridade ?? ""] ?? 0);
    const deadline = due(a.prazo) === due(b.prazo) ? 0 : due(a.prazo) < due(b.prazo) ? -1 : 1;
    return order === "prioridade" ? priority || deadline : deadline || priority;
  });
}
