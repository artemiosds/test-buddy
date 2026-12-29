import type { ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { KPI_CARD_TOKENS, type KpiIconTone } from "./kpi-visual";
export type { KpiIconTone } from "./kpi-visual";

export type KpiTone = "default" | "success" | "danger" | "warning";
export type KpiTrendDirection = "up" | "down" | "flat";


type Props = {
  label: string;
  value: ReactNode;
  /** Texto curto abaixo do valor (dica/contexto). Sinônimo de `description`. */
  hint?: string;
  /** Alias de `hint`, mais explícito. */
  description?: string;
  loading?: boolean;
  icon?: ReactNode;
  /** Tooltip nativo aplicado ao card (title HTML). */
  tooltip?: string;
  /** Indicador de tendência opcional. */
  trend?: { direction: KpiTrendDirection; label?: string };
  /** Slot livre para Badge/StatusBadge no canto superior direito. */
  badge?: ReactNode;
  /** Semântica de cor do valor. */
  tone?: KpiTone;
  /** Cor do círculo que envolve o ícone. Default: "primary". */
  iconTone?: KpiIconTone;
  className?: string;
  onClick?: () => void;
  /** Estado selecionado quando o card funciona como filtro. */
  pressed?: boolean;
};

const TONE_VALUE: Record<KpiTone, string> = {
  default: "",
  success: "text-success",
  danger: "text-destructive",
  warning: "text-warning-soft-foreground",
};

const TREND_ICON: Record<KpiTrendDirection, typeof ArrowUp> = {
  up: ArrowUp,
  down: ArrowDown,
  flat: ArrowRight,
};

const TREND_TONE: Record<KpiTrendDirection, string> = {
  up: "text-success",
  down: "text-destructive",
  flat: "text-muted-foreground",
};

/**
 * Cartão compacto de KPI: rótulo + valor + dica/descrição/badge/trend/tooltip.
 * Não faz nenhuma consulta — recebe valor pronto. É o único componente de KPI
 * do projeto: não crie variantes locais.
 */
export function KpiCard({
  label,
  value,
  hint,
  description,
  loading,
  icon,
  tooltip,
  trend,
  badge,
  tone = "default",
  iconTone = "primary",
  className,
  onClick,
  pressed,
}: Props) {
  const foot = description ?? hint;
  const TrendIcon = trend ? TREND_ICON[trend.direction] : null;
  const accentTone: KpiIconTone = tone === "default" ? iconTone : tone;

  return (
    <Card
      className={cn(
        "group relative isolate overflow-hidden rounded-2xl border-border/70 bg-gradient-to-br from-card via-card to-muted/35 p-5 shadow-sm ring-1 ring-foreground/[0.035] transition-[border-color,box-shadow,background-color] duration-150 motion-reduce:transition-none",
        onClick && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        onClick && "hover:border-primary/30 hover:shadow-md active:shadow-sm",
        pressed && onClick && "border-primary/55 bg-primary/[0.035] shadow-md ring-2 ring-primary/20",
        className,
      )}
      title={tooltip}
      onClick={onClick ? (event) => {
        const interactiveChild = event.target instanceof Element
          ? event.target.closest("a, button, input, select, textarea, [role='button'], [role='link'], [contenteditable='true']")
          : null;
        if (interactiveChild && interactiveChild !== event.currentTarget) return;
        onClick();
      } : undefined}
      aria-pressed={onClick && pressed !== undefined ? pressed : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      } : undefined}
    >
      <span
        aria-hidden="true"
        data-kpi-accent={accentTone}
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r",
          KPI_CARD_TOKENS[accentTone].accent,
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -right-7 -top-8 h-24 w-24 rounded-full transition-transform duration-300 motion-reduce:transition-none group-hover:scale-110",
          KPI_CARD_TOKENS[accentTone].glow,
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="kpi-title text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </span>
          {loading ? (
            <Skeleton className="mt-3 h-9 w-24" />
          ) : (
            <div
              className={cn(
                "kpi-number mt-3 text-3xl font-bold leading-none tracking-tight tabular-nums md:text-[2rem]",
                TONE_VALUE[tone],
              )}
            >
              {value}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {badge}
          {icon && (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-11 w-11 items-center justify-center rounded-xl shadow-sm ring-1 ring-foreground/[0.04] [&>svg]:h-5 [&>svg]:w-5",
                KPI_CARD_TOKENS[iconTone].icon,
              )}
            >
              {icon}
            </span>
          )}
        </div>
      </div>
      {(foot || trend) && (
        <div className="relative mt-4 flex min-h-4 items-center gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
          {trend && TrendIcon && (
            <span className={cn("inline-flex items-center gap-1", TREND_TONE[trend.direction])}>
              <TrendIcon className="h-3 w-3" />
              {trend.label}
            </span>
          )}
          {foot && <span className="kpi-caption">{foot}</span>}
        </div>
      )}
    </Card>
  );
}

export default KpiCard;
