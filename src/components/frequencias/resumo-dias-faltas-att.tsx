import { Link } from "@tanstack/react-router";
import { ChevronRight, CalendarCheck, CalendarX, Stethoscope, Home } from "lucide-react";
import { useEffect, useState } from "react";

/** Breadcrumb de ações rápidas para as telas de folha. */
export function FolhaBreadcrumb({ current }: { current: string }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px] text-slate-500">
      <Link
        to="/"
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 hover:text-slate-800"
      >
        <Home className="h-3.5 w-3.5" />
        Dashboard
      </Link>
      <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
      <Link
        to="/frequencias"
        className="rounded px-1.5 py-0.5 hover:bg-slate-100 hover:text-slate-800"
      >
        Gestão de Pessoas
      </Link>
      <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
      <span aria-current="page" className="rounded px-1.5 py-0.5 font-medium text-slate-800">{current}</span>
    </nav>
  );
}

type Val = { dias: number; faltas: number; att: number };

export function ResumoDiasFaltasAtt({
  totais,
  selecionado,
  variant = "cards",
}: {
  totais: Val;
  selecionado?: { nome: string; valores: Val } | null;
  variant?: "cards" | "compact";
}) {
  const mostraDetalhe = !!selecionado;
  const src = selecionado?.valores ?? totais;

  if (variant === "compact") {
    return (
      <div
        className="frequency-summary-compact"
        aria-label={mostraDetalhe ? `Resumo de ${selecionado?.nome}` : "Totais das linhas exibidas"}
        aria-live="polite"
      >
        {mostraDetalhe && (
          <span className="max-w-48 truncate font-semibold text-foreground" title={selecionado?.nome}>
            {selecionado?.nome}
          </span>
        )}
        <span>Dias: <strong>{src.dias ?? 0}</strong></span>
        <span>Faltas: <strong>{src.faltas ?? 0}</strong></span>
        <span>Atestados: <strong>{src.att ?? 0}</strong></span>
        {!mostraDetalhe && <span className="text-muted-foreground">Totais da grade</span>}
      </div>
    );
  }

  const cards = [
    { key: "dias", label: "Dias trabalhados", value: src.dias, icon: CalendarCheck, tone: "success" },
    { key: "faltas", label: "Faltas", value: src.faltas, icon: CalendarX, tone: "danger" },
    { key: "att", label: "Atestados (ATT)", value: src.att, icon: Stethoscope, tone: "info" },
  ] as const;

  return (
    <section
      className="frequency-attendance-summary"
      aria-label={mostraDetalhe ? `Resumo de ${selecionado?.nome}` : "Resumo das linhas exibidas"}
    >
      <div className="frequency-attendance-summary-header">
        <div className="min-w-0">
          <span className="frequency-section-eyebrow">
            {mostraDetalhe ? "Resumo do profissional selecionado" : "Resumo dos lançamentos exibidos"}
          </span>
          <p className="frequency-section-description">
            {mostraDetalhe
              ? "Valores individuais da linha selecionada na grade."
              : "Somatório das linhas que permanecem na grade após os filtros atuais."}
          </p>
        </div>
        <span
          className="frequency-attendance-selected-name"
          title={mostraDetalhe ? selecionado?.nome : "Visão geral da grade"}
        >
          {mostraDetalhe ? selecionado?.nome : "Visão geral"}
        </span>
      </div>

      <div
        className="frequency-attendance-grid"
        role="group"
        aria-label={mostraDetalhe ? "Indicadores individuais" : "Totais das linhas exibidas"}
      >
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.key} className="frequency-attendance-metric" data-tone={c.tone}>
              <span className="frequency-attendance-metric-icon" aria-hidden="true">
                <Icon className="h-4 w-4" strokeWidth={2} />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="frequency-attendance-metric-label">{c.label}</div>
                <div className="frequency-attendance-metric-value">{c.value ?? 0}</div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Hook que ouve cliques em linhas da .erp-grid e devolve o rowId selecionado. */
export function useSelectedErpRow() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const tr = (e.target as HTMLElement | null)?.closest?.(".erp-grid tr[data-row-id]");
      if (tr) {
        const rid = (tr as HTMLElement).getAttribute("data-row-id");
        if (rid) setId((cur) => (cur === rid ? null : rid));
      }
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return [id, setId] as const;
}
