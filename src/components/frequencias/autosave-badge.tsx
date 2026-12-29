import { AlertCircle, Check, Loader2, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AutosaveStatus } from "@/hooks/use-autosave-folha";
import { useEffect, useState } from "react";

type Props = {
  status: AutosaveStatus;
  onRetry?: () => void;
  className?: string;
};

/** Indicador acessível do estado real da fila de autosave e da conexão do navegador. */
export function AutosaveBadge({ status, onRetry, className }: Props) {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (status === "idle") return null;

  const base =
    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors";

  if (status === "pending") {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-autosave-status="pending"
        data-network={online ? "online" : "offline"}
        className={cn(base, "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400", className)}
      >
        {online
          ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          : <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
        }
        {online ? "Alterações aguardando salvamento" : "Sem conexão — alterações pendentes"}
      </span>
    );
  }

  if (status === "saving") {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-autosave-status="saving"
        data-network={online ? "online" : "offline"}
        className={cn(base, "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400", className)}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        {online ? "Salvando alterações no servidor..." : "Salvamento em andamento — conexão indisponível"}
        {!online && <WifiOff className="h-3.5 w-3.5" aria-hidden="true" /> }
      </span>
    );
  }

  if (status === "saved") {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-autosave-status="saved"
        className={cn(base, "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", className)}
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Todas as alterações confirmadas pelo servidor
      </span>
    );
  }

  const retryLabel = online
    ? "Erro ao salvar alterações — tentar novamente"
    : "Falha ao salvar — reconecte para tentar novamente";

  return (
    <button
      type="button"
      onClick={() => { if (online) void onRetry?.(); }}
      disabled={!online || !onRetry}
      title={online ? "Tentar salvar novamente" : "Reconecte o dispositivo para liberar a nova tentativa"}
      data-autosave-status="error"
      data-network={online ? "online" : "offline"}
      className={cn(
        base,
        "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20",
        "disabled:cursor-not-allowed disabled:opacity-80 disabled:hover:bg-destructive/10",
        className,
      )}
      aria-live="assertive"
      aria-atomic="true"
    >
      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
      {retryLabel}
      {!online && <WifiOff className="h-3.5 w-3.5" aria-hidden="true" /> }
    </button>
  );
}
