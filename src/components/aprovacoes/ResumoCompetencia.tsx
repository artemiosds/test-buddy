import { Badge } from "@/components/ui/badge";
import { KpiCard } from "@/components/shared/KpiCard";
import { correspondeStatusAprovacao } from "@/lib/filtros-aprovacao";
import { competenciaExtenso, situacaoConjunto, type FreqRow } from "./tipos";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileStack,
  Files,
  Users,
  XCircle,
  RotateCcw,
} from "lucide-react";

export type CompetenciaOpcao = {
  id: string;
  ano: number;
  mes: number;
  envios: number;
};

/** Bloco de destaque: seletor de competência + situação + cards de resumo. */
export function ResumoCompetencia({
  competencias,
  competenciaId,
  onCompetencia,
  rows,
  statusAtivo,
  onStatus,
  reenvioHistoricoLoading = false,
  reenvioHistoricoError = false,
  carregando = false,
}: {
  competencias: CompetenciaOpcao[];
  competenciaId: string;
  onCompetencia: (id: string) => void;
  rows: FreqRow[];
  statusAtivo: string;
  onStatus: (status: string) => void;
  reenvioHistoricoLoading?: boolean;
  reenvioHistoricoError?: boolean;
  /** Enquanto carrega, indicadores mostram "—" em vez de zero. */
  carregando?: boolean;
}) {
  // Os números do resumo usam exatamente a mesma regra da lista e dos filtros.
  const conta = (filtro: string) =>
    rows.filter((r) => correspondeStatusAprovacao(r.status, filtro)).length;
  const situacao = situacaoConjunto(rows);

  const cards = [
    {
      key: "todas",
      label: "Total de folhas",
      valor: carregando ? Number.NaN : rows.length,
      filtro: "todas",
      hint: "Registros nesta competência",
      icon: <Files />,
      iconTone: "primary" as const,
    },
    {
      key: "em_analise",
      label: "Em análise",
      valor: carregando ? Number.NaN : conta("em_analise"),
      filtro: "em_analise",
      hint: "Folhas em conferência",
      icon: <Clock3 />,
      iconTone: "warning" as const,
      tone: "warning" as const,
    },
    {
      key: "aprovada",
      label: "Aprovadas",
      valor: carregando ? Number.NaN : conta("aprovada"),
      filtro: "aprovada",
      hint: "Decisão concluída",
      icon: <CheckCircle2 />,
      iconTone: "success" as const,
      tone: "success" as const,
    },
    {
      key: "rejeitada",
      label: "Rejeitadas",
      valor: carregando ? Number.NaN : conta("rejeitada"),
      filtro: "rejeitada",
      hint: "Registros rejeitados",
      icon: <XCircle />,
      iconTone: "danger" as const,
      tone: "danger" as const,
    },
    {
      key: "com_pendencias",
      label: "Devolvidas / pendências",
      valor: carregando ? Number.NaN : conta("com_pendencias"),
      filtro: "com_pendencias",
      hint: "Devolvidas ou aguardando correção",
      icon: <AlertCircle />,
      iconTone: "warning" as const,
      tone: "warning" as const,
    },
    {
      key: "rascunho",
      label: "Rascunhos",
      valor: carregando ? Number.NaN : conta("rascunho"),
      filtro: "rascunho",
      hint: "Ainda não enviados",
      icon: <FileStack />,
      iconTone: "neutral" as const,
    },
    {
      key: "reanalise",
      label: "Reenvios aguardando RH",
      valor: carregando || reenvioHistoricoLoading || reenvioHistoricoError
        ? Number.NaN
        : rows.filter((row) => !!row.reenvioEm).length,
      filtro: "reanalise",
      hint: reenvioHistoricoError
        ? "Histórico indisponível"
        : reenvioHistoricoLoading
          ? "Consultando histórico"
          : "Ordenados pelo maior tempo de espera",
      icon: <RotateCcw />,
      iconTone: "warning" as const,
      tone: "warning" as const,
    },
    {
      key: "profissionais",
      label: "Profissionais",
      valor: carregando ? Number.NaN : rows.reduce((acc, r) => acc + (r.total_profissionais ?? 0), 0),
      hint: "Somatório das folhas",
      icon: <Users />,
      iconTone: "info" as const,
    },
    {
      key: "unidades",
      label: "Unidades",
      valor: carregando
        ? Number.NaN
        : new Set(
            rows.map((r) => r.competencia_unidades?.unidade_id).filter(Boolean) as string[],
          ).size,
      hint: "Unidades representadas",
      icon: <Building2 />,
      iconTone: "purple" as const,
    },
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <CalendarDays className="h-4 w-4 text-primary" />
              Visão da competência
            </div>
            <p className="mb-2 text-sm text-muted-foreground">
              Selecione o período para consultar as folhas enviadas pelas unidades.
            </p>
            <Select value={competenciaId} onValueChange={onCompetencia}>
              <SelectTrigger className="h-10 w-full max-w-sm rounded-xl bg-background">
                <SelectValue placeholder="Selecione a competência" />
              </SelectTrigger>
              <SelectContent>
                {competencias.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {competenciaExtenso(c.mes, c.ano)}
                    <span className="ml-2 text-xs text-muted-foreground">
                      ({c.envios} envio{c.envios === 1 ? "" : "s"})
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Situação geral
            </span>
            <Badge
              variant="outline"
              className={`h-8 max-w-full rounded-full px-3 text-xs font-semibold ${situacao.className}`}
            >
              {carregando ? "Carregando…" : situacao.label}
            </Badge>
          </div>
        </div>
      </section>

      <section aria-label="Indicadores da competência" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Resumo das folhas</h2>
            <p className="text-xs text-muted-foreground">
              Selecione um indicador para filtrar a listagem.
            </p>
          </div>
          <FileStack className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {cards.map((c) => {
            const ativo = !!c.filtro && c.filtro === statusAtivo;
            return (
              <KpiCard
                key={c.key}
                label={c.label}
                value={Number.isFinite(c.valor) ? c.valor.toLocaleString("pt-BR") : "—"}
                hint={carregando ? "Carregando…" : c.hint}
                icon={c.icon}
                iconTone={c.iconTone}
                tone={c.tone}
                onClick={c.filtro && Number.isFinite(c.valor) ? () => onStatus(c.filtro!) : undefined}
                pressed={ativo}
                className={`h-full min-h-[116px] p-3 sm:min-h-[124px] sm:p-3.5 ${ativo ? "border-primary/60 bg-primary/[0.045] ring-2 ring-primary/25" : "hover:border-primary/30 hover:shadow-sm"}`}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
}

export default ResumoCompetencia;
