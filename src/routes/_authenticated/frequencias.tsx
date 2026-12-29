import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { iniciarFrequencia } from "@/lib/competencias.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, FilterBar, PageHeader, StatusBadge } from "@/components/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Building2, CalendarDays, Plus, FileText, RotateCcw, Search } from "lucide-react";
import { usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import type { Database } from "@/integrations/supabase/types";
import { FrequencyWorkspaceNav } from "@/components/frequencias/frequency-workspace-nav";
import { countVisibleFrequencySheets, frequencyContextSearch, frequencySheetTarget, frequencyWorkspaceSearchSchema, matchesFrequencyQuickView, resolveFrequencyLookupState, resolveFrequencySheetLookupState, resolveWorkspaceUnit, type FrequencyQuickView, type FrequencyWorkspaceSearch } from "@/lib/frequency-workspace";
import { classificarEtapaCicloRetificacao, linhaTemApontamento, rotuloEventoRetificacao, type EventoCicloRetificacao } from "@/lib/frequencia-retificacao";
import { classificarPendenciasFase37, identificarApontamentosZeradosFase37, resumirEquipeAtivaFase37, resumirStatusCompetenciaUnidadeFase37 } from "@/lib/auditoria-inteligente-folhas";
import { RetificacoesOverview, type RetificacaoOverviewItem } from "@/components/frequencias/RetificacoesOverview";
import type { FolhaEnviadaProporcaoRetificacao } from "@/lib/retificacao-proporcoes";
import { calcularEvolucaoRetificacao } from "@/lib/retificacao-evolucao";
import { calcularAnaliseTendenciasRetificacao } from "@/lib/retificacao-tendencias";
import { ALL_UNITS } from "@/lib/unidade-escopo";
import { AvisosUteisPerfil } from "@/components/dashboard/AvisosUteisPerfil";

const Efetivos = lazy(() => import("@/components/frequencias/frequencias-efetivos-page").then(module => ({ default: module.FrequenciasEfetivosPage })));
const Contratados = lazy(() => import("@/components/frequencias/frequencias-contratados-page").then(module => ({ default: module.FrequenciasContratadosPage })));
const Profissionais = lazy(() => import("@/components/frequencias/frequency-professionals").then(module => ({ default: module.FrequencyProfessionals })));

const STATUS_FOLHAS_ACIONAVEIS_FASE37 = ["rascunho", "devolvida", "rejeitada", "com_pendencias"] as const;

export const Route = createFileRoute("/_authenticated/frequencias")({ 
  validateSearch: search => frequencyWorkspaceSearchSchema.parse(search),
  component: FrequencyWorkspace,
});

function FrequencyWorkspace() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { has, isLoading: permissionsLoading } = usePermissions();
  const unitScope = useUnitScope();
  const { data: competencias = [], isLoading: competenciasLoading, isError: competenciasError } = useQuery({
    queryKey: ["competencias-lista"],
    enabled: !permissionsLoading && has("frequencia.visualizar"),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("competencias")
        .select("id, ano, mes, status, prazo_envio")
        .is("deleted_at", null)
        .order("ano", { ascending: false })
        .order("mes", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  // Inicializa e valida competência/unidade em uma única navegação para evitar
  // atualizações concorrentes dos parâmetros da URL na primeira abertura da área.
  useEffect(() => {
    if (permissionsLoading || !has("frequencia.visualizar")) return;

    const patch: { competenciaId?: string; unidadeId?: string | undefined } = {};
    if (!search.competenciaId && !competenciasLoading && competencias.length) {
      let remembered = "";
      try { remembered = localStorage.getItem("hsm-frequencias-last-competencia") ?? ""; } catch { /* Preferência opcional do navegador. */ }
      const initial = competencias.find(item => item.id === remembered) ?? competencias[0];
      if (initial) patch.competenciaId = initial.id;
    }

    if (!unitScope.isLoading) {
      const requested = search.unidadeId;
      if (requested) {
        const allowed = unitScope.isGlobal
          ? requested === ALL_UNITS || unitScope.unidadesList.some(unit => unit.id === requested)
          : unitScope.unidadesPermitidas.includes(requested);
        if (!allowed) {
          patch.unidadeId = resolveWorkspaceUnit(
            unitScope.selectedUnitId,
            unitScope.isGlobal,
            unitScope.unidadesPermitidas,
            unitScope.unidadesList.map(unit => unit.id),
          );
        }
      } else {
        const initial = resolveWorkspaceUnit(
          unitScope.selectedUnitId,
          unitScope.isGlobal,
          unitScope.unidadesPermitidas,
          unitScope.unidadesList.map(unit => unit.id),
        );
        if (initial) patch.unidadeId = initial;
      }
    }

    if (Object.keys(patch).length) {
      void navigate({
        to: "/frequencias",
        search: previous => frequencyContextSearch(previous as FrequencyWorkspaceSearch, patch),
        replace: true,
      });
    }
  }, [
    permissionsLoading, has, search.competenciaId, search.unidadeId, competenciasLoading, competencias,
    unitScope.isGlobal, unitScope.isLoading, unitScope.selectedUnitId, unitScope.unidadesList,
    unitScope.unidadesPermitidas, navigate,
  ]);

  // A unidade ativa só muda depois que o blocker permitiu a navegação da URL.
  useEffect(() => {
    if (unitScope.isLoading) return;
    const requested = search.unidadeId;
    if (requested === ALL_UNITS && unitScope.isGlobal) {
      if (unitScope.selectedUnitId !== null) unitScope.setSelectedUnitId(null);
      return;
    }
    const allowed = !!requested && (unitScope.isGlobal
      ? unitScope.unidadesList.some(unit => unit.id === requested)
      : unitScope.unidadesPermitidas.includes(requested));
    if (allowed && requested && unitScope.selectedUnitId !== requested) {
      unitScope.setSelectedUnitId(requested);
    }
  }, [
    search.unidadeId, unitScope.isGlobal, unitScope.isLoading, unitScope.selectedUnitId,
    unitScope.unidadesList, unitScope.unidadesPermitidas, unitScope.setSelectedUnitId,
  ]);

  useEffect(() => {
    if (!search.competenciaId) return;
    try { localStorage.setItem("hsm-frequencias-last-competencia", search.competenciaId); } catch { /* Preferência opcional. */ }
  }, [search.competenciaId]);

  if (permissionsLoading) return <p className="p-4 text-sm text-muted-foreground">Verificando permissões...</p>;
  if (!has("frequencia.visualizar")) return <p role="alert" className="p-4 text-sm">Você não possui permissão para visualizar frequências.</p>;

  const competenciaId = search.competenciaId ?? "";
  const unidadeId = search.unidadeId ?? "";
  const key = `${search.aba ?? "geral"}:${competenciaId}:${unidadeId}`;
  const activeTab = search.aba ?? "geral";
  const unidadeValue = unidadeId;
  const competenciaSelecionada = competencias.find(item => item.id === competenciaId);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Operação · Recursos Humanos" title="Gestão de Frequências"
        description="Folhas, retificações e consulta de profissionais em um único espaço de trabalho." className="mb-0" />
      <AvisosUteisPerfil />
      <section aria-label="Contexto da Gestão de Frequências"
        className="grid gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:gap-4 sm:p-4 md:grid-cols-2">
        <div className="md:col-span-2 flex items-center gap-2 border-b border-border/60 pb-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><CalendarDays className="h-4 w-4" /></span>
          <div><h2 className="text-sm font-semibold text-foreground">Contexto compartilhado</h2>
            <p className="text-xs text-muted-foreground">Competência e unidade acompanham todos os módulos desta área.</p></div>
        </div>
        {search.aba !== "efetivos" && search.aba !== "contratados" && (<>
        <div className="min-w-0">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Competência</label>
          <Select value={competenciaId} onValueChange={id => void navigate({ to: "/frequencias", search: previous => frequencyContextSearch(previous as FrequencyWorkspaceSearch, { competenciaId: id }), replace: true })}
            disabled={competenciasLoading || competencias.length === 0}>
            <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Selecione a competência" /></SelectTrigger>
            <SelectContent>{competencias.map(item => <SelectItem key={item.id} value={item.id}>{MESES[item.mes - 1]}/{item.ano} · {item.status}</SelectItem>)}</SelectContent>
          </Select>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">Status da competência:</span>
            <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[10px] font-semibold">
              {competenciaSelecionada ? String(competenciaSelecionada.status ?? "—").replaceAll("_", " ") : "Não selecionada"}
            </Badge>
          </div>
          {competenciasError && <p role="alert" className="mt-1 text-xs text-destructive">Não foi possível carregar as competências. Atualize a página para tentar novamente.</p>}
        </div>
        <div className="min-w-0">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Unidade</label>
          <Select value={unidadeValue} onValueChange={value => void navigate({ to: "/frequencias", search: previous => frequencyContextSearch(previous as FrequencyWorkspaceSearch, { unidadeId: value }), replace: true })}
            disabled={unitScope.isLoading || unitScope.locked || (!unitScope.isGlobal && !unitScope.unidadesList.length)}>
            <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Selecione a unidade" /></SelectTrigger>
            <SelectContent>
              {unitScope.isGlobal && <SelectItem value={ALL_UNITS}>Todas as Unidades</SelectItem>}
              {unitScope.unidadesList.map(unit => <SelectItem key={unit.id} value={unit.id}>{unit.nome}{unit.sigla ? ` (${unit.sigla})` : ""}</SelectItem>)}
            </SelectContent>
          </Select>
          {unitScope.locked && <p className="mt-1.5 text-xs text-muted-foreground">Unidade vinculada ao seu perfil.</p>}
        </div>
        </>)}
        <div className="md:col-span-2 border-t border-border/60 pt-3">
          <FrequencyWorkspaceNav embedded active={activeTab} competenciaId={competenciaId} unidadeId={unidadeId}
            setores={search.setores ?? (search.setorId ? [search.setorId] : undefined)} />
        </div>
      </section>
      <Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">Carregando área de frequência...</p>}>
        {search.aba === "efetivos"
          ? <Efetivos key={key} contextManaged showWorkspaceNav={false} />
          : search.aba === "contratados"
            ? <Contratados key={key} contextManaged showWorkspaceNav={false} />
            : search.aba === "profissionais"
              ? <Profissionais key={key} contextManaged showWorkspaceNav={false} />
              : <FrequenciasPage
              key={key}
              prazoEnvioCompetencia={competenciaSelecionada?.prazo_envio ?? null}
              competenciasHistoricas={competencias.map((competencia) => ({
                id: competencia.id,
                ano: competencia.ano,
                mes: competencia.mes,
                label: `${String(competencia.mes).padStart(2, "0")}/${competencia.ano}`,
              }))}
            />}
      </Suspense>
    </div>
  );
}

type TipoFreq = Database["public"]["Enums"]["tipo_frequencia"];
type CompetenciaHistoricaRetificacao = { id: string; ano: number; mes: number; label: string };

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function FrequenciasPage({ prazoEnvioCompetencia = null, competenciasHistoricas = [] }: {
  prazoEnvioCompetencia?: string | null;
  competenciasHistoricas?: readonly CompetenciaHistoricaRetificacao[];
}) {
  const { has } = usePermissions();
  const unitScope = useUnitScope();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const competenciaId = search.competenciaId ?? "";
  const unidadeId = search.unidadeId ?? "";
  const [tipoFiltro, setTipoFiltro] = useState<TipoFreq | "todos">("todos");
  const [busca, setBusca] = useState("");
  const [visaoRapida, setVisaoRapida] = useState<FrequencyQuickView>("todas");
  const competenciasComparacao = useMemo(() => {
    const ordenadas = [...competenciasHistoricas].sort((a, b) =>
      b.ano - a.ano || b.mes - a.mes,
    );
    const indiceSelecionado = ordenadas.findIndex((item) => item.id === competenciaId);
    if (indiceSelecionado < 0) return [];
    // Compara a competência selecionada com até cinco competências anteriores.
    return ordenadas.slice(indiceSelecionado, indiceSelecionado + 6).reverse();
  }, [competenciasHistoricas, competenciaId]);
  const idsCompetenciasComparacao = useMemo(
    () => competenciasComparacao.map((item) => item.id),
    [competenciasComparacao],
  );

  const {
    data: unidadesComp,
    isLoading: unidadesLoading,
    isError: unidadesError,
    refetch: refetchUnidades,
  } = useQuery({
    queryKey: ["competencia-unidades-freq", competenciaId],
    enabled: !!competenciaId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("competencia_unidades")
        .select("id, unidade_id, status, unidades(id, nome, sigla, cnes, responsavel_nome)")
        .eq("competencia_id", competenciaId)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: frequencias, isFetching: frequenciasFetching, isError: frequenciasError, refetch: refetchFrequencias } = useQuery({
    queryKey: ["frequencias", competenciaId],
    enabled: !!competenciaId && !!unidadesComp?.length,
    queryFn: async () => {
      const cuIds = unidadesComp!.map((u) => u.id);
      const { data, error } = await supabase
        .from("frequencias")
        .select(
          "id, competencia_unidade_id, tipo, setor_id, status, total_profissionais, data_envio, data_aprovacao",
        )
        .in("competencia_unidade_id", cuIds)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const unidadesNoEscopo = useMemo(
    () => (unidadesComp ?? []).filter((unidade) =>
      unitScope.isGlobal || unitScope.unidadesPermitidas.includes(unidade.unidade_id),
    ),
    [unidadesComp, unitScope.isGlobal, unitScope.unidadesPermitidas],
  );
  const {
    data: unidadesCompetenciasComparacao = [],
    isLoading: carregandoUnidadesComparacao,
    isError: erroUnidadesComparacao,
    refetch: refetchUnidadesComparacao,
  } = useQuery({
    queryKey: ["retificacao-evolucao-unidades", idsCompetenciasComparacao, unidadeId, unitScope.isGlobal, unitScope.unidadesPermitidas],
    enabled: idsCompetenciasComparacao.length > 0 && !unitScope.isLoading &&
      (unitScope.isGlobal || unitScope.unidadesPermitidas.length > 0),
    staleTime: 60_000,
    queryFn: async () => {
      let query = supabase
        .from("competencia_unidades")
        .select("id, competencia_id, unidade_id, unidades(id, nome, sigla, cnes)")
        .in("competencia_id", idsCompetenciasComparacao)
        .is("deleted_at", null);
      if (!unitScope.isGlobal) query = query.in("unidade_id", unitScope.unidadesPermitidas);
      if (unidadeId && unidadeId !== ALL_UNITS) query = query.eq("unidade_id", unidadeId);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
  const idsVinculosComparacao = useMemo(
    () => [...new Set(unidadesCompetenciasComparacao.map((item) => item.id))],
    [unidadesCompetenciasComparacao],
  );
  const {
    data: frequenciasCompetenciasComparacao = [],
    isLoading: carregandoFrequenciasComparacao,
    isError: erroFrequenciasComparacao,
    refetch: refetchFrequenciasComparacao,
  } = useQuery({
    queryKey: ["retificacao-evolucao-folhas", idsCompetenciasComparacao, idsVinculosComparacao],
    enabled: idsVinculosComparacao.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencias")
        .select("id, competencia_unidade_id, tipo, setor_id, status, data_envio, data_aprovacao")
        .in("competencia_unidade_id", idsVinculosComparacao)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });
  const folhasComparacao = useMemo(() => {
    const vinculos = new Map(unidadesCompetenciasComparacao.map((item) => [item.id, item] as const));
    const competencias = new Map(competenciasComparacao.map((item) => [item.id, item] as const));
    const q = busca.trim().toLocaleLowerCase("pt-BR");
    const setoresDoContexto = search.unidadeId === unidadeId
      ? (search.setores ?? (search.setorId ? [search.setorId] : []))
      : [];
    const statusEnviados = new Set([
      "devolvida", "com_pendencias", "enviada", "em_analise",
      "aprovada", "rejeitada", "parcialmente_enviada",
    ]);
    return frequenciasCompetenciasComparacao.flatMap((freq) => {
      const status = String(freq.status ?? "").trim().toLowerCase();
      if (!statusEnviados.has(status) || (tipoFiltro !== "todos" && freq.tipo !== tipoFiltro)) return [];
      const vinculo = vinculos.get(freq.competencia_unidade_id ?? "");
      if (!vinculo) return [];
      if (setoresDoContexto.length && (!freq.setor_id || !setoresDoContexto.includes(freq.setor_id))) return [];
      const unidade = vinculo.unidades;
      if (q) {
        const nome = unidade?.nome?.toLocaleLowerCase("pt-BR") ?? "";
        const sigla = unidade?.sigla?.toLocaleLowerCase("pt-BR") ?? "";
        const cnes = unidade?.cnes?.toLocaleLowerCase("pt-BR") ?? "";
        if (!nome.includes(q) && !sigla.includes(q) && !cnes.includes(q)) return [];
      }
      const competencia = competencias.get(vinculo.competencia_id);
      if (!competencia) return [];
      return [{
        id: freq.id,
        competenciaId: vinculo.competencia_id,
        competenciaLabel: competencia.label,
        unidadeId: vinculo.unidade_id,
        unidadeNome: unidade?.nome ?? "Unidade sem nome",
        tipo: freq.tipo as "efetivos" | "contratados",
        status,
        setorId: freq.setor_id,
        setorNome: undefined as string | undefined,
      }];
    });
  }, [
    unidadesCompetenciasComparacao, competenciasComparacao, frequenciasCompetenciasComparacao,
    busca, tipoFiltro, unidadeId, search.unidadeId, search.setores, search.setorId,
  ]);
  const idsFolhasComparacao = useMemo(
    () => [...new Set(folhasComparacao.map((folha) => folha.id))],
    [folhasComparacao],
  );
  const {
    data: eventosComparacao = [],
    isLoading: carregandoEventosComparacao,
    isError: erroEventosComparacao,
    refetch: refetchEventosComparacao,
  } = useQuery({
    queryKey: ["retificacao-evolucao-historico", idsCompetenciasComparacao, idsFolhasComparacao],
    enabled: idsFolhasComparacao.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<EventoCicloRetificacao[]> => {
      const { data: historico, error: historicoError } = await supabase
        .from("frequencia_historico")
        .select("id, frequencia_id, acao, status_anterior, status_novo, justificativa, created_at, executado_nome, executado_perfil")
        .in("frequencia_id", idsFolhasComparacao)
        .order("created_at", { ascending: false });
      const eventosNovos: EventoCicloRetificacao[] = (historico ?? []).map((item) => ({
        id: item.id,
        frequencia_id: item.frequencia_id,
        acao: item.acao,
        status_anterior: item.status_anterior,
        status_novo: item.status_novo,
        observacao: item.justificativa,
        created_at: item.created_at,
        autor: item.executado_nome || "Usuário HSM",
        perfil: item.executado_perfil,
      }));
      const idsComHistoricoNovo = new Set((historico ?? []).map((item) => item.frequencia_id));
      const idsLegados = historicoError
        ? idsFolhasComparacao
        : idsFolhasComparacao.filter((id) => !idsComHistoricoNovo.has(id));
      let eventosLegados: EventoCicloRetificacao[] = [];
      if (idsLegados.length > 0) {
        const { data: legado, error: legadoError } = await supabase
          .from("frequencia_aprovacoes")
          .select("id, frequencia_id, acao, status_anterior, status_novo, observacoes, created_at, executado_por, usuarios:executado_por(nome_completo)")
          .in("frequencia_id", idsLegados)
          .order("created_at", { ascending: false });
        if (legadoError) throw legadoError;
        eventosLegados = (legado ?? []).map((item: any) => ({
          id: item.id,
          frequencia_id: item.frequencia_id,
          acao: item.acao,
          status_anterior: item.status_anterior,
          status_novo: item.status_novo,
          observacao: item.observacoes,
          created_at: item.created_at,
          autor: item.usuarios?.nome_completo || "Sistema",
          perfil: null,
        }));
      }
      return [...eventosNovos, ...eventosLegados].sort(
        (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      );
    },
  });
  const folhasComparacaoComEtapa = useMemo(() => {
    const porFolha = new Map<string, EventoCicloRetificacao[]>();
    for (const evento of eventosComparacao) {
      const atuais = porFolha.get(evento.frequencia_id) ?? [];
      atuais.push(evento);
      porFolha.set(evento.frequencia_id, atuais);
    }
    return folhasComparacao.map((folha) => ({
      ...folha,
      etapa: classificarEtapaCicloRetificacao(folha.status, porFolha.get(folha.id) ?? []) ?? "retificacao_concluida",
    }));
  }, [folhasComparacao, eventosComparacao]);
  const evolucaoRetificacao = useMemo(
    () => calcularEvolucaoRetificacao(competenciasComparacao, folhasComparacaoComEtapa, eventosComparacao),
    [competenciasComparacao, folhasComparacaoComEtapa, eventosComparacao],
  );
  const evolucaoRetificacaoCarregando = carregandoUnidadesComparacao || carregandoFrequenciasComparacao || carregandoEventosComparacao;
  const evolucaoRetificacaoErro = erroUnidadesComparacao || erroFrequenciasComparacao || erroEventosComparacao;
  const tentarNovamenteEvolucao = () => {
    void refetchUnidadesComparacao();
    void refetchFrequenciasComparacao();
    void refetchEventosComparacao();
  };
  const unidadeIdsEscopo = useMemo(
    () => [...new Set(unidadesNoEscopo.map((unidade) => unidade.unidade_id))],
    [unidadesNoEscopo],
  );
  const frequenciasNoEscopo = useMemo(() => {
    const vinculosPermitidos = new Set(unidadesNoEscopo.map((unidade) => unidade.id));
    return (frequencias ?? []).filter((folha) =>
      !!folha.competencia_unidade_id && vinculosPermitidos.has(folha.competencia_unidade_id),
    );
  }, [frequencias, unidadesNoEscopo]);

  const {
    data: profissionaisEquipe = [],
    isLoading: profissionaisEquipeLoading,
    isError: profissionaisEquipeError,
  } = useQuery({
    queryKey: ["fase37-equipe-unidades", competenciaId, unidadeIdsEscopo],
    enabled: !!competenciaId && !unitScope.isLoading && unidadeIdsEscopo.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select("id, nome_completo, unidade_id, setor_id, cpf, pis_pasep, status, situacao_funcional, vinculos(natureza)")
        .in("unidade_id", unidadeIdsEscopo)
        .is("deleted_at", null)
        .order("nome_completo")
        .limit(50000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const profissionaisClassificacao = useMemo(
    () => profissionaisEquipe.map((profissional) => ({
      id: profissional.id,
      nome: profissional.nome_completo ?? "Profissional sem nome",
      unidade_id: profissional.unidade_id,
      setor_id: profissional.setor_id,
      cpf: profissional.cpf,
      pis_pasep: profissional.pis_pasep,
      status: profissional.status,
      situacao_funcional: profissional.situacao_funcional,
      natureza: profissional.vinculos?.natureza ?? null,
    })),
    [profissionaisEquipe],
  );
  const equipePorUnidade = useMemo(
    () => resumirEquipeAtivaFase37(profissionaisClassificacao),
    [profissionaisClassificacao],
  );

  const frequenciasComAcao = useMemo(
    () => frequenciasNoEscopo.filter((folha) => STATUS_FOLHAS_ACIONAVEIS_FASE37.includes(String(folha.status ?? "").toLowerCase() as (typeof STATUS_FOLHAS_ACIONAVEIS_FASE37)[number])),
    [frequenciasNoEscopo],
  );
  const idsFolhasEfetivosAcao = useMemo(
    () => frequenciasComAcao.filter((folha) => folha.tipo === "efetivos").map((folha) => folha.id),
    [frequenciasComAcao],
  );
  const unidadesContratadosAcao = useMemo(() => {
    const unidadePorVinculo = new Map(unidadesNoEscopo.map((unidade) => [unidade.id, unidade.unidade_id] as const));
    return [...new Set(frequenciasComAcao
      .filter((folha) => folha.tipo === "contratados")
      .map((folha) => unidadePorVinculo.get(folha.competencia_unidade_id))
      .filter((id): id is string => !!id))];
  }, [frequenciasComAcao, unidadesNoEscopo]);

  const {
    data: linhasEfetivosFase37 = [],
    isLoading: linhasEfetivosFase37Loading,
    isError: linhasEfetivosFase37Error,
  } = useQuery({
    queryKey: ["fase37-linhas-efetivos", competenciaId, idsFolhasEfetivosAcao],
    enabled: idsFolhasEfetivosAcao.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_profissional")
        .select("frequencia_id, profissional_id, dias_trabalhados, faltas_injustificadas, atestado, ferias, licenca_premio, ferias_integral, plantoes_extras, sobreaviso")
        .in("frequencia_id", idsFolhasEfetivosAcao)
        .is("deleted_at", null)
        .limit(50000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const {
    data: linhasContratadosFase37 = [],
    isLoading: linhasContratadosFase37Loading,
    isError: linhasContratadosFase37Error,
  } = useQuery({
    queryKey: ["fase37-linhas-contratados", competenciaId, unidadesContratadosAcao],
    enabled: !!competenciaId && unidadesContratadosAcao.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencias_contratados")
        .select("unidade_id, profissional_id, dias_trabalhados, dias_falta, atestado, plantoes, sobreaviso")
        .eq("competencia_id", competenciaId)
        .in("unidade_id", unidadesContratadosAcao)
        .is("deleted_at", null)
        .limit(50000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const linhasParaClassificacao = useMemo(() => {
    const profissionaisPorId = new Map(profissionaisClassificacao.map((profissional) => [profissional.id, profissional] as const));
    const frequenciasPorId = new Map(frequenciasNoEscopo.map((folha) => [folha.id, folha] as const));
    const unidadePorVinculo = new Map(unidadesNoEscopo.map((unidade) => [unidade.id, unidade.unidade_id]));
    const linhas: Array<{
      profissional_id: string;
      folha_id: string;
      unidade_id: string;
      tipo: "efetivos" | "contratados";
      setor_id: string | null;
      dias_trabalhados: unknown;
      atestado?: unknown;
      faltas_injustificadas?: unknown;
      dias_falta?: unknown;
      ferias?: unknown;
      licenca_premio?: unknown;
      ferias_integral?: unknown;
      plantoes_extras?: unknown;
      plantoes?: unknown;
      sobreaviso?: unknown;
    }> = [];

    for (const linha of linhasEfetivosFase37) {
      const folha = frequenciasPorId.get(linha.frequencia_id);
      const profissional = profissionaisPorId.get(linha.profissional_id);
      const unidadeIdDaFolha = folha ? unidadePorVinculo.get(folha.competencia_unidade_id) : undefined;
      if (!folha || folha.tipo !== "efetivos" || !profissional || !unidadeIdDaFolha) continue;
      linhas.push({
        ...linha,
        folha_id: folha.id,
        unidade_id: unidadeIdDaFolha,
        tipo: "efetivos",
        setor_id: folha.setor_id,
      });
    }

    const frequenciasContratados = frequenciasComAcao.filter((folha) => folha.tipo === "contratados");
    for (const linha of linhasContratadosFase37) {
      const profissional = profissionaisPorId.get(linha.profissional_id);
      if (!profissional) continue;
      const folhasDaUnidade = frequenciasContratados.filter((folha) =>
        unidadePorVinculo.get(folha.competencia_unidade_id) === linha.unidade_id,
      );
      const folha = folhasDaUnidade.find((item) => !!item.setor_id && item.setor_id === profissional.setor_id)
        ?? folhasDaUnidade.find((item) => !item.setor_id);
      // Não associar um profissional à folha de outro setor por fallback.
      if (!folha) continue;
      linhas.push({
        ...linha,
        folha_id: folha.id,
        unidade_id: linha.unidade_id,
        tipo: "contratados",
        setor_id: folha.setor_id,
      });
    }

    return linhas;
  }, [
    profissionaisClassificacao, frequenciasNoEscopo, unidadesNoEscopo,
    linhasEfetivosFase37, frequenciasComAcao, linhasContratadosFase37,
  ]);

  const profissionaisSemDiasFase37 = useMemo(
    () => identificarApontamentosZeradosFase37({
      linhas: linhasParaClassificacao,
      profissionais: profissionaisClassificacao,
    }),
    [linhasParaClassificacao, profissionaisClassificacao],
  );

  const classificacaoFase37Carregando =
    unidadesLoading || frequenciasFetching || unitScope.isLoading ||
    profissionaisEquipeLoading || linhasEfetivosFase37Loading || linhasContratadosFase37Loading;
  const classificacaoFase37Erro =
    unidadesError || frequenciasError || profissionaisEquipeError ||
    linhasEfetivosFase37Error || linhasContratadosFase37Error;

  const classificacaoFase37 = useMemo(() => {
    if (classificacaoFase37Carregando || classificacaoFase37Erro) return undefined;
    const unidadePorVinculo = new Map(unidadesNoEscopo.map((unidade) => [unidade.id, unidade.unidade_id]));
    return classificarPendenciasFase37({
      folhas: frequenciasNoEscopo.map((folha) => ({
        id: folha.id,
        status: String(folha.status ?? ""),
        prazo_envio: prazoEnvioCompetencia,
        unidade_id: unidadePorVinculo.get(folha.competencia_unidade_id) ?? null,
        tipo: folha.tipo as "efetivos" | "contratados",
        setor_id: folha.setor_id,
      })),
      profissionais: profissionaisClassificacao,
      profissionaisSemDias: profissionaisSemDiasFase37,
    });
  }, [
    classificacaoFase37Carregando, classificacaoFase37Erro, unidadesNoEscopo,
    frequenciasNoEscopo, prazoEnvioCompetencia, profissionaisClassificacao, profissionaisSemDiasFase37,
  ]);

  const freqIds = frequenciasNoEscopo.map((f) => f.id);
  const { data: pendCountByFreq, isFetching: pendenciasFetching, isError: pendenciasError, refetch: refetchPendencias } = useQuery({
    queryKey: ["pendencias-por-frequencia", competenciaId, freqIds],
    enabled: freqIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_pendencias")
        .select("frequencia_id, status")
        .in("frequencia_id", freqIds)
        .in("status", ["aberta", "respondida"])
        .is("deleted_at", null);
      if (error) throw error;
      const m = new Map<string, number>();
      (data ?? []).forEach((p) => m.set(p.frequencia_id, (m.get(p.frequencia_id) ?? 0) + 1));
      return m;
    },
  });
  // Quando não há folhas, a consulta de pendências fica corretamente desabilitada;
  // nesse caso não existe contagem pendente a aguardar.
  const pendenciasLookupState = resolveFrequencyLookupState(
    freqIds.length > 0 && pendenciasFetching,
    freqIds.length > 0 && pendenciasError,
  );

  const iniciarFn = useServerFn(iniciarFrequencia);

  const criarMutation = useMutation({
    mutationFn: async ({ cuId, tipo }: { cuId: string; tipo: TipoFreq }) => {
      return await iniciarFn({ data: { competencia_unidade_id: cuId, tipo } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["frequencias", competenciaId] });
      toast.success("Frequência criada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canCriar = has("frequencia.criar");

  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return unidadesNoEscopo
      .filter((u) => !unidadeId || unidadeId === ALL_UNITS || u.unidade_id === unidadeId)
      .filter((u) => {
        if (!q) return true;
        const nome = u.unidades?.nome?.toLowerCase() ?? "";
        const sigla = u.unidades?.sigla?.toLowerCase() ?? "";
        const cnes = u.unidades?.cnes?.toLowerCase() ?? "";
        return nome.includes(q) || sigla.includes(q) || cnes.includes(q);
      })
      .map((u) => {
        const tipos: TipoFreq[] = tipoFiltro === "todos" ? ["efetivos", "contratados"] : [tipoFiltro];
        return {
          cu: u,
          folhas: tipos.map((tipo) => ({
            tipo,
            freq: frequenciasNoEscopo.find((f) => f.competencia_unidade_id === u.id && f.tipo === tipo),
          })),
        };
      });
  }, [
    unidadesNoEscopo, frequenciasNoEscopo, unidadeId, busca, tipoFiltro,
  ]);

  // Candidatas do ciclo de retificação: todas as folhas do contexto atual.
  // A classificação posterior exige um evento de devolução real no histórico.
  const folhasRetificacaoCandidatas = useMemo(() => {
    const unidadesPorVinculo = new Map(unidadesNoEscopo.map((unidade) => [unidade.id, unidade] as const));
    const q = busca.trim().toLocaleLowerCase("pt-BR");
    const setoresDoContexto = search.unidadeId === unidadeId
      ? (search.setores ?? (search.setorId ? [search.setorId] : []))
      : [];

    return frequenciasNoEscopo
      .filter((freq) => {
        const status = String(freq.status ?? "").trim().toLowerCase();
        return ["devolvida", "com_pendencias", "enviada", "em_analise", "aprovada", "rejeitada", "parcialmente_enviada"].includes(status)
          && (tipoFiltro === "todos" || freq.tipo === tipoFiltro);
      })
      .flatMap((freq) => {
        const cu = unidadesPorVinculo.get(freq.competencia_unidade_id ?? "");
        if (!cu) return [];
        if (unidadeId && unidadeId !== ALL_UNITS && cu.unidade_id !== unidadeId) return [];
        if (q) {
          const nome = cu.unidades?.nome?.toLocaleLowerCase("pt-BR") ?? "";
          const sigla = cu.unidades?.sigla?.toLocaleLowerCase("pt-BR") ?? "";
          const cnes = cu.unidades?.cnes?.toLocaleLowerCase("pt-BR") ?? "";
          if (!nome.includes(q) && !sigla.includes(q) && !cnes.includes(q)) return [];
        }
        if (setoresDoContexto.length && (!freq.setor_id || !setoresDoContexto.includes(freq.setor_id))) return [];
        return [{ freq, cu }];
      });
  }, [
    unidadesNoEscopo, frequenciasNoEscopo,
    unidadeId, busca, tipoFiltro, search.unidadeId, search.setores, search.setorId,
  ]);

  const idsFolhasRetificacao = useMemo(
    () => folhasRetificacaoCandidatas.map(({ freq }) => freq.id),
    [folhasRetificacaoCandidatas],
  );
  // O cache acompanha também as transições de status, não apenas a lista de IDs.
  // Assim, as invalidações já existentes de ["frequencias"] renovam o histórico
  // quando a folha é reenviada, devolvida novamente ou aprovada.
  const assinaturaStatusCicloRetificacao = useMemo(
    () => folhasRetificacaoCandidatas
      .map(({ freq }) => freq.id + ":" + String(freq.status ?? ""))
      .sort()
      .join("|"),
    [folhasRetificacaoCandidatas],
  );
  const {
    data: eventosCicloRetificacao = [],
    isLoading: carregandoHistoricoRetificacao,
    isError: erroHistoricoRetificacao,
    refetch: refetchHistoricoRetificacao,
  } = useQuery({
    queryKey: ["frequencia-ciclo-retificacao", competenciaId, idsFolhasRetificacao, assinaturaStatusCicloRetificacao],
    enabled: idsFolhasRetificacao.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<EventoCicloRetificacao[]> => {
      const { data: historico, error: historicoError } = await supabase
        .from("frequencia_historico")
        .select("id, frequencia_id, acao, status_anterior, status_novo, justificativa, created_at, executado_nome, executado_perfil")
        .in("frequencia_id", idsFolhasRetificacao)
        .order("created_at", { ascending: false });

      const eventosNovos: EventoCicloRetificacao[] = (historico ?? []).map((item) => ({
        id: item.id,
        frequencia_id: item.frequencia_id,
        acao: item.acao,
        status_anterior: item.status_anterior,
        status_novo: item.status_novo,
        observacao: item.justificativa,
        created_at: item.created_at,
        autor: item.executado_nome || "Usuário HSM",
        perfil: item.executado_perfil,
      }));

      // Mantém a regra já utilizada no histórico: consulta legado apenas
      // para folhas sem qualquer evento na tabela nova (ou se ela falhar).
      const idsComHistoricoNovo = new Set((historico ?? []).map((item) => item.frequencia_id));
      const idsLegados = historicoError
        ? idsFolhasRetificacao
        : idsFolhasRetificacao.filter((id) => !idsComHistoricoNovo.has(id));
      let eventosLegados: EventoCicloRetificacao[] = [];

      if (idsLegados.length > 0) {
        const { data: legado, error: legadoError } = await supabase
          .from("frequencia_aprovacoes")
          .select("id, frequencia_id, acao, status_anterior, status_novo, observacoes, created_at, executado_por, usuarios:executado_por(nome_completo)")
          .in("frequencia_id", idsLegados)
          .order("created_at", { ascending: false });

        if (legadoError) throw legadoError;
        eventosLegados = (legado ?? []).map((item: any) => ({
          id: item.id,
          frequencia_id: item.frequencia_id,
          acao: item.acao,
          status_anterior: item.status_anterior,
          status_novo: item.status_novo,
          observacao: item.observacoes,
          created_at: item.created_at,
          autor: item.usuarios?.nome_completo || "Sistema",
          perfil: null,
        }));
      }

      return [...eventosNovos, ...eventosLegados].sort(
        (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      );
    },
  });

  const eventosPorFolha = useMemo(() => {
    const porFolha = new Map<string, EventoCicloRetificacao[]>();
    for (const evento of eventosCicloRetificacao) {
      const atuais = porFolha.get(evento.frequencia_id) ?? [];
      atuais.push(evento);
      porFolha.set(evento.frequencia_id, atuais);
    }
    return porFolha;
  }, [eventosCicloRetificacao]);

  const folhasRetificacaoBase = useMemo(() => {
    return folhasRetificacaoCandidatas.flatMap(({ freq, cu }) => {
      const eventos = eventosPorFolha.get(freq.id) ?? [];
      const etapa = classificarEtapaCicloRetificacao(freq.status, eventos);
      if (!etapa) return [];

      const eventosDevolucao = eventos.filter((evento) =>
        ["devolvida", "com_pendencias"].includes(String(evento.status_novo ?? "").trim().toLowerCase()),
      );
      const justificativaDevolucaoMaisRecente = eventosDevolucao[0]?.observacao?.trim() || null;

      let eventoDaEtapa: EventoCicloRetificacao | undefined;
      if (etapa === "aguardando_correcao" || etapa === "nova_devolucao") {
        eventoDaEtapa = eventosDevolucao[0];
      } else if (etapa === "reenviada_aguardando_rh") {
        eventoDaEtapa = eventos.find((evento) =>
          ["enviada", "em_analise"].includes(String(evento.status_novo ?? "").trim().toLowerCase()),
        );
      } else {
        eventoDaEtapa = eventos.find((evento) =>
          String(evento.status_novo ?? "").trim().toLowerCase() === "aprovada",
        );
      }

      const dataFallback = etapa === "reenviada_aguardando_rh"
        ? freq.data_envio
        : etapa === "retificacao_concluida"
          ? freq.data_aprovacao
          : null;
      const rotuloFallback = etapa === "reenviada_aguardando_rh"
        ? "Reenviada para análise do RH"
        : "Aprovada pelo RH após retificação";
      const ultimaMovimentacao = eventoDaEtapa
        ? {
            rotulo: rotuloEventoRetificacao(eventoDaEtapa.status_novo, eventoDaEtapa.status_anterior),
            data: eventoDaEtapa.created_at ?? null,
            autor: eventoDaEtapa.autor ?? null,
          }
        : dataFallback
          ? { rotulo: rotuloFallback, data: dataFallback, autor: null }
          : eventos[0]
            ? {
                rotulo: rotuloEventoRetificacao(eventos[0].status_novo, eventos[0].status_anterior),
                data: eventos[0].created_at ?? null,
                autor: eventos[0].autor ?? null,
              }
            : null;

      return [{
        freq,
        cu,
        etapa,
        justificativa: justificativaDevolucaoMaisRecente,
        ultimaMovimentacao,
      }];
    });
  }, [folhasRetificacaoCandidatas, eventosPorFolha]);

  const idsFolhasRetificacaoEfetivos = useMemo(
    () => folhasRetificacaoBase
      .filter(({ freq, etapa }) =>
        freq.tipo === "efetivos" && ["aguardando_correcao", "nova_devolucao"].includes(etapa),
      )
      .map(({ freq }) => freq.id),
    [folhasRetificacaoBase],
  );
  const unidadesRetificacaoContratados = useMemo(
    () => [...new Set(folhasRetificacaoBase
      .filter(({ freq, etapa }) =>
        freq.tipo === "contratados" && ["aguardando_correcao", "nova_devolucao"].includes(etapa),
      )
      .map(({ cu }) => cu.unidade_id))],
    [folhasRetificacaoBase],
  );

  const {
    data: linhasRetificacaoEfetivos = [],
    isLoading: carregandoLinhasEfetivos,
    isError: erroLinhasEfetivos,
  } = useQuery({
    queryKey: ["linhas-retificacao-efetivos", competenciaId, idsFolhasRetificacaoEfetivos],
    enabled: idsFolhasRetificacaoEfetivos.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_profissional")
        .select("frequencia_id, status_linha, observacao_analise, profissionais!inner(setor_id)")
        .in("frequencia_id", idsFolhasRetificacaoEfetivos)
        .is("deleted_at", null)
        .or("status_linha.eq.rejeitada,observacao_analise.not.is.null")
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const {
    data: linhasRetificacaoContratados = [],
    isLoading: carregandoLinhasContratados,
    isError: erroLinhasContratados,
  } = useQuery({
    queryKey: ["linhas-retificacao-contratados", competenciaId, unidadesRetificacaoContratados],
    enabled: !!competenciaId && unidadesRetificacaoContratados.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencias_contratados")
        .select("unidade_id, status, justificativa_devolucao, profissionais!inner(setor_id)")
        .eq("competencia_id", competenciaId)
        .in("unidade_id", unidadesRetificacaoContratados)
        .is("deleted_at", null)
        .or("status.in.(rejeitada,devolvida,com_pendencias),justificativa_devolucao.not.is.null")
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const idsSetoresRetificacao = useMemo(
    () => [...new Set([
      ...folhasRetificacaoCandidatas.map(({ freq }) => freq.setor_id),
      ...folhasComparacao.map((folha) => folha.setorId),
    ].filter((id): id is string => Boolean(id)))],
    [folhasRetificacaoCandidatas, folhasComparacao],
  );
  const { data: setoresRetificacao = [] } = useQuery({
    queryKey: ["setores-retificacao-overview", idsSetoresRetificacao],
    enabled: idsSetoresRetificacao.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("setores")
        .select("id, nome")
        .in("id", idsSetoresRetificacao)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const folhasEnviadasIndicadores: FolhaEnviadaProporcaoRetificacao[] = useMemo(() => {
    const setoresPorId = new Map(setoresRetificacao.map((setor) => [setor.id, setor.nome]));
    return folhasRetificacaoCandidatas.map(({ freq, cu }) => ({
      id: freq.id,
      unidadeId: cu.unidade_id,
      unidadeNome: cu.unidades?.nome ?? "Unidade",
      tipo: freq.tipo as "efetivos" | "contratados",
      setorId: freq.setor_id,
      setorNome: freq.setor_id ? setoresPorId.get(freq.setor_id) ?? "Setor" : undefined,
    }));
  }, [folhasRetificacaoCandidatas, setoresRetificacao]);

  const folhasComparacaoComSetor = useMemo(() => {
    const setoresPorId = new Map(setoresRetificacao.map((setor) => [setor.id, setor.nome]));
    return folhasComparacaoComEtapa.map((folha) => ({
      ...folha,
      setorNome: folha.setorId
        ? setoresPorId.get(folha.setorId) ?? "Setor sem nome"
        : "Sem setor",
    }));
  }, [folhasComparacaoComEtapa, setoresRetificacao]);

  const analiseTendenciasRetificacao = useMemo(
    () => calcularAnaliseTendenciasRetificacao(
      evolucaoRetificacao,
      folhasComparacaoComSetor,
      eventosComparacao,
    ),
    [evolucaoRetificacao, folhasComparacaoComSetor, eventosComparacao],
  );

  const itensRetificacao: RetificacaoOverviewItem[] = useMemo(() => {
    const setoresPorId = new Map(setoresRetificacao.map((setor) => [setor.id, setor.nome]));
    return folhasRetificacaoBase.map(({ freq, cu, etapa, justificativa, ultimaMovimentacao }) => {
      const podeContarApontamentos =
        etapa === "aguardando_correcao" || etapa === "nova_devolucao";
      const linhas = !podeContarApontamentos
        ? null
        : freq.tipo === "efetivos"
          ? linhasRetificacaoEfetivos.filter((linha: any) => {
              if (linha.frequencia_id !== freq.id || !linhaTemApontamento(linha)) return false;
              const profissional = Array.isArray(linha.profissionais) ? linha.profissionais[0] : linha.profissionais;
              return !freq.setor_id || profissional?.setor_id === freq.setor_id;
            }).length
          : linhasRetificacaoContratados.filter((linha: any) => {
              if (linha.unidade_id !== cu.unidade_id || !linhaTemApontamento(linha)) return false;
              const profissional = Array.isArray(linha.profissionais) ? linha.profissionais[0] : linha.profissionais;
              return !freq.setor_id || profissional?.setor_id === freq.setor_id;
            }).length;

      return {
        id: freq.id,
        competenciaId,
        unidadeId: cu.unidade_id,
        unidadeNome: cu.unidades?.nome ?? "Unidade",
        tipo: freq.tipo as "efetivos" | "contratados",
        status: String(freq.status ?? ""),
        etapa,
        profissionais: freq.total_profissionais,
        linhasApontadas: podeContarApontamentos && (erroLinhasEfetivos || erroLinhasContratados) ? null : linhas,
        setorNome: freq.setor_id ? setoresPorId.get(freq.setor_id) ?? "Setor" : undefined,
        setores: freq.setor_id ? [freq.setor_id] : undefined,
        justificativa,
        ultimaMovimentacao,
      };
    });
  }, [
    folhasRetificacaoBase, competenciaId, linhasRetificacaoEfetivos, linhasRetificacaoContratados,
    setoresRetificacao, erroLinhasEfetivos, erroLinhasContratados,
  ]);

  const carregandoResumoRetificacao =
    unidadesLoading || frequenciasFetching || unitScope.isLoading ||
    carregandoHistoricoRetificacao || carregandoLinhasEfetivos || carregandoLinhasContratados;
  const erroListaRetificacao = unidadesError || frequenciasError;
  const erroResumoRetificacao = erroLinhasEfetivos || erroLinhasContratados;

  const temUnidadesNoEscopo = unidadesNoEscopo.length > 0;
  const unidadesComFolhas = grupos.filter(({ folhas }) =>
    matchesFrequencyQuickView(folhas, "com_folhas"),
  ).length;
  const unidadesSemFolhas = grupos.filter(({ folhas }) =>
    matchesFrequencyQuickView(folhas, "sem_folhas"),
  ).length;
  const unidadesComPendencias = grupos.filter(({ folhas }) =>
    matchesFrequencyQuickView(folhas, "com_pendencias", pendCountByFreq),
  ).length;
  const gruposVisiveis = useMemo(() => {
    // Em erro da consulta de folhas, não aplicar filtros que dependem da existência
    // confirmada dos registros. Em "Com pendências", aguardar a leitura real do mapa.
    if (frequenciasError) return grupos;
    if (visaoRapida === "com_pendencias" && pendenciasLookupState !== "ready") return [];
    return grupos.filter(({ folhas }) => matchesFrequencyQuickView(folhas, visaoRapida, pendCountByFreq));
  }, [grupos, visaoRapida, pendCountByFreq, frequenciasError, pendenciasLookupState]);
  // Conta as linhas de folha realmente apresentadas nos cartões, respeitando
  // busca, situação rápida e o filtro de tipo (Efetivos/Contratados).
  const totalFolhasVisiveis = countVisibleFrequencySheets(gruposVisiveis);
  const filtrosAtivos =
    Number(busca.trim().length > 0) +
    Number(tipoFiltro !== "todos") +
    Number(visaoRapida !== "todas");
  const limparFiltros = () => {
    setBusca("");
    setTipoFiltro("todos");
    setVisaoRapida("todas");
  };

  return (
    <div className="space-y-4">
      <FilterBar
        className="mb-0 rounded-2xl border-border/70 bg-card p-4 shadow-sm sm:p-5"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-9 items-center rounded-xl border border-border/70 bg-muted/40 px-3 text-xs font-semibold tabular-nums text-foreground">
              {gruposVisiveis.length} unidade(s) · {frequenciasFetching ? "folhas em consulta" : frequenciasError ? "folhas indisponíveis" : `${totalFolhasVisiveis} folha(s)`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={limparFiltros}
              disabled={filtrosAtivos === 0}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Limpar filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}
            </Button>
          </div>
        }
      >
        <FilterBar.Field label="Tipo">
          <Select value={tipoFiltro} onValueChange={(v) => setTipoFiltro(v as TipoFreq | "todos")}>
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="contratados">Contratados</SelectItem>
              <SelectItem value="efetivos">Efetivos</SelectItem>
            </SelectContent>
          </Select>
        </FilterBar.Field>
        <FilterBar.Field label="Buscar unidade">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Nome, sigla ou CNES..."
              className="h-11 rounded-xl bg-background pl-9"
            />
          </div>
        </FilterBar.Field>
        {competenciaId && !unidadesLoading && !unitScope.isLoading && !frequenciasFetching && !frequenciasError && temUnidadesNoEscopo && (
          <FilterBar.Field label="Situação das folhas">
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap" role="group" aria-label="Filtrar unidades pela situação das folhas">
              <Button type="button" size="sm" className="min-h-11 min-w-0 justify-center rounded-lg px-2 text-[13px] md:h-9 md:min-h-0 md:text-xs"
                variant={visaoRapida === "todas" ? "default" : "outline"} aria-pressed={visaoRapida === "todas"}
                onClick={() => setVisaoRapida("todas")}>
                Todas ({grupos.length})
              </Button>
              <Button type="button" size="sm" className="min-h-11 min-w-0 justify-center rounded-lg px-2 text-[13px] md:h-9 md:min-h-0 md:text-xs"
                variant={visaoRapida === "com_folhas" ? "default" : "outline"} aria-pressed={visaoRapida === "com_folhas"}
                onClick={() => setVisaoRapida("com_folhas")}>
                Com folhas ({unidadesComFolhas})
              </Button>
              <Button type="button" size="sm" className="min-h-11 min-w-0 justify-center rounded-lg px-2 text-[13px] md:h-9 md:min-h-0 md:text-xs"
                variant={visaoRapida === "sem_folhas" ? "default" : "outline"} aria-pressed={visaoRapida === "sem_folhas"}
                onClick={() => setVisaoRapida("sem_folhas")}>
                Sem folhas ({unidadesSemFolhas})
              </Button>
              <Button type="button" size="sm" className="min-h-11 min-w-0 justify-center rounded-lg px-2 text-[13px] md:h-9 md:min-h-0 md:text-xs"
                variant={visaoRapida === "com_pendencias" ? "default" : "outline"} aria-pressed={visaoRapida === "com_pendencias"}
                disabled={pendenciasLookupState === "loading"}
                onClick={() => setVisaoRapida("com_pendencias")}>
                {pendenciasLookupState === "loading"
                  ? "Com pendências (consultando...)"
                  : pendenciasLookupState === "error"
                    ? "Com pendências (indisponível)"
                    : `Com pendências (${unidadesComPendencias})`}
              </Button>
            </div>
          </FilterBar.Field>
        )}
      </FilterBar>

      {pendenciasLookupState === "error" && !frequenciasError && visaoRapida !== "com_pendencias" && (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-card px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between" role="alert">
          <p className="text-destructive">Não foi possível consultar as pendências. Os totais e o filtro de pendências estão temporariamente indisponíveis.</p>
          <Button size="sm" variant="outline" className="min-h-11 shrink-0 rounded-lg md:h-9 md:min-h-0" onClick={() => void refetchPendencias()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {competenciaId && (
        <RetificacoesOverview
          items={itensRetificacao}
          loading={carregandoResumoRetificacao}
          error={erroResumoRetificacao}
          listError={erroListaRetificacao}
          prazoEnvio={prazoEnvioCompetencia}
          competenciaId={competenciaId}
          classificacao={classificacaoFase37}
          classificacaoCarregando={classificacaoFase37Carregando}
          classificacaoErro={!!classificacaoFase37Erro}
          podeAbrirCadastro={has("profissional.visualizar")}
          cycleError={erroHistoricoRetificacao}
          onRetryCycle={() => void refetchHistoricoRetificacao()}
          eventos={eventosCicloRetificacao}
          folhasEnviadasIndicadores={folhasEnviadasIndicadores}
          evolucaoCompetencias={evolucaoRetificacao}
          evolucaoLoading={evolucaoRetificacaoCarregando}
          evolucaoError={evolucaoRetificacaoErro}
          onRetryEvolucao={tentarNovamenteEvolucao}
          tendenciasRetificacao={analiseTendenciasRetificacao}
        />
      )}

      {!competenciaId ? (
        <EmptyState
          icon={<CalendarDays />}
          title="Selecione uma competência"
          description="Escolha a competência no contexto acima para visualizar as unidades e suas folhas."
        />
      ) : unidadesLoading || unitScope.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Carregando unidades da competência">
          {[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-xl border bg-muted/40" />)}
        </div>
      ) : unidadesError ? (
        <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center text-sm text-destructive" role="alert">
          <p>Não foi possível carregar as unidades desta competência.</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void refetchUnidades()}>
            Tentar novamente
          </Button>
        </div>
      ) : !temUnidadesNoEscopo ? (
        <EmptyState
          icon={<Building2 />}
          title="Nenhuma unidade vinculada nesta competência"
          description="Acesse a competência e vincule as unidades que participarão do período."
        />
      ) : frequenciasFetching ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Consultando folhas da competência">
          <div className="col-span-full rounded-xl border border-border/60 bg-muted/30 px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
            Consultando folhas...
          </div>
          {[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-xl border bg-muted/40" />)}
        </div>
      ) : visaoRapida === "com_pendencias" && pendenciasLookupState === "loading" ? (
        <div className="rounded-xl border border-border/60 bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground" role="status">
          Consultando pendências para filtrar as unidades...
        </div>
      ) : visaoRapida === "com_pendencias" && pendenciasLookupState === "error" ? (
        <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center text-sm" role="alert">
          <p className="text-destructive">Não foi possível determinar quais unidades possuem pendências.</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void refetchPendencias()}>
            Tentar novamente
          </Button>
        </div>
      ) : !gruposVisiveis.length ? (
        <EmptyState
          icon={<Building2 />}
          title="Nenhuma unidade encontrada"
          description="Nenhuma unidade corresponde aos filtros atuais. Ajuste a busca ou limpe os filtros."
          action={<Button size="sm" variant="outline" onClick={limparFiltros}>Limpar filtros</Button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
          {gruposVisiveis.map(({ cu, folhas }) => {
            const frequenciasDaUnidade = frequenciasNoEscopo.filter((folha) => folha.competencia_unidade_id === cu.id);
            const equipe = equipePorUnidade.get(cu.unidade_id) ?? { efetivos: 0, contratados: 0 };
            const status360 = resumirStatusCompetenciaUnidadeFase37({
              folhas: frequenciasDaUnidade.map((folha) => ({
                tipo: folha.tipo as "efetivos" | "contratados",
                status: String(folha.status ?? ""),
                setor_id: folha.setor_id,
                pendencias: pendCountByFreq?.get(folha.id) ?? 0,
              })),
              efetivosAtivos: equipe.efetivos,
              contratadosAtivos: equipe.contratados,
            });
            const status360Label = {
              SEM_PROFISSIONAIS: "Sem profissionais ativos",
              NAO_INICIADA: "Não iniciada",
              EM_ANDAMENTO: "Em andamento",
              ENVIADA: "Enviada",
              APROVADA: "Aprovada",
              COM_PENDENCIAS: "Com pendências",
            }[status360.status];
            const status360Variant = status360.status === "COM_PENDENCIAS"
              ? "destructive"
              : status360.status === "APROVADA"
                ? "default"
                : status360.status === "ENVIADA"
                  ? "secondary"
                  : "outline";
            const totalPendencias = folhas.reduce(
              (total, { freq }) => total + (freq ? (pendCountByFreq?.get(freq.id) ?? 0) : 0),
              0,
            );
            const folhasIniciadas = folhas.filter(({ freq }) => !!freq).length;
            return (
              <article
                key={cu.id}
                aria-label={`Resumo da unidade ${cu.unidades?.nome ?? "Unidade"}`}
                className="group flex min-w-0 flex-col rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-primary/30 hover:shadow-md sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold leading-snug text-foreground" title={cu.unidades?.nome ?? ""}>
                        {cu.unidades?.nome ?? "Unidade"}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {cu.unidades?.sigla ?? "Sem sigla"} · CNES {cu.unidades?.cnes ?? "—"}
                        {cu.unidades?.responsavel_nome ? ` · Resp.: ${cu.unidades.responsavel_nome}` : " · Resp.: não informado"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                    {frequenciasError ? (
                      <Badge variant="outline" className="rounded-lg">Indisponível</Badge>
                    ) : profissionaisEquipeLoading || profissionaisEquipeError ? (
                      <Badge variant="outline" className="rounded-lg">
                        {profissionaisEquipeLoading ? "Carregando" : "Indisponível"}
                      </Badge>
                    ) : pendenciasLookupState === "loading" ? (
                      <Badge variant="outline" className="rounded-lg">Consultando pendências...</Badge>
                    ) : pendenciasLookupState === "error" ? (
                      <Badge variant="outline" className="rounded-lg">Pendências indisponíveis</Badge>
                    ) : (
                      <Badge variant={status360Variant} className="rounded-lg whitespace-nowrap">
                        {status360Label}
                      </Badge>
                    )}
                    {!frequenciasError && pendenciasLookupState === "ready" && totalPendencias > 0 && (
                      <Badge variant="destructive" className="rounded-lg tabular-nums" title="Pendências em aberto/respondidas">
                        {totalPendencias} pend.
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2" aria-label="Equipe ativa da unidade">
                  <div className="min-w-0 rounded-xl border border-border/50 bg-muted/30 px-3 py-3">
                    <span className="block text-[11px] font-medium text-muted-foreground">Efetivos ativos</span>
                    <span className="mt-1 block text-lg font-semibold tabular-nums leading-none text-foreground">
                      {profissionaisEquipeLoading || profissionaisEquipeError ? "—" : equipe.efetivos.toLocaleString("pt-BR")}
                    </span>
                  </div>
                  <div className="min-w-0 rounded-xl border border-border/50 bg-muted/30 px-3 py-3">
                    <span className="block text-[11px] font-medium text-muted-foreground">Contratados ativos</span>
                    <span className="mt-1 block text-lg font-semibold tabular-nums leading-none text-foreground">
                      {profissionaisEquipeLoading || profissionaisEquipeError ? "—" : equipe.contratados.toLocaleString("pt-BR")}
                    </span>
                  </div>
                </div>

                {frequenciasError ? (
                  <div className="mt-3 flex flex-col gap-2 rounded-xl border border-destructive/30 bg-muted/20 px-3 py-3 sm:flex-row sm:items-center sm:justify-between" role="alert">
                    <p className="text-xs text-destructive">Não foi possível confirmar as folhas desta unidade. A criação permanece bloqueada até a consulta ser recuperada.</p>
                    <Button size="sm" variant="outline" className="min-h-11 shrink-0 rounded-lg md:h-9 md:min-h-0" onClick={() => void refetchFrequencias()}>
                      Tentar novamente
                    </Button>
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-border/60 bg-background px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-foreground">Progresso das folhas</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {status360.folhasIniciadas} de {status360.folhasEsperadas} tipos com folha na competência
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                        {folhasIniciadas} de {folhas.length}
                      </span>
                    </div>
                    <div
                      className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label={`Folhas iniciadas em ${cu.unidades?.nome ?? "unidade"} no filtro atual`}
                      aria-valuemin={0}
                      aria-valuemax={folhas.length}
                      aria-valuenow={folhasIniciadas}
                      aria-valuetext={`${folhasIniciadas} de ${folhas.length} folhas iniciadas`}
                    >
                      <span
                        className="block h-full rounded-full bg-primary transition-[width] duration-200"
                        style={{ width: `${folhas.length ? (folhasIniciadas / folhas.length) * 100 : 0}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[10px] text-muted-foreground">Contagem conforme o tipo de folha selecionado nos filtros.</p>
                  </div>
                )}

                <div className="mt-3 space-y-2" aria-label="Folhas da unidade">
                  {folhas.map(({ tipo, freq }) => {
                    const estadoConsultaFolha = resolveFrequencySheetLookupState({
                      isLoading: frequenciasFetching,
                      isError: frequenciasError,
                      hasFrequency: !!freq,
                    });
                    return (
                      <div
                        key={tipo}
                        className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-background px-3 py-3 transition-colors hover:border-primary/25 hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold capitalize text-foreground">{tipo}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {estadoConsultaFolha === "error"
                              ? "Não foi possível confirmar a existência da folha"
                              : estadoConsultaFolha === "loading"
                                ? "Consultando folhas..."
                                : estadoConsultaFolha === "started" && freq
                                  ? `${freq.total_profissionais ?? "—"} profissionais vinculados`
                                  : "Aguardando início da folha"}
                          </p>
                          {estadoConsultaFolha === "started" && freq && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {freq.data_envio ? `Enviada em ${new Date(freq.data_envio).toLocaleDateString("pt-BR")}` : "Ainda não enviada"}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-start gap-2 sm:justify-end">
                          {estadoConsultaFolha === "loading" ? (
                            <Badge variant="outline">Consultando...</Badge>
                          ) : estadoConsultaFolha === "error" ? (
                            <Badge variant="outline">Indisponível</Badge>
                          ) : estadoConsultaFolha === "started" && freq ? (
                            <StatusBadge domain="frequencia" value={freq.status} />
                          ) : (
                            <Badge variant="outline">Não iniciada</Badge>
                          )}
                          {estadoConsultaFolha === "started" && freq ? (
                            <Button asChild size="sm" variant="outline" className="h-9 rounded-lg whitespace-nowrap">
                              <Link
                                {...frequencySheetTarget(tipo, {
                                  competenciaId,
                                  // A unidade do cartão é a unidade efetivamente clicada,
                                  // inclusive quando a Visão geral está em "Todas as Unidades".
                                  unidadeId: cu.unidade_id,
                                  setores: search.unidadeId === cu.unidade_id
                                    ? search.setores ?? (search.setorId ? [search.setorId] : undefined)
                                    : undefined,
                                })}
                                aria-label={`Abrir folha de ${tipo} da unidade ${cu.unidades?.nome ?? ""}`}
                              >
                                <FileText className="mr-1 h-4 w-4" aria-hidden="true" />
                                Abrir folha
                              </Link>
                            </Button>
                          ) : estadoConsultaFolha === "not_started" && canCriar ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-9 rounded-lg whitespace-nowrap"
                              onClick={() => criarMutation.mutate({ cuId: cu.id, tipo })}
                              disabled={criarMutation.isPending || frequenciasFetching || frequenciasError}
                              aria-label={`Iniciar folha de ${tipo} da unidade ${cu.unidades?.nome ?? ""}`}
                            >
                              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
                              Iniciar folha
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
