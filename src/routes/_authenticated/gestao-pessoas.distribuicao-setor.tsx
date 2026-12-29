import { AtalhosGestaoSaude } from "@/components/gestao/atalhos-gestao-saude";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { Network, Users, AlertTriangle, CheckCircle2, Building2, Layers, ArrowRight, Info } from "lucide-react";
import { useMemo } from "react";

import { useAnalytics } from "@/hooks/use-analytics";
import { EmptyState, KpiCard, PageHeader, FilterBar, DataTable, type DataTableColumn } from "@/components/shared";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { normalizeDistribuicaoSetorTab } from "@/lib/distribuicao-setor-presentation";
import { PermissionGate } from "@/components/permission-gate";
import { derivarSituacao } from "@/lib/situacao-funcional";
import { ehAtivo } from "@/lib/kpis-forca-trabalho";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { relatorioPainelAbnt } from "@/lib/painel-abnt";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useUnidadesLookup } from "@/hooks/use-lookups";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { z } from "zod";
import { Button } from "@/components/ui/button";

const searchSchema = z.object({
  unidadeId: z.string().optional().catch(undefined),
  activeTab: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/gestao-pessoas/distribuicao-setor")({
  
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Distribuição por Setor — Gestão da Saúde" },
      { name: "description", content: "Distribuição de profissionais por setor." },
    ],
  }),
  component: () => (
    <PermissionGate
      permission="profissional.visualizar"
      fallback={
        <div className="p-6 text-sm text-muted-foreground">
          Sem permissão para visualizar este painel.
        </div>
      }
    >
      <DistribuicaoSetor />
    </PermissionGate>
  ),
});

