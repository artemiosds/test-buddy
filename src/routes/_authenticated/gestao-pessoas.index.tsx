import { AtalhosGestaoSaude } from "@/components/gestao/atalhos-gestao-saude";
import { createFileRoute, Link, retainSearchParams } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  Users,
  UserCheck,
  UserMinus,
  Umbrella,
  FileText,
  UserX,
  Briefcase,
  Building2,
  Network,
  Tag,
  AlertCircle,
  Clock,
  CalendarRange,
  ShieldAlert,
  LayoutDashboard,
  Activity,
  ChevronRight,
} from "lucide-react";

import { useAnalytics } from "@/hooks/use-analytics";
import { categoriaDoCargo } from "@/lib/cargo-categorias";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { useIntelligence } from "@/hooks/use-intelligence";
import { buildWorkforceAlertItems } from "@/lib/workforce-alerts";
import { EmptyState, KpiCard, PageHeader, StatusBadge, FilterBar } from "@/components/shared";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { PermissionGate } from "@/components/permission-gate";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { relatorioPainelAbnt } from "@/lib/painel-abnt";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SemaforoCard,
  TendenciaKpi,
  IntegridadeCard,
  InsightsCard,
} from "@/components/intelligence";
import { useNavigate } from "@tanstack/react-router";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { useCompetenciasLookup, useUnidadesLookup } from "@/hooks/use-lookups";
import {
  workforceFiltersValidator,
  resolveWorkforceFilters,
  mergeWorkforceFilters,
  WORKFORCE_FILTER_KEYS,
  type WorkforceFilters,
} from "@/lib/workforce-filters";
import { formatWorkforceCompetenciaLabel } from "@/lib/workforce-dashboard";

export const Route = createFileRoute("/_authenticated/gestao-pessoas/")({ 
  validateSearch: workforceFiltersValidator,
  search: { middlewares: [retainSearchParams([...WORKFORCE_FILTER_KEYS])] },
  head: () => ({
    meta: [
      { title: "Resumo da Secretaria — Gestão da Saúde" },
      {
        name: "description",
        content: "Visão executiva consolidada de pessoas, estrutura e operação.",
      },
    ],
  }),
  component: () => (
    <PermissionGate
      permission="dashboard.visualizar"
      fallback={
        <div className="p-6 text-sm text-muted-foreground">
          Sem permissão para visualizar este painel.
        </div>
      }
    >
      <DashboardExecutivo />
    </PermissionGate>
  ),
});

function n(v: number | undefined | null) {
  return (v ?? 0).toLocaleString("pt-BR");
}

