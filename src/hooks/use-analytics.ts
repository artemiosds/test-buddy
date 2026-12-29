import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { aplicarEscopoUnidades, intersectarUnidadeSolicitada, unidadeDentroDoEscopo } from "@/lib/escopo-unidades";
import {
  STATUS_APROVADAS,
  STATUS_PENDENTES,
  getAggregatedFrequencies,
  buildRanking,
  buildRankingOficial,
  type FrequenciaRow,
} from "@/lib/analytics-aggregations";
import { ATIVOS_STATUS, DISPONIVEL_STATUS, expressaoFiltroSituacao } from "@/lib/situacao-funcional";
import {
  FERIAS_LP_STATUS,
  LICENCAS_STATUS,
  AFASTADOS_STATUS,
  DESLIGADOS_STATUS,
  kpisDoBreakdown,
  type KpisForcaTrabalho,
  type KpisSituacaoRpc,
} from "@/lib/kpis-forca-trabalho";

export type AnalyticsFilters = {
  competenciaId?: string | null;
  secretariaId?: string | null;
  unidadeId?: string | null;
  setorId?: string | null;
  cargoId?: string | null;
  funcaoId?: string | null;
  vinculoId?: string | null;
  status?: string | null;
  tipo?: "contratados" | "efetivos" | "all";
};

type IntegridadeRow = {
  unidade_id: string | null;
  sem_email: number | null;
  sem_telefone: number | null;
  sem_dados_bancarios: number | null;
  sem_matricula: number | null;
  sem_setor: number | null;
  sem_funcao: number | null;
  sem_cargo: number | null;
  total_profissionais: number | null;
  cadastros_incompletos: number | null;
};

export type RankingRow = {
  unidade_id: string;
  unidade_nome: string;
  unidade_sigla: string | null;
  total_profissionais: number;
  total_faltas: number;
  total_horas_extras: number;
  aprovadas: number;
  total_folhas: number;
};

