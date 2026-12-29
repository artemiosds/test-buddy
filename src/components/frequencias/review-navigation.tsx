import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export type ReviewNavigationProps = {
  position: number; total: number; canPrevious: boolean; canNext: boolean;
  move: (direction: -1 | 1) => Promise<void>;
};

export function ReviewNavigation({ navigation, disabled, nextLabel = "Próximo", onBusyChange, itemLabel = "Folha" }: {
  navigation: ReviewNavigationProps;
  disabled?: boolean;
  nextLabel?: string;
  onBusyChange?: (busy: boolean) => void;
  itemLabel?: "Folha" | "Profissional";
}) {
  const [busy, setBusy] = useState(false);
  const sectionLabel = itemLabel === "Profissional"
    ? "Navegação entre profissionais"
    : "Navegação entre folhas para revisão";
  const heading = itemLabel === "Profissional" ? "Fila de profissionais" : "Fila de revisão";
  const progressLabel = itemLabel === "Profissional"
    ? "Progresso da navegação de profissionais"
    : "Progresso da revisão";
  const itemPosition = `${itemLabel} ${navigation.position} de ${navigation.total}`;
  const lock = useRef(false);
  const progress = navigation.total > 0
    ? Math.min(100, Math.max(0, (navigation.position / navigation.total) * 100))
    : 0;
  const move = async (direction: -1 | 1) => {
    if (disabled || lock.current) return;
    lock.current = true; setBusy(true); onBusyChange?.(true);
    try { await navigation.move(direction); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível avançar. Confira o salvamento."); }
    finally { lock.current = false; setBusy(false); onBusyChange?.(false); }
  };
  return (
    <section aria-label={sectionLabel} className="space-y-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{heading}</p>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {navigation.total > 0 ? itemPosition : itemLabel === "Profissional" ? "Nenhum profissional na fila" : "Nenhuma folha na fila"}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-10 rounded-xl px-3"
            disabled={disabled || busy || !navigation.canPrevious}
            onClick={() => void move(-1)}
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Anterior
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-10 rounded-xl px-3"
            disabled={disabled || busy || !navigation.canNext}
            onClick={() => void move(1)}
          >
            {busy ? "Confirmando salvamento…" : nextLabel}
            {!busy && <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div
          className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={progressLabel}
          aria-valuemin={0}
          aria-valuemax={navigation.total}
          aria-valuenow={Math.min(navigation.total, Math.max(0, navigation.position))}
          aria-valuetext={navigation.total > 0 ? itemPosition : "Fila vazia"}
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${progress}%` }} />
        </div>
        <span className="w-11 shrink-0 text-right text-xs font-semibold tabular-nums text-muted-foreground">
          {Math.round(progress)}%
        </span>
      </div>
    </section>
  );
}