function DistribuicaoSetor() {
  const { unidadeId, activeTab } = Route.useSearch();
  const tabSelecionada = normalizeDistribuicaoSetorTab(activeTab);
  const navigate = useNavigate({ from: Route.fullPath });
  const unidadesQ = useUnidadesLookup({ ativasOnly: true });

  const a = useAnalytics({ unidadeId });
  const data = a.distribuicaoSetor.data;
  const isLoading = a.distribuicaoSetor.isLoading;
  const isError = a.distribuicaoSetor.isError;
  const hasData = Boolean(data);
  const dadosIndisponiveis = isError && !hasData;
  const refetchDistribuicao = () => a.distribuicaoSetor.refetch();
  const formatMetric = (value: number) =>
    dadosIndisponiveis ? "—" : isLoading ? "…" : value.toLocaleString("pt-BR");

  // Cobertura e ausência de setor consideram somente vínculos ativos,
  // respeitando a precedência situação_funcional > status.
  const rawProfs = useMemo(
    () => (data?.raw?.professionals ?? []).filter((p: any) =>
      ehAtivo(derivarSituacao({ id: p.id, status: p.status, situacao_funcional: p.situacao_funcional })),
    ),
    [data?.raw?.professionals],
  );
  const rawSectors = data?.raw?.sectors ?? [];

  const summary = useMemo(() => {
    const profWithUnit = rawProfs.length;
    const profWithSetor = rawProfs.filter((p: any) => !!p.setor_id).length;
    const profWithoutSetor = rawProfs.filter((p: any) => !p.setor_id).length;
    const totalSectors = rawSectors.length;
    
    const usedSectorIds = new Set(rawProfs.map((p: any) => p.setor_id).filter(Boolean));
    const sectorsWithProfCount = usedSectorIds.size;
    const emptySectors = rawSectors.filter((s: any) => !usedSectorIds.has(s.id));
    
    const sectorsActive = rawSectors.filter((s: any) => s.status === 'ativa').length;
    const sectorsInactive = rawSectors.filter((s: any) => s.status === 'inativa').length;
    const sectorsInactiveWithProfs = rawSectors.filter((s: any) => s.status === 'inativa' && usedSectorIds.has(s.id));

    const cobertura = profWithUnit > 0 ? (profWithSetor / profWithUnit) * 100 : 0;

    const unidadesAtivas = new Map<string, { id: string; nome: string; sigla: string | null; total: number; comSetor: number; semSetor: number; setoresUtilizados: Set<string> }>();
    for (const p of rawProfs) {
      const u = p.unidades as { id: string; nome: string; sigla: string | null } | null;
      if (!u) continue;
      const atual = unidadesAtivas.get(u.id) ?? {
        id: u.id, nome: u.nome, sigla: u.sigla, total: 0, comSetor: 0, semSetor: 0, setoresUtilizados: new Set<string>(),
      };
      atual.total++;
      if (p.setor_id) {
        atual.comSetor++;
        atual.setoresUtilizados.add(p.setor_id);
      } else {
        atual.semSetor++;
      }
      unidadesAtivas.set(u.id, atual);
    }
    const coberturaPorUnidade = Array.from(unidadesAtivas.values())
      .map((u) => ({
        id: u.id,
        unidade: u.nome,
        sigla: u.sigla,
        total: u.total,
        comSetor: u.comSetor,
        semSetor: u.semSetor,
        cobertura: u.total > 0 ? (u.comSetor / u.total) * 100 : 0,
        setoresUtilizados: u.setoresUtilizados.size,
      }))
      .sort((a, b) => b.semSetor - a.semSetor);

    const semSetorDetalhado = rawProfs
      .filter((p: any) => !p.setor_id)
      .map((p: any) => ({
        id: p.id,
        nome: p.nome_completo,
        cpf: p.cpf,
        unidade: p.unidades?.nome || "—",
        cargo: p.cargos?.nome || "—",
        funcao: p.funcoes?.nome || "—",
        situacao: p.situacao_funcional || p.status || "Ativo"
      }));

    return {
      profWithUnit,
      profWithSetor,
      profWithoutSetor,
      cobertura,
      sectorsWithProfCount,
      totalSectors,
      sectorsActive,
      sectorsInactive,
      emptySectors,
      coberturaPorUnidade,
      semSetorDetalhado,
      sectorsInactiveWithProfs
    };
  }, [data, rawProfs, rawSectors]);

  const rows = useMemo(() => {
    const sectorStats = new Map();
    rawProfs.forEach((p: any) => {
      if (!p.setor_id) return;
      const sid = p.setor_id;
      if (!sectorStats.has(sid)) {
        sectorStats.set(sid, { 
          id: sid, 
          nome: p.setores?.nome || "Setor Desconhecido", 
          total: 0,
          status: p.setores?.status
        });
      }
      sectorStats.get(sid).total++;
    });
    return Array.from(sectorStats.values()).sort((a, b) => b.total - a.total);
  }, [rawProfs]);

  const patchFilter = (id: string | undefined) => {
    navigate({
      search: (prev: any) => ({ ...prev, unidadeId: id }),
      replace: true,
    });
  };

  const getClassificacao = (cobertura: number) => {
    if (cobertura >= 100) return { label: "Completa", color: "bg-green-100 text-green-700 border-green-200" };
    if (cobertura >= 90) return { label: "Quase completa", color: "bg-blue-100 text-blue-700 border-blue-200" };
    if (cobertura >= 70) return { label: "Atenção", color: "bg-amber-100 text-amber-700 border-amber-200" };
    return { label: "Crítica", color: "bg-red-100 text-red-700 border-red-200" };
  };

  const coberturaCols: DataTableColumn<any>[] = [
    { key: "unidade", header: "Unidade", cell: (r) => (
      <div className="flex flex-col">
        <span className="font-medium">{r.unidade}</span>
        {r.sigla && <span className="text-[10px] text-muted-foreground">{r.sigla}</span>}
      </div>
    )},
    { key: "total", header: "Total Prof.", className: "text-right tabular-nums", cell: (r) => r.total },
    { key: "comSetor", header: "Com Setor", className: "text-right tabular-nums text-green-600", cell: (r) => r.comSetor },
    { key: "semSetor", header: "Sem Setor", className: "text-right tabular-nums text-amber-600", cell: (r) => r.semSetor },
    { key: "cobertura", header: "Cobertura", className: "w-32", cell: (r) => (
      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-[10px]">
          <span>{r.cobertura.toFixed(1)}%</span>
        </div>
        <Progress value={r.cobertura} className="h-1" />
      </div>
    )},
    { key: "status", header: "Status", cell: (r) => {
      const cls = getClassificacao(r.cobertura);
      return <Badge variant="outline" className={`${cls.color} text-[10px] font-normal`}>{cls.label}</Badge>;
    }},
    { key: "setores", header: "Setores", className: "text-right text-muted-foreground", cell: (r) => r.setoresUtilizados }
  ];

  const semSetorCols: DataTableColumn<any>[] = [
    { key: "nome", header: "Profissional", cell: (r) => (
      <div className="flex flex-col">
        <span className="font-medium">{r.nome}</span>
        <span className="text-[10px] text-muted-foreground">{r.cpf || "CPF não informado"}</span>
      </div>
    )},
    { key: "unidade", header: "Unidade", cell: (r) => r.unidade },
    { key: "cargo", header: "Cargo/Função", cell: (r) => (
      <div className="flex flex-col text-[11px]">
        <span>{r.cargo}</span>
        <span className="text-muted-foreground">{r.funcao}</span>
      </div>
    )},
    { key: "situacao", header: "Situação", cell: (r) => (
      <Badge variant="secondary" className="text-[10px] font-normal">{r.situacao}</Badge>
    )},
    {
      key: "actions",
      header: "Ações",
      className: "w-20",
      cell: (r) => (
        <PermissionGate permission="profissional.editar">
          <Link 
            to="/gestao-profissionais" 
            search={{ id: r.id }}
            className="flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800 transition-colors"
          >
            Consultar <ArrowRight className="h-3 w-3" />
          </Link>
        </PermissionGate>
      )
    }
  ];

  return (
    <div className="space-y-6 p-3 sm:p-5 lg:p-6">
      <AtalhosGestaoSaude />
      <PageHeader
        eyebrow="Gestão de Pessoas · Estrutura e lotação"
        title="Distribuição por Setor"
        description="Distribuição informativa da força de trabalho por unidade e setor. A ausência de setor não representa irregularidade cadastral."
        actions={
          <BotaoRelatorioAbnt
            label="Imprimir PDF (ABNT)"
            variant="outline"
            disabled={isLoading || isError}
            relatorio={() =>
              relatorioPainelAbnt({
                arquivo: "distribuicao-setor",
                titulo: "Distribuição por Setor",
                subtitulo: "Setorização da força de trabalho por unidade",
                filtros: [
                  {
                    label: "Unidade",
                    valor: unidadeId
                      ? (unidadesQ.data ?? []).find((u) => u.id === unidadeId)?.nome ?? "—"
                      : "Todas as unidades",
                  },
                ],
                kpis: [
                  {
                    label: "Profissionais com Unidade",
                    valor: summary.profWithUnit.toLocaleString("pt-BR"),
                  },
                  { label: "Com Setor", valor: summary.profWithSetor.toLocaleString("pt-BR") },
                  {
                    label: "Sem Setor (informativo)",
                    valor: summary.profWithoutSetor.toLocaleString("pt-BR"),
                  },
                  { label: "Cobertura", valor: `${summary.cobertura.toFixed(1)}%` },
                  {
                    label: "Setores com Profissionais",
                    valor: summary.sectorsWithProfCount.toLocaleString("pt-BR"),
                  },
                  { label: "Setores cadastrados", valor: summary.totalSectors.toLocaleString("pt-BR") },
                ],
                registros: rows.length,
                blocos: [
                  {
                    titulo: "Ranking por setor",
                    nota: `Baseado nos ${summary.profWithSetor} profissionais com setor definido.`,
                    head: ["#", "Setor", "Profissionais", "% dos prof. com setor"],
                    body: rows.map((r: any, i: number) => [
                      i + 1,
                      r.nome,
                      r.total,
                      `${summary.profWithSetor > 0 ? ((r.total / summary.profWithSetor) * 100).toFixed(1) : "0"}%`,
                    ]),
                    align: ["right", "left", "right", "right"],
                    keepTogether: false,
                  },
                  {
                    titulo: "Setorização por unidade",
                    head: ["Unidade", "Total", "Com setor", "Sem setor", "Cobertura", "Setores"],
                    body: summary.coberturaPorUnidade.map((u: any) => [
                      u.sigla ? `${u.sigla} — ${u.unidade}` : u.unidade,
                      u.total,
                      u.comSetor,
                      u.semSetor,
                      `${u.cobertura.toFixed(1)}%`,
                      u.setoresUtilizados ?? 0,
                    ]),
                    keepTogether: false,
                  },
                  {
                    titulo: "Setores sem profissionais vinculados",
                    head: ["Setor"],
                    body: summary.emptySectors.map((s: any) => [s.nome]),
                    keepTogether: false,
                  },
                ],
                graficos: [
                  {
                    tipo: "barras",
                    titulo: "Maiores setores",
                    dados: rows.map((r: any) => ({ label: r.nome, valor: r.total })),
                    limite: 12,
                  },
                ],
                notas: [
                  "O setor é agrupamento complementar e opcional: profissionais com unidade definida têm cadastro regular.",
                  "Os totais sem setor são informativos e não configuram pendência cadastral.",
                ],
              })
            }
          />
        }
      />


      <section aria-labelledby="setor-opcional-heading" className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/20 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 text-sm">
            <h2 id="setor-opcional-heading" className="font-semibold">Setor é um agrupamento complementar e opcional</h2>
            <p className="mt-1 text-muted-foreground">
              {dadosIndisponiveis ? "Não foi possível consultar a quantidade de profissionais sem setor." : isLoading ? "Consultando a quantidade de profissionais sem setor…" : (
                <>Existem <strong>{formatMetric(summary.profWithoutSetor)} profissionais</strong> com unidade definida e sem setor. Esses cadastros continuam regulares.</>
              )}
            </p>
          </div>
        </div>
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <Link
            to="/gestao-pessoas/distribuicao-setor"
            search={{ ...Route.useSearch(), activeTab: "pendencias" }}
          >
            Consultar lista informativa <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </section>


      <section aria-labelledby="distribuicao-filtros-heading" className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="mb-3">
          <h2 id="distribuicao-filtros-heading" className="text-sm font-semibold">Filtro da distribuição</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Escolha uma unidade ou consulte a rede permitida pelo seu perfil.</p>
        </div>
        <FilterBar>
        <FilterBar.Field label="Filtrar por Unidade">
          <Select
            value={unidadeId || "__all__"}
            onValueChange={(v) => patchFilter(v === "__all__" ? undefined : v)}
          >
            <SelectTrigger aria-label="Filtrar distribuição por unidade" className="h-10 w-full rounded-xl sm:w-[300px]">
              <SelectValue placeholder="Todas as unidades" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todas as unidades</SelectItem>
              {(unidadesQ.data ?? []).map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.sigla ? `${u.sigla} — ${u.nome}` : u.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBar.Field>
        </FilterBar>
      </section>

      <QueryFeedback
        loading={isLoading}
        error={isError}
        onRetry={refetchDistribuicao}
        label="a distribuição por setor"
      />

      <section aria-labelledby="distribuicao-kpis-heading" className="space-y-3">
        <div>
          <h2 id="distribuicao-kpis-heading" className="text-sm font-semibold">Indicadores de setorização</h2>
          <p className="text-xs text-muted-foreground">A base considera somente profissionais ativos com unidade definida.</p>
        </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          label="Profissionais com Unidade"
          value={formatMetric(summary.profWithUnit)}
          loading={isLoading}
          icon={<Building2 className="h-4 w-4" />}
          description="Base total de profissionais com lotação (A)."
        />
        <KpiCard
          label="Com Setor"
          value={formatMetric(summary.profWithSetor)}
          loading={isLoading}
          icon={<CheckCircle2 className="h-4 w-4 text-green-500" />}
          description={`${formatMetric(summary.profWithSetor)} de ${formatMetric(summary.profWithUnit)} possuem setor definido (B).`}
        />
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              SEM SETOR (INFORMATIVO)
              <Info className="h-4 w-4 text-muted-foreground" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatMetric(summary.profWithoutSetor)}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Informativo — setor é opcional (C).</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              COBERTURA GERAL
              <Users className="h-4 w-4 text-blue-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{dadosIndisponiveis ? "—" : isLoading ? "…" : `${summary.cobertura.toFixed(1)}%`}</div>
            {!dadosIndisponiveis && !isLoading && <Progress value={summary.cobertura} className="h-1.5 mt-2" />}
            {dadosIndisponiveis && <p className="mt-2 text-xs text-muted-foreground">Cobertura indisponível</p>}
            <p className="text-[10px] text-muted-foreground mt-1">Meta de setorização atingida.</p>
          </CardContent>
        </Card>
        <KpiCard
          label="Setores com Profissionais"
          value={formatMetric(summary.sectorsWithProfCount)}
          loading={isLoading}
          icon={<Layers className="h-4 w-4 text-purple-500" />}
          description="Total de setores ocupados."
        />
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Card className={`cursor-help ${summary.sectorsInactiveWithProfs.length > 0 ? 'border-red-200 bg-red-50/20' : ''}`}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                    ESTADO DOS SETORES
                    {summary.sectorsInactiveWithProfs.length > 0 ? <AlertTriangle className="h-4 w-4 text-red-500 animate-pulse" /> : <Network className="h-4 w-4" />}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{formatMetric(summary.totalSectors)}</div>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {dadosIndisponiveis ? "Estado indisponível" : isLoading ? "Carregando estado…" : `${summary.sectorsActive} ativos · ${summary.sectorsInactive} inativos`}
                  </p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent>
              {dadosIndisponiveis ? (
                <p>Estado dos setores indisponível.</p>
              ) : isLoading ? (
                <p>Carregando estado dos setores…</p>
              ) : summary.sectorsInactiveWithProfs.length > 0 ? (
                <p className="text-red-600 font-medium">⚠ {summary.sectorsInactiveWithProfs.length} setor(es) inativo(s) com profissionais!</p>
              ) : (
                <p>Total de setores cadastrados no sistema</p>
              )}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      </section>

      <section aria-label="Resumo da cobertura por unidade" className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card className="border-l-4 border-l-blue-500">
          <CardContent className="pt-4 flex items-center gap-4">
            <div className="rounded-xl bg-blue-100 p-3 text-blue-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Melhor Cobertura</p>
              <p className="font-bold">
                {dadosIndisponiveis ? "Indisponível" : summary.coberturaPorUnidade.find((u: any) => u.cobertura === Math.max(...summary.coberturaPorUnidade.map((x: any) => x.cobertura)))?.unidade || "—"}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-muted">
          <CardContent className="pt-4 flex items-center gap-4">
            <div className="rounded-xl bg-muted p-3 text-muted-foreground">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Maior quantidade sem setor (informativo)</p>
              <p className="font-bold">
                {dadosIndisponiveis ? "Indisponível" : isLoading ? "…" : `${summary.coberturaPorUnidade[0]?.unidade || "—"} (${summary.coberturaPorUnidade[0]?.semSetor || 0} sem setor — informativo)`}
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      <Tabs
        value={tabSelecionada}
        onValueChange={(value) => navigate({ search: (prev: any) => ({ ...prev, activeTab: value }), replace: true })}
        className="w-full space-y-3"
      >
        <div className="w-full overflow-x-auto pb-1">
          <TabsList aria-label="Visões da distribuição por setor" className="min-w-max rounded-xl bg-muted/70 p-1">
            <TabsTrigger value="distribuicao">Ranking por Setor</TabsTrigger>
            <TabsTrigger value="cobertura">Cobertura por Unidade</TabsTrigger>
              <TabsTrigger value="pendencias">Sem Setor (informativo · {formatMetric(summary.profWithoutSetor)})</TabsTrigger>
            <TabsTrigger value="setores-vazios">Setores Vazios ({formatMetric(summary.emptySectors.length)})</TabsTrigger>
          </TabsList>
        </div>
        
        <TabsContent value="distribuicao" className="mt-4">
          <Card>
            <CardHeader className="py-3 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Ranking baseado nos {formatMetric(summary.profWithSetor)} profissionais com setor
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Distribuição dos profissionais que possuem setor definido na unidade selecionada.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Carregando dados...</div>
              ) : dadosIndisponiveis ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Dados indisponíveis; use a opção de tentar novamente acima.</div>
              ) : rows.length === 0 ? (
                <EmptyState
                  className="m-6"
                  title="Sem distribuição registrada"
                  description="Nenhum profissional vinculado a setores nesta visão."
                />
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-muted-foreground bg-muted/10">
                      <th className="w-10 px-4 py-3 text-left">#</th>
                      <th className="px-4 py-3 text-left">Setor</th>
                      <th className="w-32 px-4 py-3 text-right">Profissionais</th>
                      <th className="w-24 px-4 py-3 text-right">% dos prof. com setor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r: any, i: number) => (
                      <tr key={r.id} className="border-b last:border-0 hover:bg-muted/5 transition-colors">
                        <td className="px-4 py-3 text-muted-foreground tabular-nums">{i + 1}</td>
                        <td className="px-4 py-3 font-medium">
                          {r.nome}
                          {r.status === 'inativa' && (
                            <Badge variant="destructive" className="ml-2 text-[8px] h-4">⚠ Inativo com profissionais</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {r.total.toLocaleString("pt-BR")}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {summary.profWithSetor > 0 ? ((r.total / summary.profWithSetor) * 100).toFixed(1) : "0"}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cobertura" className="mt-4">
          <Card>
            <CardHeader className="py-3 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold text-muted-foreground">
                Indicadores de Setorização por Unidade
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {dadosIndisponiveis ? <p className="p-6 text-sm text-muted-foreground">Cobertura por unidade indisponível.</p> : (
                <DataTable rows={summary.coberturaPorUnidade} columns={coberturaCols} loading={isLoading} getRowKey={(r) => r.id} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pendencias" className="mt-4">
          <Card>
            <CardHeader className="py-3 border-b flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-sm font-semibold">
                  Profissionais sem Setor Definido (informativo)
                </CardTitle>
                <p className="text-[10px] text-muted-foreground">Somente profissionais ativos, com unidade e sem setor. O setor é opcional.</p>
              </div>
              <div className="px-2 py-1 bg-muted rounded text-[10px] text-muted-foreground border flex items-center gap-1">
                <Info className="h-3 w-3" />
                Diagnóstico: A ({formatMetric(summary.profWithUnit)}) = B ({formatMetric(summary.profWithSetor)}) + C ({formatMetric(summary.profWithoutSetor)})
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {dadosIndisponiveis ? <p className="p-6 text-sm text-muted-foreground">Lista informativa indisponível.</p> : (
                <DataTable rows={summary.semSetorDetalhado} columns={semSetorCols} loading={isLoading} emptyTitle="Nenhum profissional sem setor nesta visão" getRowKey={(r) => r.id} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="setores-vazios" className="mt-4">
          <Card>
            <CardHeader className="py-3 border-b">
              <CardTitle className="text-sm font-semibold text-muted-foreground">
                Setores sem Profissionais Vinculados
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {dadosIndisponiveis ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Lista de setores indisponível.</p>
              ) : summary.emptySectors.length === 0 ? (
                <div className="text-sm text-center text-muted-foreground py-8">Todos os setores possuem pelo menos um profissional.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {summary.emptySectors.map((s: any) => (
                    <div key={s.id} className="flex items-center gap-2 p-2 rounded border bg-muted/10">
                      <Layers className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs">{s.nome}</span>
                      <Badge variant="outline" className="ml-auto text-[10px]">Vazio</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      
      <div role="status" aria-live="polite" className="rounded-xl border border-border/70 bg-muted/20 px-4 py-3 text-center text-xs text-muted-foreground">
        {dadosIndisponiveis
          ? "Não foi possível validar a consistência enquanto os dados estão indisponíveis."
          : `Regra de consistência: ${formatMetric(summary.profWithUnit)} (A — Total com Unidade) = ${formatMetric(summary.profWithSetor)} (B — Com Setor) + ${formatMetric(summary.profWithoutSetor)} (C — Sem Setor). A ausência de setor não é pendência cadastral.`}
      </div>
    </div>
  );
}