export function useAnalytics(filters: AnalyticsFilters, options?: { staleTime?: number; skipEquipeProfissionais?: boolean }) {
  const { data: competenciaAtiva } = useCompetenciaAtiva();
  const { has: canSee, isLoading: isPermissionsLoading } = usePermissions();
  const { data: userCtx } = useCurrentUser();
  const { unidadePadraoId, isLoading: isScopeLoading, escopo } = useUnitScope();
  
  // Escopo tipado único: GLOBAL (MASTER/GESTOR amplo) | UNIDADES (vínculo
  // restringe, inclusive GESTOR) | NENHUMA (sem vínculo: zero, nunca todas).
  const isGlobal = escopo.tipo === "GLOBAL";
  const staleTime = options?.staleTime ?? 300_000;
  const gcTime = 1_800_000;
  const competenciaId = (filters.competenciaId ?? competenciaAtiva?.id ?? null) as string | null;
  // Habilitado apenas quando o escopo for resolvido e houver unidade selecionada ou for Master
  const enabled = !isPermissionsLoading && !isScopeLoading && (isGlobal || !!filters.unidadeId || !!unidadePadraoId);

  const totalProfessionals = useQuery({
    queryKey: ["analytics", "totalProfessionals", filters],
    staleTime,
    gcTime,
    queryFn: async () => {
      const q = supabase
        .from("profissionais")
        .select("id", { head: true, count: "exact" })
        .is("deleted_at", null);
      // MASTER/Global vê global (sem filtro) a menos que selecione uma unidade específica.
      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);
      if (filters.setorId) q.eq("setor_id", filters.setorId);
      if (filters.cargoId) q.eq("cargo_id", filters.cargoId);
      if (filters.funcaoId) q.eq("funcao_id", filters.funcaoId);
      if (filters.vinculoId) q.eq("vinculo_id", filters.vinculoId);
      if (filters.status) {
        const expressao = expressaoFiltroSituacao([filters.status]);
        if (expressao) q.or(expressao);
      }
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
    enabled: enabled,
  });

  const totalUnidades = useQuery({
    queryKey: ["analytics", "totalUnidades", filters.secretariaId],
    staleTime,
    gcTime,
    queryFn: async () => {
      let q = supabase
        .from("unidades")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("status", "ativa");
      
      aplicarEscopoUnidades(q, "id", escopo, filters.unidadeId);
      
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
    enabled: enabled,
  });

  const totalSetores = useQuery({
    queryKey: ["analytics", "totalSetores"],
    staleTime,
    gcTime,
    queryFn: async () => {
      let q = supabase
        .from("setores")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null);
      
      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);
      
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
    enabled: enabled,
  });

  const totalCargos = useQuery({
    queryKey: ["analytics", "totalCargos"],
    staleTime,
    gcTime,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("cargos")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !isPermissionsLoading,
  });

  const totalFuncoes = useQuery({
    queryKey: ["analytics", "totalFuncoes"],
    staleTime,
    gcTime,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("funcoes")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !isPermissionsLoading,
  });

  const pendencias = useQuery({
    queryKey: ["analytics", "pendencias", filters],
    staleTime,
    gcTime,
    queryFn: async () => {
      // Fonte única: pendências institucionais em aberto (tabela `pendencias`).
      const q = supabase
        .from("pendencias")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .in("status", ["aberta", "em_analise", "aguardando_resposta", "respondida", "reaberta"]);

      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);

      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !isPermissionsLoading && !!userCtx,
  });

  const summaryQuery = useQuery({
    queryKey: ["analytics", "summary", competenciaId, filters.unidadeId, unidadePadraoId, isGlobal],
    staleTime,
    gcTime,
    queryFn: async () => {
      if (!competenciaId) return null;
      
      // Unidade pedida fora do escopo (ou NENHUMA): não chama a RPC.
      if (escopo.tipo === "NENHUMA") return null;
      if (filters.unidadeId && !unidadeDentroDoEscopo(escopo, filters.unidadeId)) return null;
      const solicitada = intersectarUnidadeSolicitada(escopo, filters.unidadeId);
      const effectiveUnitId = solicitada || (!isGlobal ? unidadePadraoId : undefined);
      
      const { data, error } = await supabase.rpc("get_dashboard_summary", {
        p_competencia_id: competenciaId,
        p_unidade_id: effectiveUnitId || undefined,
      });
      if (error) throw error;
      return data as {
        status_breakdown: Record<string, number>;
        kpis_situacao: KpisSituacaoRpc;
        top_unidades: Array<{ id: string; nome: string; sigla: string | null; total: number }>;
        top_cargos: Array<{ id: string; nome: string; total: number }>;
        vinculo_breakdown: Record<string, number>;
        rh_kpis: {
          enviadas: number;
          pendentes: number;
          aprovadas: number;
          total_horas_extras: number;
          total_faltas: number;
        };
      };
    },
    enabled: !!competenciaId && !isPermissionsLoading && !!userCtx,
  });

  // A RPC de resumo depende de uma competência. Quando há filtro cadastral
  // detalhado ou não existe competência ativa, usamos as contagens exatas
  // abaixo, mantendo o predicado institucional e o escopo de unidade.
  const usaFiltroDetalhado = !!(filters.setorId || filters.cargoId || filters.funcaoId || filters.vinculoId);
  const kpisPorFiltroDetalhado = useQuery({
    queryKey: ["analytics", "kpis-situacao-filtrados", filters, isGlobal],
    staleTime,
    gcTime,
    enabled: enabled && (usaFiltroDetalhado || !competenciaId),
    queryFn: async (): Promise<KpisForcaTrabalho> => {
      const contar = async (situacoes?: readonly string[], expandirGrupos = true) => {
        let q = supabase
          .from("profissionais")
          .select("id", { head: true, count: "exact" })
          .is("deleted_at", null);
        if (filters.secretariaId) q = q.eq("secretaria_id", filters.secretariaId);
        aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);
        if (filters.setorId) q = q.eq("setor_id", filters.setorId);
        if (filters.cargoId) q = q.eq("cargo_id", filters.cargoId);
        if (filters.funcaoId) q = q.eq("funcao_id", filters.funcaoId);
        if (filters.vinculoId) q = q.eq("vinculo_id", filters.vinculoId);
        if (situacoes?.length) {
          const expressao = expressaoFiltroSituacao(situacoes, expandirGrupos);
          if (expressao) q = q.or(expressao);
        }
        const { count, error } = await q;
        if (error) throw error;
        return count ?? 0;
      };

      const [total, ativos, disponiveis, feriasLicencaPremio, licencas, afastados, desligados] =
        await Promise.all([
          contar(),
          contar(ATIVOS_STATUS, true),
          contar(DISPONIVEL_STATUS, false),
          contar(FERIAS_LP_STATUS, true),
          contar(LICENCAS_STATUS, true),
          contar(AFASTADOS_STATUS, true),
          contar(DESLIGADOS_STATUS, true),
        ]);

      return { total, ativos, disponiveis, feriasLicencaPremio, licencas, afastados, desligados };
    },
  });

  const frequenciasAggregated = useQuery({
    queryKey: ["analytics", "frequencias-aggregated", competenciaId, filters.unidadeId, filters.tipo],
    staleTime,
    gcTime,
    enabled: !!competenciaId && !isPermissionsLoading && !!userCtx,
    queryFn: () => getAggregatedFrequencies({
      competenciaId,
      unidadeId: filters.unidadeId || undefined,
      tipo: filters.tipo ?? "all"
    }),
  });

  const frequencias = frequenciasAggregated.data?.linhas ?? [];

  const totals = {
    profissionais: frequenciasAggregated.data?.totalProfissionais ?? 0,
    faltas: frequenciasAggregated.data?.totalFaltas ?? 0,
    horasExtras: frequenciasAggregated.data?.totalHorasExtras ?? 0,
    folhasAprovadas: frequenciasAggregated.data?.totalAprovadas ?? 0,
    folhasPendentes: frequenciasAggregated.data?.totalPendentes ?? 0,
    folhasRascunho: frequenciasAggregated.data?.totalRascunho ?? 0,
    diasTrabalhados: frequenciasAggregated.data?.totalDiasTrabalhados ?? 0,
    totalFolhas: frequenciasAggregated.data?.totalFolhas ?? 0,
  };

  const oficial = frequenciasAggregated.data?.oficial;
  const ranking = oficial ? buildRankingOficial(oficial) : buildRanking(frequencias);

  const integridade = useQuery({
    queryKey: ["analytics", "integridade", filters.unidadeId],
    staleTime,
    gcTime,
    enabled: !isPermissionsLoading && !!userCtx,
    queryFn: async () => {
      let q = supabase
        .from("v_integridade_profissionais")
        .select("*");
      
      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);

      const { data, error } = await q;
      if (error) throw error;

      const rows = (data || []) as IntegridadeRow[];
      const totals = rows.reduce((acc, curr) => ({
        total: acc.total + (curr.total_profissionais || 0),
        cadastrosIncompletos: acc.cadastrosIncompletos + (curr.cadastros_incompletos || 0),
        faltas: {
          cargo: acc.faltas.cargo + (curr.sem_cargo || 0),
          funcao: acc.faltas.funcao + (curr.sem_funcao || 0),
          setor: acc.faltas.setor + (curr.sem_setor || 0),
          unidade: acc.faltas.unidade + (curr.unidade_id ? 0 : (curr.total_profissionais || 0)),
          vinculo: acc.faltas.vinculo + 0,
          matricula: acc.faltas.matricula + (curr.sem_matricula || 0),
          telefone: acc.faltas.telefone + (curr.sem_telefone || 0),
          email: acc.faltas.email + (curr.sem_email || 0),
          banco: acc.faltas.banco + (curr.sem_dados_bancarios || 0),
        }
      }), { 
        total: 0, 
        cadastrosIncompletos: 0, 
        faltas: { cargo: 0, funcao: 0, setor: 0, unidade: 0, vinculo: 0, matricula: 0, telefone: 0, email: 0, banco: 0 } 
      });

      return totals;
    },
  });

  const alertas = useQuery({
    queryKey: ["analytics", "alertas", filters.unidadeId],
    staleTime,
    gcTime,
    queryFn: async () => {
      let q = supabase
        .from("v_integridade_profissionais")
        .select("*");
      
      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);

      const { data, error } = await q.limit(1000);
      if (error) throw error;
      
      const rows = (data || []) as IntegridadeRow[];

      const totals = rows.reduce((acc, curr) => ({
        semUnidade: acc.semUnidade + (curr.unidade_id ? 0 : (curr.total_profissionais || 0)),
        semSetor: acc.semSetor + (curr.sem_setor || 0),
        semCargo: acc.semCargo + (curr.sem_cargo || 0),
        semFuncao: acc.semFuncao + (curr.sem_funcao || 0),
      }), { semUnidade: 0, semSetor: 0, semCargo: 0, semFuncao: 0 });

      let qUnidades = supabase
        .from("unidades")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .is("responsavel_nome", null);
      
      let qSetores = supabase
        .from("setores")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .is("gestor_id", null)
        .is("responsavel_nome", null);

      aplicarEscopoUnidades(qUnidades, "id", escopo, filters.unidadeId);
      aplicarEscopoUnidades(qSetores, "unidade_id", escopo, filters.unidadeId);

      const [unidadesSemGestorRes, setoresSemRespRes] = await Promise.all([
        qUnidades,
        qSetores,
      ]);

      return {
        ...totals,
        unidadesSemGestor: unidadesSemGestorRes.count ?? 0,
        setoresSemResponsavel: setoresSemRespRes.count ?? 0,
        setoresVazios: 0,
      };
    },
    enabled: !isPermissionsLoading && !!userCtx,
  });

  const rhKpis = summaryQuery.data?.rh_kpis || {
    enviadas: 0,
    pendentes: 0,
    aprovadas: 0,
    total_horas_extras: 0,
    total_faltas: 0,
  };

  const statusBreakdown = {
    data: summaryQuery.data?.status_breakdown ?? {
      afastado: 0,
      ativo: 0,
      desligado: 0,
      ferias: 0,
      licenca: 0,
    },
    isLoading: summaryQuery.isLoading,
    isSuccess: summaryQuery.isSuccess,
    isError: summaryQuery.isError,
  };

  /**
   * Indicadores institucionais de força de trabalho (regra única de
   * `src/lib/kpis-forca-trabalho.ts`). A RPC já devolve calculado; quando a
   * competência ainda não resolveu, derivamos do breakdown.
   */
  const kpisSituacao: { data: KpisForcaTrabalho; isLoading: boolean } = {
    // Painéis de cargo/função/setor/vínculo usam contagens exatas do filtro.
    // Os demais painéis derivam do breakdown detalhado retornado pela RPC.
    data: usaFiltroDetalhado || !competenciaId
      ? kpisPorFiltroDetalhado.data ?? kpisDoBreakdown(undefined)
      : kpisDoBreakdown(summaryQuery.data?.status_breakdown),
    isLoading: usaFiltroDetalhado || !competenciaId
      ? kpisPorFiltroDetalhado.isLoading
      : summaryQuery.isLoading,
  };



  const vinculoBreakdown = {
    data: summaryQuery.data?.vinculo_breakdown ?? {},
    isLoading: summaryQuery.isLoading,
    isSuccess: summaryQuery.isSuccess,
    isError: summaryQuery.isError,
  };

  const distribuicaoUnidade = {
    data: summaryQuery.data?.top_unidades ?? [],
    isLoading: summaryQuery.isLoading,
    isSuccess: summaryQuery.isSuccess,
    isError: summaryQuery.isError,
  };

  const distribuicaoCargo = {
    data: summaryQuery.data?.top_cargos ?? [],
    isLoading: summaryQuery.isLoading,
    isSuccess: summaryQuery.isSuccess,
    isError: summaryQuery.isError,
  };

  const summary = summaryQuery;

  const previousCompetenciaId = useQuery({
    queryKey: ["analytics", "prevCompetencia", competenciaId],
    staleTime,
    gcTime,
    enabled: !!competenciaId && !isPermissionsLoading,
    queryFn: async () => {
      const { data: cur } = await supabase
        .from("competencias")
        .select("mes, ano")
        .eq("id", competenciaId as string)
        .maybeSingle();
      if (!cur) return null;
      const mesAnt = cur.mes === 1 ? 12 : cur.mes - 1;
      const anoAnt = cur.mes === 1 ? cur.ano - 1 : cur.ano;
      const { data } = await supabase
        .from("competencias")
        .select("id")
        .eq("mes", mesAnt)
        .eq("ano", anoAnt)
        .maybeSingle();
      return data?.id ?? null;
    },
  });

  const frequenciasAnterior = useQuery({
    queryKey: [
      "analytics",
      "frequenciasAnterior",
      previousCompetenciaId.data,
      filters.unidadeId ?? null,
    ],
    staleTime,
    gcTime,
    enabled: !!previousCompetenciaId.data && !isPermissionsLoading && !!userCtx,
    queryFn: async () => {
      const q = supabase
        .from("frequencias")
        .select(
          "status, total_profissionais, total_faltas, total_horas_extras, competencia_unidades!inner(unidade_id)",
        )
        .is("deleted_at", null)
        .eq("competencia_unidades.competencia_id", previousCompetenciaId.data as string);
      aplicarEscopoUnidades(q, "competencia_unidades.unidade_id", escopo, filters.unidadeId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const pendenciasAnterior = useQuery({
    queryKey: [
      "analytics",
      "pendenciasAnterior",
      previousCompetenciaId.data,
      filters.unidadeId ?? null,
    ],
    staleTime,
    gcTime,
    enabled: !!previousCompetenciaId.data && !isPermissionsLoading && !!userCtx,
    queryFn: async () => {
      const q = supabase
        .from("pendencias")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("competencia_id", previousCompetenciaId.data as string);
      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
  });

  const equipeProfissionais = useQuery({
    queryKey: ["analytics", "equipeProfissionais", filters],
    staleTime,
    gcTime,
    queryFn: async () => {
      let q = supabase
        .from("profissionais")
        .select(
          "id, nome_completo, matricula, status, unidade:unidades(nome, sigla), setor:setores!profissionais_setor_id_fkey(nome), cargo:cargos(nome), funcao:funcoes(nome)",
        )
        .is("deleted_at", null)
        .order("nome_completo")
        .limit(1000);
      aplicarEscopoUnidades(q, "unidade_id", escopo, filters.unidadeId);
      if (filters.cargoId) q = q.eq("cargo_id", filters.cargoId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as any[];
    },
    enabled: !isPermissionsLoading && !!userCtx && !options?.skipEquipeProfissionais,
  });

  const distribuicaoSetor = useQuery({
    queryKey: ["analytics", "distribuicaoSetor", filters],
    staleTime,
    gcTime,
    queryFn: async () => {
      let qProf = supabase
        .from("profissionais")
        .select(`
          id, 
          nome_completo, 
          cpf,
          unidade_id, 
          setor_id, 
          status,
          situacao_funcional,
          unidades(id, nome, sigla), 
          setores!profissionais_setor_id_fkey(id, nome, status),
          cargos(id, nome),
          funcoes(id, nome)
        `)
        .is("deleted_at", null)
        .not("unidade_id", "is", null)
        .limit(10000);
      
      aplicarEscopoUnidades(qProf, "unidade_id", escopo, filters.unidadeId);
      
      let qSectors = supabase
        .from("setores")
        .select("id, nome, status")
        .is("deleted_at", null);
      
      const [profRes, sectorsRes] = await Promise.all([qProf, qSectors]);
      
      if (profRes.error) throw profRes.error;
      if (sectorsRes.error) throw sectorsRes.error;

      const professionals = profRes.data || [];
      const sectors = sectorsRes.data || [];

      const profWithSetor = professionals.filter(p => !!p.setor_id);
      const profWithoutSetor = professionals.filter(p => !p.setor_id);
      
      const unidadesMap = new Map<string, {
        id: string;
        nome: string;
        sigla: string | null;
        total: number;
        comSetor: number;
        semSetor: number;
        setoresUtilizados: Set<string>;
      }>();

      for (const p of professionals) {
        const u = p.unidades as any;
        if (!u) continue;
        const uid = u.id;
        if (!unidadesMap.has(uid)) {
          unidadesMap.set(uid, {
            id: uid,
            nome: u.nome,
            sigla: u.sigla,
            total: 0,
            comSetor: 0,
            semSetor: 0,
            setoresUtilizados: new Set(),
          });
        }
        const stats = unidadesMap.get(uid)!;
        stats.total++;
        if (p.setor_id) {
          stats.comSetor++;
          stats.setoresUtilizados.add(p.setor_id);
        } else {
          stats.semSetor++;
        }
      }

      const totalDistribuicao = {
        totalSectors: sectors.length,
        sectorsInUse: new Set(profWithSetor.map(p => p.setor_id)).size,
        totalProfessionals: professionals.length,
        withSetor: profWithSetor.length,
        withoutSetor: profWithoutSetor.length,
      };

      return {
        totalDistribuicao,
        unidades: Array.from(unidadesMap.values()).map(u => ({
          ...u,
          setoresCount: u.setoresUtilizados.size
        })),
        raw: { professionals, sectors }
      };
    },
    enabled: !isPermissionsLoading && !!userCtx,
  });

  const analyticsQueries = [
    totalProfessionals,
    totalUnidades,
    totalSetores,
    totalCargos,
    totalFuncoes,
    pendencias,
    summaryQuery,
    kpisPorFiltroDetalhado,
    frequenciasAggregated,
    integridade,
    alertas,
    previousCompetenciaId,
    frequenciasAnterior,
    pendenciasAnterior,
    equipeProfissionais,
    distribuicaoSetor,
  ];
  const hasError = analyticsQueries.some((query) => query.isError);

  return {
    hasError,
    totalProfessionals,
    totalUnidades,
    totalSetores,
    totalCargos,
    totalFuncoes,
    pendencias,
    summary,
    frequencias,
    ranking,
    oficial,
    totals,
    integridade,
    alertas,
    rhKpis,
    statusBreakdown,
    kpisSituacao,
    vinculoBreakdown,
    distribuicaoUnidade,
    distribuicaoCargo,
    frequenciasAnterior,
    pendenciasAnterior,
    equipeProfissionais,
    distribuicaoSetor,
    loading:
      isPermissionsLoading ||
      isScopeLoading ||
      totalProfessionals.isLoading ||
      totalUnidades.isLoading ||
      summary.isLoading ||
      frequenciasAggregated.isLoading,
    refetch: async () => {
      const failedQueries = analyticsQueries.filter((query) => query.isError);
      const queriesToRefresh = failedQueries.length
        ? failedQueries
        : [
            totalProfessionals,
            totalUnidades,
            ...(enabled ? [totalSetores] : []),
            ...( !isPermissionsLoading ? [totalCargos, totalFuncoes, pendencias, integridade, alertas] : []),
            ...(competenciaId ? [summaryQuery, frequenciasAggregated, previousCompetenciaId] : []),
            ...(enabled && (usaFiltroDetalhado || !competenciaId) ? [kpisPorFiltroDetalhado] : []),
            ...(enabled && !options?.skipEquipeProfissionais ? [equipeProfissionais] : []),
            ...(enabled ? [distribuicaoSetor] : []),
          ];
      await Promise.all(queriesToRefresh.map((query) => query.refetch()));
    },
    competenciaId
  };
}
