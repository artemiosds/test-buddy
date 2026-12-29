import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";
import { TableSkeleton } from "./Skeletons";

export type DataTableColumn<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  className?: string;
  headerClassName?: string;
};

type Props<T> = {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T, index: number) => string;
  loading?: boolean;
  /** Número de linhas do skeleton quando loading é true. */
  skeletonRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  /** Constrói uma área de rolagem própria para manter o cabeçalho visível. */
  stickyHeader?: boolean;
  /** Nome acessível da região rolável quando stickyHeader está ativo. */
  stickyHeaderLabel?: string;
  onRowClick?: (row: T) => void;
};

/**
 * Tabela simples e reutilizável. Não faz paginação nem sort — o dono decide.
 * Apresentação compacta, leitura por linhas e cabeçalho visualmente estável.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  loading,
  skeletonRows = 5,
  emptyTitle = "Nenhum registro",
  emptyDescription,
  stickyHeader = false,
  stickyHeaderLabel = "Tabela de dados",
  onRowClick,
}: Props<T>) {
  if (!loading && rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div
      className={cn(
        "rounded-2xl border border-border/70 bg-card shadow-sm ring-1 ring-foreground/[0.025]",
        stickyHeader
          ? "max-h-[min(68vh,44rem)] overflow-auto overscroll-contain"
          : "overflow-x-auto",
      )}
      role={stickyHeader ? "region" : undefined}
      aria-label={stickyHeader ? stickyHeaderLabel : undefined}
      tabIndex={stickyHeader ? 0 : undefined}
      aria-busy={loading || undefined}
    >
      <table className={cn("w-full border-separate border-spacing-0 text-sm", stickyHeader && "min-w-[820px]")}>
        <thead className="sticky top-0 z-20 bg-muted/95 text-left backdrop-blur-sm">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap border-b border-border/70 px-3 py-3.5 text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground",
                  c.headerClassName,
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        {loading ? (
          <TableSkeleton rows={skeletonRows} columns={columns.length} />
        ) : (
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={getRowKey(row, i)}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={onRowClick ? event => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onRowClick(row);
                  }
                } : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "transition-colors [&:not(:last-child)>td]:border-b [&:not(:last-child)>td]:border-border/50",
                  i % 2 === 1 && "bg-muted/15",
                  onRowClick && "cursor-pointer hover:bg-accent/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn("px-3 py-3.5 align-middle text-foreground/90", c.className)}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

export default DataTable;
