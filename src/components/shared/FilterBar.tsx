import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
};

/**
 * Contêiner responsivo para filtros de listagem.
 * Cada filho é um controle (input/select). O slot actions reúne as ações
 * secundárias sem competir visualmente com os filtros.
 */
export function FilterBar({ children, actions, className }: Props) {
  // Celular/tablet: só os primeiros filtros (busca/unidade) ficam visíveis;
  // o restante recolhe atrás de "Mais filtros". No PC (xl+) tudo aparece.
  const [expandido, setExpandido] = useState(false);
  return (
    <section
      aria-label="Filtros da listagem"
      className={cn(
        "mb-5 rounded-2xl border border-border/70 bg-card/90 p-3 shadow-sm ring-1 ring-foreground/[0.025] sm:p-4",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={expandido}
        onClick={() => setExpandido((v) => !v)}
        className="mb-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-border/70 bg-background px-3 text-sm font-semibold text-foreground xl:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {expandido ? "Ocultar filtros" : "Mais filtros"}
        </span>
        <ChevronDown
          className={`h-4 w-4 transition-transform ${expandido ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-end">
        <div
          className={
            "grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 " +
            (expandido ? "" : "[&>*:nth-child(n+2)]:hidden md:[&>*:nth-child(2)]:block xl:[&>*:nth-child(n+3)]:block")
          }
        >
          {children}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border/60 pt-3 xl:border-t-0 xl:pt-0">
            {actions}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Helper para padronizar campo de filtro: rótulo + controle.
 * Uso: <FilterBar.Field label="Unidade"><Select .../></FilterBar.Field>
 */
function FilterBarField({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

FilterBar.Field = FilterBarField;

export default FilterBar;