function DashboardExecutivo() {
  const search = Route.useSearch() as WorkforceFilters;
  const routeNavigate = useNavigate({ from: Route.fullPath });
  const { data: competenciaAtiva } = useCompetenciaAtiva();
  const competenciasQ = useCompetenciasLookup();
  const unidadesQ = useUnidadesLookup({ ativasOnly: true });
  const resolved = resolveWorkforceFilters(search, competenciaAtiva?.id ?? null);
  const compSel = search.competencia === "" ? "__ativa__" : search.competencia;
  const unidadeSel = search.unidade === "" ? "__all__" : search.unidade;
  const statusSel = search.status === "" ? "__all__" : search.status;
  const patchFilter = (patch: Partial<WorkforceFilters>) =>
    routeNavigate({
      search: (prev: WorkforceFilters) => mergeWorkforceFilters(prev, patch),
      replace: true,
    });

  const { unidadePadraoId, isMaster: isMasterUser } = useUnitScope();
  const effectiveUnidadeId = resolved.unidadeId || (!isMasterUser ? unidadePadraoId : undefined);

  const a = useAnalytics({
    competenciaId: resolved.competenciaId,
    unidadeId: effectiveUnidadeId,
    status: resolved.status,
  });
  const intel = useIntelligence(a);
  const navigate = useNavigate();

  const competenciaLabel = (mes: number, ano: number) => `${String(mes).padStart(2, "0")}/${ano}`;
  const periodoLabel = formatWorkforceCompetenciaLabel(
    a.competenciaId,
    competenciasQ.data,
    competenciaAtiva,
  );

  const status = a.statusBreakdown.data ?? {};
  // Regra institucional única de contagem (src/lib/kpis-forca-trabalho.ts).
  const kpisSit = a.kpisSituacao.data;
  const vinc = a.vinculoBreakdown.data;

  const topUnidades = useMemo(
    () => (a.distribuicaoUnidade.data ?? []).slice(0, 10),
    [a.distribuicaoUnidade.data],
  );
  // Ranking consolidado pelo De-Para gerencial de cargos: variações
  // descritivas do mesmo cargo (Técnico em Enfermagem etc.) somam numa linha.
  const topCargos = useMemo(() => {
    const acc = new Map<string, { nome: string; total: number }>();
    for (const r of a.distribuicaoCargo.data ?? []) {
      const cat = categoriaDoCargo(r.nome);
      const atual = acc.get(cat.slug) ?? { nome: cat.nome, total: 0 };
      atual.total += r.total ?? 0;
      acc.set(cat.slug, atual);
    }
    return [...acc.entries()]
      .map(([slug, v]) => ({ id: slug, nome: v.nome, total: v.total }))
      .sort((x, y) => y.total - x.total)
      .slice(0, 10);
  }, [a.distribuicaoCargo.data]);

  const alertItems = useMemo(
    () =>
      buildWorkforceAlertItems({
        alertas: a.alertas.data,
        // O Dashboard Executivo não faz a query de "pendências vencidas"
        // (isso é da Sala de Situação). Usamos 0 aqui — a fonte oficial
        // continua a Sala de Situação, evitando divergência de números.
        pendenciasVencidas: 0,
      }),
    [a.alertas.data],
  );

  return (
    <div className="p-4 md:p-6">
      <AtalhosGestaoSaude />
      <PageHeader
        eyebrow="Pessoas e unidades · Visão geral"
        title={isMasterUser ? "Resumo da Secretaria" : "Resumo da sua unidade"}
        description={
          isMasterUser
            ? "Visão consolidada de pessoas, estrutura e operação de toda a rede em tempo real."
            : "Visão consolidada de pessoas, estrutura e operação da unidade em tempo real."
        }
        actions={
          <BotaoRelatorioAbnt
            label="Imprimir PDF (ABNT)"
            variant="outline"
            disabled={a.loading}
            relatorio={() =>
              relatorioPainelAbnt({
                arquivo: "dashboard-executivo",
                titulo: isMasterUser
                  ? "Resumo da Secretaria"
                  : "Resumo da sua unidade",
                subtitulo: "Visão consolidada de pessoas, estrutura e operação",
                filtros: [
                  {
                    label: "Unidade",
                    valor:
                      effectiveUnidadeId
                        ? (unidadesQ.data ?? []).find((u) => u.id === effectiveUnidadeId)?.nome ??
                          "—"
                        : "Todas",
                  },
                  { label: "Status", valor: resolved.status || "Todos" },
                  {
                    label: "Período",
                    valor:
                      (competenciasQ.data ?? [])
                        .filter((c) => c.id === resolved.competenciaId)
                        .map((c) => competenciaLabel(c.mes, c.ano))[0] ??
                      (competenciaAtiva
                        ? competenciaLabel(competenciaAtiva.mes, competenciaAtiva.ano)
                        : "Competência ativa"),
                  },
                ],
                kpis: [
                  { label: "Total de profissionais", valor: kpisSit.total.toLocaleString("pt-BR") },
                  { label: "Ativos", valor: kpisSit.ativos.toLocaleString("pt-BR") },
                  {
                    label: "Disponível p/ escala",
                    valor: kpisSit.disponiveis.toLocaleString("pt-BR"),
                  },
                  { label: "Afastados", valor: kpisSit.afastados.toLocaleString("pt-BR") },
                  {
                    label: "Férias / licença prêmio",
                    valor: kpisSit.feriasLicencaPremio.toLocaleString("pt-BR"),
                  },
                  { label: "Desligados", valor: kpisSit.desligados.toLocaleString("pt-BR") },
                ],
                registros: kpisSit.total,
                blocos: [
                  {
                    titulo: "Top 10 unidades por profissionais",
                    head: ["Unidade", "Profissionais"],
                    body: topUnidades.map((u: any) => [u.nome, u.total]),
                    keepTogether: true,
                  },
                  {
                    titulo: "Top 10 cargos (consolidados pelo De-Para)",
                    head: ["Cargo", "Profissionais"],
                    body: topCargos.map((c) => [c.nome, c.total]),
                    keepTogether: true,
                  },
                  {
                    titulo: "Alertas da força de trabalho",
                    head: ["Alerta", "Quantidade"],
                    body: alertItems.map((i: any) => [i.label, i.value ?? 0]),
                    keepTogether: true,
                  },
                ],
                graficos: [
                  {
                    tipo: "barras",
                    titulo: "Profissionais por unidade",
                    dados: topUnidades.map((u: any) => ({ label: u.nome, valor: u.total })),
                    limite: 10,
                  },
                ],
                notas: [
                  "Ativos = em exercício + férias + licença prêmio; Disponível para escala = somente exercício pleno.",
                  "Cargos consolidados pelo De-Para gerencial para evitar listas fragmentadas.",
                ],
              })
            }
          />
        }
      />


      <div className="mt-4">
        <SemaforoCard
          semaforo={intel.semaforo}
          loading={intel.isLoading}
          onRefresh={() => a.refetch()}
        />
      </div>

      <div className="mt-4">
        <FilterBar>
          {isMasterUser && (
            <FilterBar.Field label="Unidade">
              <Select
                value={unidadeSel}
                onValueChange={(v) => patchFilter({ unidade: v === "__all__" ? "" : v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas</SelectItem>
                  {(unidadesQ.data ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.sigla ? `${u.sigla} — ${u.nome}` : u.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterBar.Field>
          )}
          <FilterBar.Field label="Status">
            <Select
              value={statusSel}
              onValueChange={(v) => patchFilter({ status: v === "__all__" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todos</SelectItem>
                <SelectItem value="ativo">Ativos</SelectItem>
                <SelectItem value="afastado">Afastados</SelectItem>
                <SelectItem value="ferias">Férias</SelectItem>
                <SelectItem value="licenca">Licenças</SelectItem>
                <SelectItem value="desligado">Desligados</SelectItem>
              </SelectContent>
            </Select>
          </FilterBar.Field>
          <FilterBar.Field label="Período">
            <Select
              value={compSel}
              onValueChange={(v) => patchFilter({ competencia: v === "__ativa__" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ativa__">
                  Ativa{" "}
                  {competenciaAtiva
                    ? `(${competenciaLabel(competenciaAtiva.mes, competenciaAtiva.ano)})`
                    : ""}
                </SelectItem>
                {(competenciasQ.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {competenciaLabel(c.mes, c.ano)}
                    {c.status ? ` · ${c.status}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterBar.Field>
        </FilterBar>
      </div>

      <nav aria-label="Atalhos para seções do painel" className="mt-4 overflow-x-auto">
        <div className="flex min-w-max flex-wrap gap-2 pb-1">
          {[
            { id: "blocos-funcionais", label: "Acessos rápidos" },
            { id: "tendencias", label: "Tendências" },
            { id: "pessoas", label: "Pessoas" },
            { id: "estrutura", label: "Estrutura" },
            { id: "operacao", label: "Operação" },
            { id: "integridade-inteligencia", label: "Integridade" },
            { id: "alertas-forca-trabalho", label: "Alertas" },
            { id: "distribuicao", label: "Distribuição" },
          ].map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="inline-flex min-h-8 items-center rounded-full border border-border/70 bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.label}
            </a>
          ))}
        </div>
      </nav>

      <Section id="blocos-funcionais" title="Blocos funcionais">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <BlockCard
            to="/sala-situacao"
            title="Visão Executiva"
            description="Situação das unidades, resumo de pessoal e indicadores."
            icon={<LayoutDashboard className="h-5 w-5" />}
            accent="📊"
          />
          <BlockCard
            to="/profissionais"
            title="Profissionais"
            description="Cadastro, gestão e situação funcional."
            icon={<Users className="h-5 w-5" />}
            accent="👥"
          />
          <BlockCard
            to="/unidades"
            title="Estrutura Organizacional"
            description="Unidades, setores, cargos e funções."
            icon={<Building2 className="h-5 w-5" />}
            accent="🏥"
          />
          <BlockCard
            to="/controle-forca-trabalho"
            title="Gestão Operacional"
            description="Força de trabalho, lotação e distribuição."
            icon={<Activity className="h-5 w-5" />}
            accent="📍"
          />
        </div>
      </Section>

      <Section id="tendencias" title="Tendências (vs. período anterior)">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <TendenciaKpi label="Horas extras" tendencia={intel.tendencias.horasExtras} invertBad />
          <TendenciaKpi label="Faltas" tendencia={intel.tendencias.faltas} invertBad />
          <TendenciaKpi
            label="Pendências abertas"
            tendencia={intel.tendencias.pendencias}
            invertBad
          />
          <TendenciaKpi label="Frequências aprovadas" tendencia={intel.tendencias.aprovadas} />
        </div>
      </Section>

      <Section id="pessoas" title="Pessoas">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard
            label="Total de profissionais"
            value={n(kpisSit.total || a.totalProfessionals.data)}
            loading={a.totalProfessionals.isLoading}
            icon={<Users className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: {} as never })}
          />
          <KpiCard
            label="Ativos"
            value={n(kpisSit.ativos)}
            hint="Em exercício + férias + licença prêmio"
            loading={a.kpisSituacao.isLoading}
            tone="success"
            icon={<UserCheck className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: { situacao: "ativos" } as never })}
          />
          <KpiCard
            label="Disponível p/ Escala"
            value={n(kpisSit.disponiveis)}
            hint="Em exercício pleno hoje"
            loading={a.kpisSituacao.isLoading}
            icon={<UserCheck className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: { situacao: "disponivel" } as never })}
          />
          <KpiCard
            label="Afastados"
            value={n(kpisSit.afastados)}
            hint="Afastamentos e licenças legais (inclui afastado por laudo)"
            loading={a.kpisSituacao.isLoading}
            tone="warning"
            icon={<UserMinus className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: { situacao: "afastados" } as never })}
          />
          <KpiCard
            label="Férias"
            value={n(status["ferias"])}
            loading={a.statusBreakdown.isLoading}
            icon={<Umbrella className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: { situacao: "ferias" } as never })}
          />
          <KpiCard
            label="Licença prêmio"
            value={n(status["licenca_premio"])}
            loading={a.statusBreakdown.isLoading}
            icon={<FileText className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: { situacao: "licenca_premio" } as never })}
          />
          <KpiCard
            label="Desligados"
            value={n(kpisSit.desligados)}
            loading={a.statusBreakdown.isLoading}
            tone="danger"
            icon={<UserX className="h-4 w-4" />}
            onClick={() => navigate({ to: "/profissionais", search: { situacao: "desligados" } as never })}
          />
          <KpiCard
            label="Efetivos"
            value={n(vinc?.efetivos)}
            loading={a.vinculoBreakdown.isLoading}
            icon={<Briefcase className="h-4 w-4" />}
          />
          <KpiCard
            label="Temporários"
            value={n(vinc?.temporarios)}
            loading={a.vinculoBreakdown.isLoading}
            icon={<Briefcase className="h-4 w-4" />}
          />
        </div>
      </Section>

      <Section id="estrutura" title="Estrutura">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard
            label="Total de unidades"
            value={n(a.totalUnidades.data)}
            loading={a.totalUnidades.isLoading}
            icon={<Building2 className="h-4 w-4" />}
            onClick={() => navigate({ to: "/unidades" })}
          />
          <KpiCard
            label="Total de setores"
            value={n(a.totalSetores.data)}
            loading={a.totalSetores.isLoading}
            icon={<Network className="h-4 w-4" />}
            className="cursor-pointer"
            onClick={() => navigate({ to: "/setores" })}
          />
          <KpiCard
            label="Total de cargos"
            value={n(a.totalCargos.data)}
            loading={a.totalCargos.isLoading}
            icon={<Briefcase className="h-4 w-4" />}
            onClick={() => navigate({ to: "/cargos-funcoes" })}
          />
          <KpiCard
            label="Total de funções"
            value={n(a.totalFuncoes.data)}
            loading={a.totalFuncoes.isLoading}
            icon={<Tag className="h-4 w-4" />}
            onClick={() => navigate({ to: "/cargos-funcoes" })}
          />
        </div>
      </Section>

      <Section id="operacao" title="Operação">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard
            label="Pendências abertas"
            value={n(a.pendencias.data)}
            loading={a.pendencias.isLoading}
            icon={<AlertCircle className="h-4 w-4" />}
            onClick={() => navigate({ to: "/pendencias", search: { status: "aberta" } as never })}
          />
          <KpiCard
            label="Horas extras (total)"
            value={n(a.totals.horasExtras)}
            loading={a.loading}
            hint="Somatório do período ativo"
            icon={<Clock className="h-4 w-4" />}
            onClick={() => navigate({ to: "/frequencias" })}
          />
          <KpiCard
            label="Faltas (total)"
            value={n(a.totals.faltas)}
            loading={a.loading}
            hint="Somatório do período ativo"
            icon={<AlertCircle className="h-4 w-4" />}
            onClick={() => navigate({ to: "/frequencias" })}
          />
          <KpiCard
            label="Período ativo"
            value={periodoLabel}
            icon={<CalendarRange className="h-4 w-4" />}
            onClick={() => navigate({ to: "/competencias" })}
          />
        </div>
      </Section>

      <Section id="integridade-inteligencia" title="Integridade & Inteligência">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <IntegridadeCard
            integridade={intel.integridade}
            onCampoClick={(chave) => {
              const map: Record<string, string> = {
                cargo: "sem-cargo",
                funcao: "sem-funcao",
                
                unidade: "sem-unidade",
                vinculo: "sem-vinculo",
              };
              const filtro = map[chave];
              if (filtro) {
                navigate({ to: "/profissionais", search: { integridade: filtro } as never });
              } else {
                navigate({ to: "/profissionais" });
              }
            }}
          />
          <InsightsCard insights={intel.insights} />
        </div>
      </Section>

      <Section id="alertas-forca-trabalho" title="Alertas de Força de Trabalho" icon={<ShieldAlert className="h-4 w-4" />}>
        <QueryFeedback
          loading={a.alertas.isLoading}
          error={a.alertas.isError}
          onRetry={() => a.alertas.refetch()}
          label="os alertas da força de trabalho"
        />
        {!a.alertas.isLoading && !a.alertas.isError && (alertItems.every((i) => i.count === 0) ? (
          <EmptyState
            title="Nenhum alerta ativo"
            description="Todos os cadastros críticos estão preenchidos."
          />
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {alertItems.map((i) => (
              <div
                key={i.id}
                className={
                  "flex items-center justify-between gap-2 rounded-md border p-3 text-sm " +
                  (i.count > 0 ? "border-warning-soft-foreground/30 bg-warning-soft/30" : "")
                }
              >
                <span className="flex-1 text-foreground">{i.label}</span>
                <span
                  className={
                    "font-semibold tabular-nums " +
                    (i.count > 0 ? "text-warning-soft-foreground" : "text-muted-foreground")
                  }
                >
                  {n(i.count)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={i.count === 0}
                  onClick={() => navigate({ to: i.to, search: (i.search ?? {}) as never })}
                >
                  Ver detalhes
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        ))}
      </Section>

      <Section id="distribuicao" title="Distribuição">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {isMasterUser && (
            <DistribuicaoTable
              title="Profissionais por unidade (top 10)"
              loading={a.distribuicaoUnidade.isLoading}
              rows={topUnidades.map((r) => ({
                id: r.id,
                nome: r.sigla ? `${r.sigla} — ${r.nome}` : r.nome,
                total: r.total,
              }))}
            />
          )}
          <DistribuicaoTable
            title="Profissionais por cargo (top 10)"
            loading={a.distribuicaoCargo.isLoading}
            rows={topCargos.map((r) => ({ id: r.id, nome: r.nome, total: r.total }))}
          />
        </div>
      </Section>

      {/* Referência de estados para o usuário */}
      <div className="mt-4 flex flex-wrap gap-2">
        {(["ativo", "afastado", "ferias", "licenca", "desligado"] as const).map((s) => (
          <StatusBadge key={s} domain="profissional" value={s} />
        ))}
      </div>
    </div>
  );
}

function BlockCard({
  to,
  title,
  description,
  icon,
  accent,
}: {
  to: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <Link
      to={to}
      className="hover-lift group flex items-start gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-sm transition hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 text-sm font-semibold text-foreground">
          <span aria-hidden>{accent}</span>
          <span className="truncate">{title}</span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
    </Link>
  );
}

function Section({
  id,
  title,
  icon,
  children,
}: {
  id?: string;
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="mt-6 scroll-mt-24 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="mb-4 flex items-center gap-2 border-b border-border/70 pb-3">
        {icon}
        <h2 id={headingId} className="text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function DistribuicaoTable({
  title,
  rows,
  loading,
}: {
  title: string;
  rows: { id: string; nome: string; total: number }[];
  loading?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-background">
      <div className="border-b border-border/70 bg-muted/30 px-4 py-3 text-xs font-semibold tracking-wide text-foreground">
        {title}
      </div>
      {loading ? (
        <div className="p-4 text-sm text-muted-foreground">Carregando…</div>
      ) : rows.length === 0 ? (
        <EmptyState title="Sem dados" description="Nenhum registro para exibir." className="m-3" />
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-border/60 transition-colors odd:bg-muted/20 hover:bg-accent/40 last:border-0">
                <td className="w-12 px-4 py-3 text-xs tabular-nums text-muted-foreground">{i + 1}</td>
                <td className="px-4 py-3 font-medium">{r.nome}</td>
                <td className="w-24 px-4 py-3 text-right font-semibold tabular-nums">
                  {r.total.toLocaleString("pt-BR")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
