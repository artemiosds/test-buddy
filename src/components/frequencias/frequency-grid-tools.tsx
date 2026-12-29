import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Keyboard, SearchX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PastePlan } from "@/lib/frequency-paste";

export function FrequencyGridTools({ compact, onCompactChange, pendingOnly, onPendingChange, pdfCompact, onPdfCompactChange, count, totalCount, issueCount = 0, issuePositionLabel, onPreviousIssue, onNextIssue, filters, actions, atualizando = false }: {
  compact: boolean; onCompactChange: (value: boolean) => void;
  pendingOnly: boolean; onPendingChange: (value: boolean) => void;
  pdfCompact: boolean; onPdfCompactChange: (value: boolean) => void;
  count: number; totalCount: number; issueCount?: number;
  issuePositionLabel?: string;
  onPreviousIssue?: () => void;
  onNextIssue?: () => void;
  /** Search and advanced filters supplied by each sheet. */
  filters?: ReactNode;
  /** Existing official/export menu, kept with the grid actions. */
  actions?: ReactNode;
  /**
   * Troca de unidade/competência/setor (ou primeira carga): a contagem
   * exibida é a da leitura anterior e é rotulada como tal — nunca um
   * "0 profissionais" transitório como se fosse o contexto novo.
   */
  atualizando?: boolean;
}) {
  const countLabel = atualizando
    ? count > 0
      ? `Atualizando… exibindo a leitura anterior (${count} ${count === 1 ? "profissional" : "profissionais"})`
      : "Atualizando profissionais…"
    : count === totalCount
      ? `${count} ${count === 1 ? "profissional" : "profissionais"} no contexto atual`
      : `${count} de ${totalCount} profissionais exibidos`;

  return (
    <section
      aria-label="Ferramentas da grade de frequência"
      className="frequency-grid-tools"
    >
      {filters && <div className="frequency-grid-tools-filter">{filters}</div>}
      <div className="frequency-grid-tools-main">
        <div className="frequency-grid-tools-actions">
          <Button
            type="button"
            size="sm"
            className="h-9 justify-center rounded-lg px-3 text-xs"
            variant={pendingOnly ? "secondary" : "outline"}
            aria-pressed={pendingOnly}
            title={pendingOnly ? "Exibir todas as linhas da folha" : "Mostrar somente linhas rejeitadas ou com apontamento da Gestão"}
            onClick={() => onPendingChange(!pendingOnly)}
          >
            {pendingOnly ? "Todas as linhas" : "Apenas pendências"}{!pendingOnly && issueCount > 0 ? ` · ${issueCount}` : ""}
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9 justify-center rounded-lg px-3 text-xs"
            variant={compact ? "secondary" : "outline"}
            aria-pressed={compact}
            title={compact ? "Mostrar de novo as colunas secundárias (cadastro, observações e conta)" : "Recolher as colunas secundárias para caber mais lançamentos na tela; nenhuma informação é apagada"}
            onClick={() => onCompactChange(!compact)}
          >
            {compact ? "Mostrar colunas secundárias" : "Recolher colunas secundárias"}
          </Button>
          {issueCount > 0 && (
            <div className="inline-flex h-9 items-center gap-1 rounded-lg border border-border/70 bg-background px-1.5">
              <span className="px-1 text-xs tabular-nums text-muted-foreground" aria-live="polite">
                {issuePositionLabel ?? `${issueCount} pendências`}
              </span>
              <Button type="button" size="sm" variant="ghost" className="h-8 rounded-md px-2 text-xs" onClick={onPreviousIssue} disabled={!onPreviousIssue}>Anterior</Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 rounded-md px-2 text-xs" onClick={onNextIssue} disabled={!onNextIssue}>Próxima</Button>
            </div>
          )}
          <label className="frequency-grid-tools-pdf-toggle inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs">
            <input type="checkbox" className="h-3.5 w-3.5 shrink-0 accent-primary" checked={pdfCompact} onChange={event => onPdfCompactChange(event.target.checked)} />
            <span className="font-medium text-foreground">PDF Oficial compacto</span>
          </label>
          {actions && <div className="frequency-grid-tools-export">{actions}</div>}
        </div>
        <div className="frequency-grid-tools-meta">
          <span className="frequency-grid-tools-count" role="status" aria-live="polite">
            {countLabel}
          </span>
          <details className="frequency-grid-tools-shortcuts group relative">
            <summary className="flex h-9 cursor-pointer list-none items-center rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <Keyboard className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Atalhos de teclado
            </summary>
            <p className="frequency-grid-tools-shortcuts-content absolute right-0 top-full z-40 mt-1 w-80 rounded-lg border border-border bg-popover p-3 text-xs leading-relaxed text-popover-foreground shadow-lg">
              Enter avança pela coluna e confirma a última célula · Tab percorre os campos editáveis e sai no fim · Setas movem o foco · PageUp/PageDown saltam 10 linhas · Alt+D lança 30 dias e avança · Alt+F soma 1 falta e avança · Ctrl+Enter copia o valor da linha acima · Ctrl+K busca por nome · Ctrl+V confere colagens em lote.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}


/** Marca visual e semanticamente a linha que ainda aguarda confirmação do autosave. */
export function FrequencyPendingIndicator({ pending }: { pending: boolean }) {
  if (!pending) return null;
  return (
    <>
      <span
        className="frequency-grid-dirty-indicator"
        title="Alterações aguardando salvamento"
        aria-hidden="true"
      />
      <span className="sr-only">Este profissional possui alterações aguardando salvamento.</span>
    </>
  );
}

export function FrequencyGridState({ mode, title, description, filtered = false, actionLabel, onAction }: {
  mode: "loading" | "error" | "empty";
  title: string;
  description: string;
  filtered?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const StateIcon = mode === "error" ? AlertTriangle : filtered ? SearchX : Users;

  return (
    <div
      className="frequency-grid-state-content"
      data-state={mode}
      data-filtered={filtered ? "true" : undefined}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {mode === "loading"
        ? <span className="frequency-grid-state-spinner" aria-hidden="true" />
        : <StateIcon className="frequency-grid-state-icon" aria-hidden="true" /> }
      <div className="min-w-0 text-left">
        <p className="frequency-grid-state-title">{title}</p>
        <p className="frequency-grid-state-description">{description}</p>
        {actionLabel && onAction && (
          <Button type="button" size="sm" variant="outline" className="mt-2 h-8 rounded-lg px-3 text-xs" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

export function FrequencyPasteReview({ plan, onCancel, onConfirm, rowName, fieldName }: {
  plan: PastePlan | null; onCancel: () => void; onConfirm: () => void;
  rowName: (id: string) => string; fieldName: (field: string) => string;
}) {
  const [previewPage, setPreviewPage] = useState(0);
  const pageSize = 100;
  const totalChanges = plan?.changes.length ?? 0;
  const pageCount = Math.ceil(totalChanges / pageSize);
  const currentPage = Math.min(previewPage, Math.max(0, pageCount - 1));
  const startIndex = currentPage * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalChanges);
  const visibleChanges = plan?.changes.slice(startIndex, endIndex) ?? [];

  useEffect(() => {
    setPreviewPage(0);
  }, [plan]);

  return <Dialog open={!!plan} onOpenChange={open => { if (!open) onCancel(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Conferir preenchimento em lote</DialogTitle>
        <DialogDescription>Confira antes de aplicar. A confirmação envia as alterações pela mesma fila de salvamento da folha.</DialogDescription></DialogHeader>
      {plan && <>
        <p className="text-sm">{plan.changes.length} campos em {new Set(plan.changes.map(change => change.rowId)).size} profissionais. {plan.skipped > 0 && plan.skipped + " células fora da seleção ou bloqueadas foram ignoradas."}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
          <p className="text-xs font-medium tabular-nums text-muted-foreground" aria-live="polite">
            {totalChanges > 0
              ? "Exibindo " + (startIndex + 1) + "–" + endIndex + " de " + totalChanges + " alterações"
              : "Nenhuma alteração identificada para aplicar"}
            {totalChanges > pageSize ? " · Página " + (currentPage + 1) + " de " + pageCount : ""}
          </p>
          {pageCount > 1 && (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 rounded-lg px-2.5 text-xs"
                aria-label="Página anterior de alterações"
                onClick={() => setPreviewPage(current => Math.max(0, current - 1))}
                disabled={currentPage === 0}
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Anterior
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 rounded-lg px-2.5 text-xs"
                aria-label="Próxima página de alterações"
                onClick={() => setPreviewPage(current => Math.min(pageCount - 1, current + 1))}
                disabled={endIndex >= totalChanges}
              >
                Próxima
                <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
        <div className="max-h-72 overflow-auto rounded-md border">
          <table className="w-full text-left text-sm" aria-label="Prévia das alterações da colagem">
            <thead className="sticky top-0 bg-muted"><tr><th className="p-2">Profissional / Campo</th><th className="p-2">Atual</th><th className="p-2">Novo</th></tr></thead>
            <tbody>
              {visibleChanges.length > 0
                ? visibleChanges.map((change, i) => (
                  <tr key={startIndex + i} className="border-t">
                    <td className="p-2">{rowName(change.rowId)}<span className="block text-xs text-muted-foreground">{fieldName(change.field)}</span></td>
                    <td className="p-2">{change.before || "0"}</td>
                    <td className="p-2 font-medium">{change.value || "0"}</td>
                  </tr>
                ))
                : <tr><td colSpan={3} className="p-4 text-center text-sm text-muted-foreground">Nenhuma alteração precisa ser aplicada.</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
      <DialogFooter><Button variant="outline" onClick={onCancel}>Cancelar</Button><Button onClick={onConfirm} disabled={!plan?.changes.length}>Confirmar e salvar alterações</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
