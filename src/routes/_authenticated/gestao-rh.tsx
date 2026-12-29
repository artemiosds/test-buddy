import { RhWorkspaceLinks } from "@/components/gestao/rh-workspace-links";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { createFileRoute, Link, retainSearchParams, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Download,
  RefreshCw,
  Users,
  Building2,
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  Clock,
  CalendarRange,
} from "lucide-react";

import { useAnalytics, type AnalyticsFilters as AF } from "@/hooks/use-analytics";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { useCompetenciasLookup, useUnidadesLookup } from "@/hooks/use-lookups";
import { formatCompetencia } from "@/lib/formatters";
import { PainelDistribuicaoRh } from "@/components/relatorios/painel-distribuicao-rh";
import { buildWorkforceDashboardDistributions, mapWorkforceDashboardIndicators, type WorkforceDistributionRow } from "@/lib/workforce-dashboard";
import {
  PageHeader,
  KpiCard,
  FilterBar,
  DataTable,
  type DataTableColumn,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { downloadCsv } from "@/lib/csv-export";
import type { RankingRow } from "@/lib/analytics-aggregations";
import { ConsolidacaoOficialPanel, exportarDetalheCsv, linhasDaVisao, type VisaoOficial } from "@/components/relatorios/consolidacao-oficial-panel";
import { AlertasComparativoPanel } from "@/components/relatorios/alertas-comparativo-panel";
import { AnalisesAvancadasPanel } from "@/components/relatorios/analises-avancadas-panel";
import { AtalhosGestaoSaude } from "@/components/gestao/atalhos-gestao-saude";

const gestaoRhSearchSchema = z.object({
  competencia: z.string().optional().catch(undefined),
  unidade: z.string().optional().catch(undefined),
});

type GestaoRhSearch = z.infer<typeof gestaoRhSearchSchema>;

export const Route = createFileRoute("/_authenticated/gestao-rh")({
  validateSearch: gestaoRhSearchSchema,
  search: { middlewares: [retainSearchParams(["competencia", "unidade"])] },
  component: GestaoRhContent,
});

const NONE = "__all__";

function GestaoRhContent() {
  const search = Route.useSearch() as GestaoRhSearch;
  const routeNavigate = useNavigate({ from: Route.fullPath });
  const { unidadePadraoId, isMaster } = useUnitScope();

  const filters: AF = {
    competenciaId: search.competencia || null,
    unidadeId: isMaster ? (search.unidade || null) : (unidadePadraoId ?? null),
  };

  const patchSearch = (patch: Partial<GestaoRhSearch>) =>
    routeNavigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
    });

  const [visao, setVisao] = useState<VisaoOficial>("consolidado");
  const [exportandoRankingXlsx, setExportandoRankingXlsx] = useState(false);
  const a = useAnalytics({ ...filters, tipo: "all" }, { skipEquipeProfissionais: true });
  const rankingData = a.ranking;

  const { data: competencias } = useCompetenciasLookup();
  const { data: unidades } = useUnidadesLookup({ ativasOnly: true });

  const competenciaLabel = useMemo(() => {
    const id = filters.competenciaId ?? a.competenciaId;
    const c = competencias?.find((x) => x.id === id);
    if (!c) return "—";
    return formatCompetencia(c.mes, c.ano, "num");
  }, [filters.competenciaId, a.competenciaId, competencias]);

  // Números de força de trabalho pela regra institucional única
  // (src/lib/kpis-forca-trabalho.ts) — os mesmos de Profissionais.
  const kpisSit = a.kpisSituacao.data;

  const indicadoresForcaTrabalho = mapWorkforceDashboardIndicators(kpisSit);
  const kpisCadastrais = [
    ...indicadoresForcaTrabalho.map((metric) => ({
      label: metric.label,
      value: metric.value.toLocaleString("pt-BR"),
      loading: a.kpisSituacao.isLoading,
      hint: metric.hint,
      icon: metric.key === "afastados"
        ? <AlertCircle className="h-4 w-4" />
        : <Users className="h-4 w-4" />,
    })),
    {
      label: "Unidades ativas",
      value: (a.totalUnidades.data ?? 0).toLocaleString("pt-BR"),
      loading: a.totalUnidades.isLoading,
      hint: "Unidades municipais no escopo atual",
      icon: <Building2 className="h-4 w-4" />,
    },
    {
      label: "Pendências abertas",
      value: (a.pendencias.data ?? 0).toLocaleString("pt-BR"),
      loading: a.pendencias.isLoading,
      hint: "Pendências institucionais no escopo permitido",
      icon: <AlertCircle className="h-4 w-4" />,
    },
  ];

  const kpisCompetencia = [
    {
      label: "Folhas em análise / devolvidas",
      value: a.totals.folhasPendentes.toLocaleString("pt-BR"),
      loading: a.loading,
      hint: "Enviadas, em análise, com pendências ou devolvidas",
      icon: <ClipboardList className="h-4 w-4" />,
    },
    {
      label: "Folhas em rascunho",
      value: a.totals.folhasRascunho.toLocaleString("pt-BR"),
      loading: a.loading,
      hint: "Ainda não enviadas",
      icon: <Clock className="h-4 w-4" />,
    },
    {
      label: "Folhas aprovadas",
      value: `${a.totals.folhasAprovadas}/${a.totals.totalFolhas}`,
      loading: a.loading,
      icon: <CheckCircle2 className="h-4 w-4" />,
    },
  ];

  const kpisFrequenciaOficial = [
    {
      label: "HE 50% (aprovadas)",
      value: (a.oficial?.[visao].he50 ?? 0).toLocaleString("pt-BR"),
      loading: a.loading,
      icon: <Clock className="h-4 w-4" />,
    },
    {
      label: "HE 100% (aprovadas)",
      value: (a.oficial?.[visao].he100 ?? 0).toLocaleString("pt-BR"),
      loading: a.loading,
      icon: <Clock className="h-4 w-4" />,
    },
    {
      label: "Horas extras total (aprovadas)",
      value: (a.oficial?.[visao].heTotal ?? 0).toLocaleString("pt-BR"),
      loading: a.loading,
      hint: "HE 50% + HE 100%, somente folhas aprovadas",
      icon: <Clock className="h-4 w-4" />,
    },
    {
      label: "Dias trabalhados (aprovadas)",
      value: (a.oficial?.[visao].diasTrabalhados ?? 0).toLocaleString("pt-BR"),
      loading: a.loading,
      icon: <CalendarRange className="h-4 w-4" />,
    },
    {
      label: "Faltas (aprovadas)",
      value: (a.oficial?.[visao].faltas ?? 0).toLocaleString("pt-BR"),
      loading: a.loading,
      icon: <AlertCircle className="h-4 w-4" />,
    },
  ];

  const kpis = [...kpisCadastrais, ...kpisCompetencia, ...kpisFrequenciaOficial];

  const distribuicaoRh = useMemo(
    () =>
      buildWorkforceDashboardDistributions(
        (a.distribuicaoSetor.data?.raw?.professionals ?? []) as WorkforceDistributionRow[],
        a.vinculoBreakdown.data,
      ),
    [a.distribuicaoSetor.data?.raw?.professionals, a.vinculoBreakdown.data],
  );

  const rankingColumns: DataTableColumn<RankingRow>[] = [
    { key: "pos", header: "#", cell: (_) => "", className: "w-10 text-muted-foreground" },
    {
      key: "unidade",
      header: "Unidade",
      cell: (r) => (r.unidade_sigla ? `${r.unidade_sigla} — ${r.unidade_nome}` : r.unidade_nome),
      className: "font-medium",
    },
    {
      key: "profs",
      header: "Profissionais",
      cell: (r) => r.total_profissionais.toLocaleString("pt-BR"),
      className: "text-right tabular-nums",
    },
    {
      key: "he",
      header: "Horas extras",
      cell: (r) => r.total_horas_extras.toLocaleString("pt-BR"),
      className: "text-right tabular-nums",
    },
    {
      key: "faltas",
      header: "Faltas",
      cell: (r) => r.total_faltas.toLocaleString("pt-BR"),
      className: "text-right tabular-nums",
    },
    {
      key: "aprov",
      header: "Folhas aprovadas",
      cell: (r) => `${r.aprovadas}/${r.total_folhas}`,
      className: "text-right tabular-nums",
    },
  ];

  const rankingRows = rankingData.map((r, i) => ({ ...r, _pos: i + 1 }));
  const rankingColumnsWithPos: DataTableColumn<(typeof rankingRows)[number]>[] = [
    { key: "pos", header: "#", cell: (r) => r._pos, className: "w-10 text-muted-foreground" },
    ...rankingColumns.slice(1),
  ];

  const rankingExportColumns = [
    { header: "Posição", value: (r: (typeof rankingRows)[number]) => r._pos },
    { header: "Unidade", value: (r: (typeof rankingRows)[number]) => r.unidade_nome },
    { header: "Sigla", value: (r: (typeof rankingRows)[number]) => r.unidade_sigla },
    { header: "Profissionais", value: (r: (typeof rankingRows)[number]) => r.total_profissionais },
    { header: "Horas extras", value: (r: (typeof rankingRows)[number]) => r.total_horas_extras },
    { header: "Faltas", value: (r: (typeof rankingRows)[number]) => r.total_faltas },
    { header: "Folhas aprovadas", value: (r: (typeof rankingRows)[number]) => r.aprovadas },
    { header: "Total folhas", value: (r: (typeof rankingRows)[number]) => r.total_folhas },
  ];
  const rankingFilename = `ranking-unidades-${filters.competenciaId ?? a.competenciaId ?? "atual"}`;
  const exportRanking = () => downloadCsv(rankingFilename, rankingRows, rankingExportColumns);
  const exportRankingXlsx = async () => {
    setExportandoRankingXlsx(true);
    try {
      const { downloadXlsx } = await import("@/lib/xlsx-export");
      downloadXlsx(rankingFilename, rankingRows, rankingExportColumns, {
        sheetName: "Ranking",
        titulo: `Ranking de unidades · ${competenciaLabel} · ${filters.unidadeId ? unidades?.find((u) => u.id === filters.unidadeId)?.nome ?? "Unidade selecionada" : "Todas as unidades"}`,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao gerar o XLSX.");
    } finally {
      setExportandoRankingXlsx(false);
    }
  };

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <RhWorkspaceLinks />
      <div className="flex justify-end">
        <Link
          to="/relatorios-gerenciais"
          search={{ competencia: filters.competenciaId ?? undefined, unidade: filters.unidadeId ?? undefined }}
          className="inline-flex min-h-9 items-center rounded-lg border bg-card px-3 text-sm font-medium text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Abrir Relatórios Gerenciais Consolidados
        </Link>
      </div>
      <AtalhosGestaoSaude />
      <QueryFeedback error={a.hasError} onRetry={a.refetch} label="os dados do resumo de pessoal" />
      <PageHeader
        title="Resumo de pessoal (RH)"
        description={`Força de trabalho atual e indicadores operacionais da competência ${competenciaLabel}. Filtre por unidade para consultar o recorte correspondente.`}
        actions={
          <>
            <BotaoRelatorioAbnt
              label="Imprimir PDF (ABNT)"
              variant="outline"
              disabled={a.loading}
              relatorio={async () => {
                const [{ relatorioPainelAbnt }, { blocosPdfCompletos }] = await Promise.all([
                  import("@/lib/painel-abnt"),
                  import("@/lib/pdf-blocos-completos"),
                ]);
                return relatorioPainelAbnt({
                  arquivo: "dashboard-executivo-rh",
                  titulo: "Resumo de pessoal (RH)",
                  subtitulo: `Indicadores da competência ${competenciaLabel}`,
                  orientacao: "landscape",
                  filtros: [
                    { label: "Competência", valor: competenciaLabel },
                    { label: "Visão", valor: visao === "consolidado" ? "Consolidado" : visao === "efetivos" ? "Efetivos" : "Contratados" },
                    { label: "Fonte", valor: "Somente folhas aprovadas" },
                    {
                      label: "Unidade",
                      valor: filters.unidadeId
                        ? unidades?.find((u) => u.id === filters.unidadeId)?.nome ?? "—"
                        : "Todas",
                    },
                  ],
                  kpis: kpis.map((k) => ({ label: k.label, valor: String(k.value) })),
                  registros: rankingRows.length,
                  blocos: [
                    ...(await blocosPdfCompletos({ oficial: a.oficial, visao, competenciaId: filters.competenciaId ?? a.competenciaId, unidadeId: filters.unidadeId })),
                    {
                      titulo: "Ranking de unidades (somente aprovadas)",
                      head: [
                        "#",
                        "Unidade",
                        "Profissionais",
                        "Horas extras",
                        "Faltas",
                        "Folhas aprovadas",
                      ],
                      body: rankingRows.map((r) => [
                        r._pos,
                        r.unidade_sigla ? `${r.unidade_sigla} — ${r.unidade_nome}` : r.unidade_nome,
                        r.total_profissionais,
                        r.total_horas_extras,
                        r.total_faltas,
                        `${r.aprovadas}/${r.total_folhas}`,
                      ]),
                      align: ["right", "left", "right", "right", "right", "right"],
                      keepTogether: false,
                    },
                  ],
                  graficos: [
                    {
                      tipo: "barras",
                      titulo: "Profissionais por unidade",
                      dados: rankingRows.map((r) => ({
                        label: r.unidade_sigla ?? r.unidade_nome,
                        valor: r.total_profissionais,
                      })),
                      limite: 12,
                    },
                  ],
                  notas: [
                    "Frequência oficial: somente lançamentos de folhas aprovadas, cada profissional contado uma vez por unidade. HE total = HE 50% + HE 100% (em horas).",
                    "Ativos = em exercício + férias + licença prêmio; Disponível para escala = apenas em exercício pleno.",
                  ],
                });
              }}
            />
            <Button variant="outline" size="sm" onClick={() => void a.refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Atualizar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportarDetalheCsv(`dashboard-rh-${visao}-${filters.competenciaId ?? a.competenciaId ?? "atual"}`, linhasDaVisao(a.oficial, visao))}
              disabled={rankingRows.length === 0}
            >
              <Download className="mr-2 h-4 w-4" /> Exportar CSV (detalhado)
            </Button>
            <Button variant="outline" size="sm" onClick={exportRanking}>
              <Download className="mr-2 h-4 w-4" /> CSV ranking
            </Button>
            <Button variant="outline" size="sm" onClick={() => void exportRankingXlsx()} disabled={!rankingRows.length || exportandoRankingXlsx}>
              <Download className="mr-2 h-4 w-4" /> {exportandoRankingXlsx ? "Gerando XLSX…" : "XLSX ranking"}
            </Button>
          </>
        }

      />

      <FilterBar>
        <FilterBar.Field label="Competência">
          <Select
            value={search.competencia || NONE}
            onValueChange={(v) => patchSearch({ competencia: v === NONE ? undefined : v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Ativa" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Ativa</SelectItem>
              {competencias?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {formatCompetencia(c.mes, c.ano, "num")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBar.Field>
        {isMaster && (
          <FilterBar.Field label="Unidade">
            <Select
              value={search.unidade || NONE}
              onValueChange={(v) => patchSearch({ unidade: v === NONE ? undefined : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Todas</SelectItem>
                {unidades?.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.sigla ? `${u.sigla} — ${u.nome}` : u.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterBar.Field>
        )}
      </FilterBar>

      <section aria-labelledby="rh-forca-trabalho-heading" className="space-y-3">
        <div>
          <h2 id="rh-forca-trabalho-heading" className="text-base font-semibold">Força de trabalho — cadastro atual</h2>
          <p className="text-sm text-muted-foreground">
            Indicadores institucionais de profissionais, independentes da competência mensal selecionada.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-3">
          {kpisCadastrais.map((k) => (
            <KpiCard key={k.label} label={k.label} value={k.value} loading={k.loading} hint={k.hint} icon={k.icon} />
          ))}
        </div>
        <PainelDistribuicaoRh
          data={distribuicaoRh}
          loading={a.distribuicaoSetor.isLoading || a.vinculoBreakdown.isLoading}
          error={a.distribuicaoSetor.isError || a.vinculoBreakdown.isError}
          onRetry={() => {
            void a.distribuicaoSetor.refetch();
            void a.summary.refetch();
          }}
        />
      </section>

      <section aria-labelledby="rh-frequencia-heading" className="space-y-3">
        <div>
          <h2 id="rh-frequencia-heading" className="text-base font-semibold">Frequência — competência {competenciaLabel}</h2>
          <p className="text-sm text-muted-foreground">
            Situação das folhas da competência e indicadores oficiais calculados exclusivamente a partir de lançamentos aprovados.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {[...kpisCompetencia, ...kpisFrequenciaOficial].map((k) => (
            <KpiCard key={k.label} label={k.label} value={k.value} loading={k.loading} hint={k.hint} icon={k.icon} />
          ))}
        </div>
      </section>

      <ConsolidacaoOficialPanel
        oficial={a.oficial}
        loading={a.loading}
        visao={visao}
        onVisaoChange={setVisao}
        arquivoBase={`dashboard-rh-${filters.competenciaId ?? a.competenciaId ?? "atual"}`}
      />
      <AlertasComparativoPanel
        oficial={a.oficial}
        visao={visao}
        competenciaId={filters.competenciaId ?? a.competenciaId ?? null}
        unidadeId={filters.unidadeId}
        arquivoBase={`dashboard-rh-${filters.competenciaId ?? a.competenciaId ?? "atual"}`}
      />
      <AnalisesAvancadasPanel
        oficial={a.oficial}
        visao={visao}
        competenciaId={filters.competenciaId ?? a.competenciaId ?? null}
        unidadeId={filters.unidadeId}
        arquivoBase={`dashboard-rh-${filters.competenciaId ?? a.competenciaId ?? "atual"}`}
      />


      <section className="mt-6">
        <h2 className="mb-2 text-lg font-semibold">Ranking de unidades — somente lançamentos aprovados</h2>
        <DataTable
          columns={rankingColumnsWithPos}
          rows={rankingRows}
          getRowKey={(r) => r.unidade_id}
          loading={a.loading}
          emptyTitle="Sem folhas de frequência nesta competência"
          emptyDescription="Assim que as unidades iniciarem folhas na competência selecionada, o ranking aparece aqui."
        />
      </section>
    </div>
  );
}
