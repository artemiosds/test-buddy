import { Link } from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, ClipboardList, LayoutGrid, Users } from "lucide-react";
import { ALL_UNITS } from "@/lib/unidade-escopo";
import { usePermissions } from "@/hooks/use-permissions";
import { cn } from "@/lib/utils";
import { frequencyTabSearch, type FrequencyWorkspaceTab } from "@/lib/frequency-workspace";

export function FrequencyWorkspaceNav({ active, competenciaId, unidadeId, setores, embedded = false, variant = "cards" }: {
  active: FrequencyWorkspaceTab; competenciaId?: string; unidadeId?: string; setores?: string[];
  /** Render inside the shared context panel instead of creating a second card. */
  embedded?: boolean;
  /** Compact horizontal pills for the shared workspace command bar. */
  variant?: "cards" | "compact";
}) {
  const { has } = usePermissions();
  const canOpenApprovals = has("frequencia.aprovar");
  const canManagePendencias = has("pendencia.gerenciar");
  const hasRelatedFlows = canOpenApprovals || canManagePendencias;
  const tabs = [
    { id: "geral", label: "Visão geral", description: "Folhas e pendências", Icon: LayoutGrid },
    { id: "efetivos", label: "Efetivos", description: "Lançamento e conferência", Icon: ClipboardList },
    { id: "contratados", label: "Contratados", description: "Lançamento e conferência", Icon: ClipboardList },
    ...(has("profissional.visualizar") ? [{
      id: "profissionais",
      label: "Consultar profissionais",
      description: "Cadastro e histórico",
      Icon: Users,
    }] : []),
  ] as const;

  if (variant === "compact") {
    return (
      <nav aria-label="Gestão de Frequências" data-layout="compact" className="flex min-w-0 flex-wrap items-center gap-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {tabs.map(tab => (
            <Link
              key={tab.id}
              to="/frequencias"
              search={frequencyTabSearch(tab.id as FrequencyWorkspaceTab, { competenciaId, unidadeId, setores })}
              aria-current={active === tab.id ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active === tab.id
                  ? "border-primary/30 bg-primary/15 text-primary"
                  : "border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <tab.Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label === "Visão geral" ? "Visão geral" : tab.label}</span>
            </Link>
          ))}
        </div>
        {hasRelatedFlows && (
          <div className="ml-auto flex items-center gap-1 border-l border-border/60 pl-2">
            {canOpenApprovals && (
              <Link
                to="/aprovacoes"
                search={{
                  competencia: competenciaId || undefined,
                  status: "todas",
                  unidade: unidadeId && unidadeId !== ALL_UNITS ? unidadeId : "todas",
                  tipo: "todos",
                  q: "",
                  de: "",
                  ate: "",
                  pagina: 1,
                  visao: "tabela",
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Aprovações
              </Link>
            )}
            {canManagePendencias && (
              <Link
                to="/pendencias"
                search={unidadeId && unidadeId !== ALL_UNITS ? { unidade_id: unidadeId } : {}}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AlertCircle className="h-3.5 w-3.5 text-warning-soft-foreground" aria-hidden="true" />
                Pendências
              </Link>
            )}
          </div>
        )}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Gestão de Frequências"
      data-layout={embedded ? "embedded" : "standalone"}
      className={cn(
        embedded ? "min-w-0" : "rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold tracking-tight text-foreground">
            {embedded ? "Módulos da frequência" : "Área de trabalho"}
          </h2>
          {!embedded && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Troque de módulo mantendo a competência e a unidade selecionadas.
            </p>
          )}
        </div>
        <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
          {tabs.length} módulos
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {tabs.map(tab => (
          <Link
            key={tab.id}
            to="/frequencias"
            search={frequencyTabSearch(tab.id as FrequencyWorkspaceTab, { competenciaId, unidadeId, setores })}
            aria-current={active === tab.id ? "page" : undefined}
            className={cn(
              "group relative flex min-h-[4.5rem] min-w-0 items-center gap-2.5 overflow-hidden rounded-xl border px-2.5 py-2.5 text-left transition-[border-color,background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-3 sm:px-3",
              active === tab.id
                ? "border-primary/45 bg-primary/[0.06] text-foreground shadow-sm ring-1 ring-primary/10"
                : "border-border/65 bg-muted/25 text-muted-foreground hover:border-primary/25 hover:bg-muted/55 hover:text-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary transition-opacity",
                active === tab.id ? "opacity-100" : "opacity-0",
              )}
            />
            <span className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
              active === tab.id
                ? "bg-primary/10 text-primary"
                : "bg-background text-muted-foreground group-hover:bg-card group-hover:text-foreground",
            )}>
              <tab.Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-tight text-foreground">
                {tab.label}
              </span>
              <span className="mt-1 block text-[11px] leading-tight text-muted-foreground">
                {tab.description}
              </span>
            </span>
            {active === tab.id && (
              <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-1 text-[9px] font-semibold text-primary sm:px-2 sm:text-[10px]">
                Atual
              </span>
            )}
          </Link>
        ))}
      </div>
      {hasRelatedFlows && (
        <div
          className="mt-3 flex flex-col gap-2 border-t border-border/60 pt-3 sm:flex-row sm:items-center sm:justify-between"
          aria-label="Acessos institucionais relacionados"
        >
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Fluxos institucionais
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {canOpenApprovals && (
              <Link
                to="/aprovacoes"
                search={{
                  competencia: competenciaId || undefined,
                  status: "todas",
                  unidade: unidadeId && unidadeId !== ALL_UNITS ? unidadeId : "todas",
                  tipo: "todos",
                  q: "",
                  de: "",
                  ate: "",
                  pagina: 1,
                  visao: "tabela",
                }}
                className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/30 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Central de Aprovações
              </Link>
            )}
            {canManagePendencias && (
              <Link
                to="/pendencias"
                search={unidadeId && unidadeId !== ALL_UNITS ? { unidade_id: unidadeId } : {}}
                className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/30 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AlertCircle className="h-3.5 w-3.5 text-warning-soft-foreground" aria-hidden="true" />
                Pendências institucionais
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
