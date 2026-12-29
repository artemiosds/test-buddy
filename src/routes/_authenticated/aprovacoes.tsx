import { dataReenvioPendenteRH, nextReviewItem, ordenarFilaRevisao, type EventoFilaRevisao } from "@/lib/review-queue";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnexosEntidade } from "@/components/frequencias/anexos-entidade";
import { UploadAnexoModal } from "@/components/aprovacoes/UploadAnexoModal";
import { TrilhaDialog } from "@/components/aprovacoes/TrilhaDialog";
import { LinhasAnaliseDialog } from "@/components/aprovacoes/LinhasAnaliseDialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRetryMutation } from "@/lib/retry-mutation";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { alterarStatusFrequencia, alterarStatusFrequenciasConjunto } from "@/lib/frequencias.functions";
import { OfflineButton } from "@/components/shared/OfflineButton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shared/PageHeader";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { correspondeStatusAprovacao } from "@/lib/filtros-aprovacao";
import { correspondeBuscaAprovacao } from "@/lib/filtro-busca-aprovacoes";
import { toast } from "sonner";
import { approvalActionSuccessMessage } from "@/lib/frequency-action-feedback";
import { Files, LayoutList, Loader2, Table2 } from "lucide-react";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import { ResumoCompetencia } from "@/components/aprovacoes/ResumoCompetencia";
import { FiltrosAprovacoes, type FiltrosState } from "@/components/aprovacoes/FiltrosAprovacoes";
import { TabelaAprovacoes } from "@/components/aprovacoes/TabelaAprovacoes";
import { AgrupadoPorUnidade } from "@/components/aprovacoes/AgrupadoPorUnidade";
import type { AcaoTipo, FreqRow, StatusFreq } from "@/components/aprovacoes/tipos";
import { AuditoriaAprovacoesResumo } from "@/components/aprovacoes/AuditoriaAprovacoesResumo";
import { ReabrirFolhaDialog } from "@/components/aprovacoes/ReabrirFolhaDialog";
import { ResumoPreAprovacao } from "@/components/aprovacoes/ResumoPreAprovacao";
import { AvisosUteisPerfil } from "@/components/dashboard/AvisosUteisPerfil";
import { ComparativoMesAnterior } from "@/components/aprovacoes/ComparativoMesAnterior";
import { competenciaAnterior, compararComMesAnterior, type LinhaComparativo } from "@/lib/comparativo-aprovacao";
import { podeConfirmarPreAprovacao, resumirPreAprovacao, type LinhaPreviaAprovacao } from "@/lib/resumo-pre-aprovacao";
import { devolucaoGuiadaValida, montarTextoDevolucao } from "@/lib/devolucao-guiada";
import { DevolucaoGuiadaFields } from "@/components/aprovacoes/DevolucaoGuiadaFields";

/** Filtros da tela persistidos na URL (link compartilhável). */
const searchSchema = z.object({
  competencia: z.string().optional(),
  status: z.string().default("todas"),
  unidade: z.string().default("todas"),
  tipo: z.string().default("todos"),
  q: z.string().default(""),
  de: z.string().default(""),
  ate: z.string().default(""),
  setor: z.string().optional(),
  pagina: z.number().default(1),
  visao: z.string().default("tabela"),
});

type SearchState = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_authenticated/aprovacoes")({
  
  validateSearch: (raw: Record<string, unknown>): SearchState => {
    const parsed = searchSchema.safeParse({
      ...raw,
      pagina: raw.pagina != null ? Number(raw.pagina) : undefined,
    });
    return parsed.success ? parsed.data : searchSchema.parse({});
  },
  component: AprovacoesGuard,
});

function AprovacoesGuard() {
  const { has, isLoading } = usePermissions();
  if (isLoading) {
    return <div className="p-8 text-sm text-muted-foreground">Verificando permissões...</div>;
  }
  if (!has("frequencia.aprovar")) {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-card p-6 text-center">
        <h1 className="text-lg font-semibold">Acesso negado</h1>
        <p className="text-sm text-muted-foreground">
          Você não possui permissão para acessar o módulo de Aprovações Institucionais. Este fluxo é
          restrito a Gestores e Master.
        </p>
        <Button asChild size="sm" variant="outline">
          <Link to="/">Voltar ao Dashboard</Link>
        </Button>
      </div>
    );
  }
  return <AprovacoesPage />;
}

const ACAO_LABEL: Record<AcaoTipo, string> = {
  em_analise: "Colocar em análise",
  aprovar: "Aprovar",
  rejeitar: "Rejeitar",
  retornar: "Retornar com pendências",
};

const ACAO_STATUS: Record<AcaoTipo, StatusFreq> = {
  em_analise: "em_analise",
  aprovar: "aprovada",
  rejeitar: "rejeitada",
  retornar: "devolvida" as StatusFreq,
};

const SELECT_FREQ = `
  id, tipo, status, data_envio, data_aprovacao, total_profissionais,
  competencia_unidade_id, setor_id,
  competencia_unidades:competencia_unidade_id!inner(
    unidade_id,
    competencia_id,
    unidades:unidade_id(id, nome),
    competencias:competencia_id(ano, mes)
  ),
  setores:setor_id(id, nome)
`;

function AprovacoesPage() {
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const navigate = useNavigate({ from: "/aprovacoes" });
  const search = Route.useSearch();

  const [acao, setAcao] = useState<{ freqId: string; tipo: AcaoTipo; grupoIds?: string[] } | null>(null);
  const [reabrirFreqId, setReabrirFreqId] = useState<string | null>(null);
  const [obs, setObs] = useState("");
  const [motivosDevolucao, setMotivosDevolucao] = useState<string[]>([]);
  const [botaoAcaoEmProcessamento, setBotaoAcaoEmProcessamento] = useState<"confirmar" | "proxima" | null>(null);
  const [trilhaFreqId, setTrilhaFreqId] = useState<string | null>(null);
  const [trilhaAberta, setTrilhaAbertura] = useState(false);
  const [linhasFreqId, setLinhasFreqId] = useState<string | null>(null);
  const [analysisQueue, setAnalysisQueue] = useState<string[]>([]);
  const [modalAnexo, setModalAnexo] = useState<{
    id: string;
    subtipo: string;
    unidadeId: string;
    setorId?: string | null;
  } | null>(null);

  const canAnalisar = has("frequencia.analisar");
  const canAprovar = has("frequencia.aprovar");
  const canRejeitar = has("frequencia.rejeitar");

  const setSearch = (patch: Partial<SearchState>) => {
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  };

  // Competências disponíveis + quantidade de envios em cada uma.
  const { data: competencias } = useQuery({
    queryKey: ["aprovacoes-competencias", me?.is_master, me?.unidades],
    enabled: !!me,
    queryFn: async () => {
      const { data: comps, error: cErr } = await supabase
        .from("competencias")
        .select("id, ano, mes, status")
        .is("deleted_at", null)
        .order("ano", { ascending: false })
        .order("mes", { ascending: false })
        .limit(36);
      if (cErr) throw cErr;

      let cq = supabase
        .from("frequencias")
        .select("id, competencia_unidades:competencia_unidade_id!inner(competencia_id, unidade_id)")
        .is("deleted_at", null)
        .limit(5000);
      if (me && !me.is_master && me.unidades?.length > 0) {
        cq = cq.in("competencia_unidades.unidade_id" as never, me.unidades);
      }
      const { data: envios, error: eErr } = await cq;
      if (eErr) throw eErr;

      const contagem = new Map<string, number>();
      for (const e of (envios ?? []) as unknown as {
        competencia_unidades: { competencia_id: string } | null;
      }[]) {
        const id = e.competencia_unidades?.competencia_id;
        if (!id) continue;
        contagem.set(id, (contagem.get(id) ?? 0) + 1);
      }

      return (comps ?? []).map((c) => ({
        id: c.id,
        ano: c.ano,
        mes: c.mes,
        status: c.status,
        envios: contagem.get(c.id) ?? 0,
      }));
    },
  });

  // Competência ativa (aberta) pré-selecionada; senão a mais recente com envios.
  const competenciaId = useMemo(() => {
    if (search.competencia) return search.competencia;
    if (!competencias?.length) return "";
    const ativa = competencias.find((c) => c.status === "aberta");
    if (ativa) return ativa.id;
    return (competencias.find((c) => c.envios > 0) ?? competencias[0]).id;
  }, [search.competencia, competencias]);

  const { data: rowsBrutas, isLoading } = useQuery({
    queryKey: ["aprovacoes-list", competenciaId, me?.is_master, me?.unidades],
    enabled: !!me && !!competenciaId,
    queryFn: async () => fetchAllPages(async (from, to) => {
      let q = supabase
        .from("frequencias")
        .select(SELECT_FREQ)
        .is("deleted_at", null)
        .eq("competencia_unidades.competencia_id" as never, competenciaId)
        .order("data_envio", { ascending: false, nullsFirst: false })
        .order("id", { ascending: true });

      if (me && !me.is_master && me.unidades?.length > 0) {
        q = q.in("competencia_unidades.unidade_id" as never, me.unidades);
      }

      const { data, error } = await q.range(from, to);
      return { data: (data ?? []) as unknown as FreqRow[], error };
    }),
  });

  const rows = useMemo(() => {
    const brutas = rowsBrutas ?? [];
    // Uma Geral já processada não deve exibir cartões setoriais vazios com
    // status divergente. Não altera nenhum registro nem o histórico no banco.
    const visiveis = brutas.filter((folha) => {
      if (!folha.setor_id || Number(folha.total_profissionais ?? 0) !== 0) return true;
      const geralProcessada = brutas.some((outra) =>
        outra.competencia_unidade_id === folha.competencia_unidade_id &&
        outra.tipo === folha.tipo &&
        !outra.setor_id &&
        ["enviada", "em_analise", "aprovada"].includes(String(outra.status)),
      );
      return !geralProcessada;
    });
    // O filtro setorial consulta a folha física e evita misturar a visão Geral.
    if (search.setor && search.setor !== "todos") return visiveis.filter((folha) => folha.setor_id === search.setor);
    const saida: FreqRow[] = [];
    const usados = new Set<string>();

    for (const r of visiveis) {
      if (usados.has(r.id)) continue;
      const cuId = r.competencia_unidade_id;
      if (!cuId) {
        saida.push(r);
        usados.add(r.id);
        continue;
      }

      const irmas = visiveis.filter(
        (x) => x.competencia_unidade_id === cuId && x.tipo === r.tipo,
      );
      const geral = irmas.find((x) => !x.setor_id);

      // Só consolida quando existe folha geral efetivamente enviada/processada
      // e as folhas irmãs compartilham o mesmo status atual. Isso preserva
      // envios isolados por setor.
      const consolidavel =
        !!geral &&
        !!geral.data_envio &&
        geral.status !== "rascunho" &&
        irmas.length > 1 &&
        irmas.every((x) => x.status === geral.status);

      if (!consolidavel) {
        saida.push(r);
        usados.add(r.id);
        continue;
      }

      const ids = irmas.map((x) => x.id);
      ids.forEach((id) => usados.add(id));
      const totalProf = Math.max(
        Number(geral.total_profissionais ?? 0),
        ...irmas.map((x) => Number(x.total_profissionais ?? 0)),
      );
      const setores = new Set(
        irmas.map((x) => x.setor_id).filter((v): v is string => !!v),
      );

      saida.push({
        ...geral,
        consolidado: true,
        grupo_ids: ids,
        total_setores: setores.size,
        total_profissionais: totalProf,
        setores: null,
      });
    }
    return saida;
  }, [rowsBrutas, search.setor]);

  // Consulta o histórico apenas das folhas pendentes que já pertencem à
  // competência e ao escopo carregado pela Central de Aprovações.
  const idsFolhasPendentesHistorico = useMemo(
    () => Array.from(new Set(rows
      .filter((row) => row.status === "enviada" || row.status === "em_analise")
      .flatMap((row) => row.grupo_ids?.length ? row.grupo_ids : [row.id]))),
    [rows],
  );
  const assinaturaFilaHistorico = useMemo(() => {
    const porId = new Map((rowsBrutas ?? []).map((folha) => [folha.id, folha]));
    return idsFolhasPendentesHistorico
      .map((id) => {
        const folha = porId.get(id);
        return `${id}:${String(folha?.status ?? "")}:${folha?.data_envio ?? ""}`;
      })
      .sort()
      .join("|");
  }, [idsFolhasPendentesHistorico, rowsBrutas]);

  const historicoFilaQuery = useQuery({
    queryKey: ["aprovacoes-historico-reenvios", competenciaId, idsFolhasPendentesHistorico, assinaturaFilaHistorico],
    enabled: !!me && idsFolhasPendentesHistorico.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<EventoFilaRevisao[]> => {
      let eventosNovos: EventoFilaRevisao[] = [];
      let idsLegados = idsFolhasPendentesHistorico;
      try {
        const atuais = await fetchAllPages(async (from, to) => {
          const { data, error } = await supabase
            .from("frequencia_historico")
            .select("frequencia_id, status_anterior, status_novo, created_at")
            .in("frequencia_id", idsFolhasPendentesHistorico)
            .order("created_at", { ascending: true })
            .range(from, to);
          return { data: (data ?? []) as unknown as EventoFilaRevisao[], error };
        });
        eventosNovos = atuais;
        const idsComHistoricoNovo = new Set(atuais.map((evento) => evento.frequencia_id));
        idsLegados = idsFolhasPendentesHistorico.filter((id) => !idsComHistoricoNovo.has(id));
      } catch {
        // Se o histórico novo falhar, tenta a fonte legada sem ampliar o escopo.
        idsLegados = idsFolhasPendentesHistorico;
      }
      if (idsLegados.length === 0) return eventosNovos;
      const antigos = await fetchAllPages(async (from, to) => {
        const { data, error } = await supabase
          .from("frequencia_aprovacoes")
          .select("frequencia_id, status_anterior, status_novo, created_at")
          .in("frequencia_id", idsLegados)
          .order("created_at", { ascending: true })
          .range(from, to);
        return { data: (data ?? []) as unknown as EventoFilaRevisao[], error };
      });
      return [...eventosNovos, ...antigos];
    },
  });

  const eventosFilaPorFolha = useMemo(() => {
    const mapa = new Map<string, EventoFilaRevisao[]>();
    for (const evento of historicoFilaQuery.data ?? []) {
      const atuais = mapa.get(evento.frequencia_id) ?? [];
      atuais.push(evento);
      mapa.set(evento.frequencia_id, atuais);
    }
    return mapa;
  }, [historicoFilaQuery.data]);

  const rowsComFila = useMemo(() => {
    const folhasBrutasPorId = new Map((rowsBrutas ?? []).map((folha) => [folha.id, folha]));
    return rows.map((row) => {
      const ids = row.grupo_ids?.length ? row.grupo_ids : [row.id];
      const datasReenvio = ids.map((id) => {
        const origem = folhasBrutasPorId.get(id);
        return dataReenvioPendenteRH(
          row.status,
          eventosFilaPorFolha.get(id) ?? [],
          origem?.data_envio ?? row.data_envio,
        );
      });
      // Um consolidado só entra na reanálise quando todas as folhas físicas
      // possuem devolução anterior e reenvio confirmados no histórico.
      const reenvioEm = datasReenvio.length > 0 && datasReenvio.every((data): data is string => !!data)
        ? datasReenvio.sort((a, b) => Date.parse(a) - Date.parse(b))[0]
        : null;
      return { ...row, reenvioEm };
    });
  }, [rows, rowsBrutas, eventosFilaPorFolha]);

  const filaHistoricoNecessario = idsFolhasPendentesHistorico.length > 0;
  const filaHistoricoCarregando = filaHistoricoNecessario && historicoFilaQuery.isLoading;
  const filaHistoricoErro = filaHistoricoNecessario && historicoFilaQuery.isError;
  const [agoraFila, setAgoraFila] = useState(() => Date.now());
  useEffect(() => {
    if (!filaHistoricoNecessario) return;
    const timer = window.setInterval(() => setAgoraFila(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [filaHistoricoNecessario]);

  const filtros: FiltrosState = {
    q: search.q,
    unidade: search.unidade,
    tipo: search.tipo,
    status: search.status,
    de: search.de,
    ate: search.ate,
    setor: search.setor ?? "todos",
  };

  const setoresDisponiveis = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const folha of rowsBrutas ?? []) {
      if (folha.setor_id && folha.setores?.nome) mapa.set(folha.setor_id, folha.setores.nome);
    }
    return Array.from(mapa, ([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [rowsBrutas]);

  const termoBusca = filtros.q.trim();
  const idsFolhasEfetivos = useMemo(
    () => Array.from(new Set(rows.filter((r) => r.tipo === "efetivos").flatMap((r) => r.grupo_ids?.length ? r.grupo_ids : [r.id]))),
    [rows],
  );
  const linhasContratados = useMemo(
    () => rows.filter((r) => r.tipo === "contratados" && r.competencia_unidades?.competencia_id && r.competencia_unidades?.unidade_id),
    [rows],
  );
  const competenciasContratados = useMemo(
    () => Array.from(new Set(linhasContratados.map((r) => r.competencia_unidades!.competencia_id!))),
    [linhasContratados],
  );
  const unidadesContratados = useMemo(
    () => Array.from(new Set(linhasContratados.map((r) => r.competencia_unidades!.unidade_id!))),
    [linhasContratados],
  );

  // Pesquisa por nome usa somente folhas da competência e do escopo já carregados.
  const buscaProfissionais = useQuery({
    queryKey: [
      "aprovacoes-profissionais-busca",
      competenciaId,
      termoBusca,
      idsFolhasEfetivos.join(","),
      competenciasContratados.join(","),
      unidadesContratados.join(","),
    ],
    enabled: !!me && termoBusca.length >= 2 && (idsFolhasEfetivos.length > 0 || linhasContratados.length > 0),
    staleTime: 30_000,
    queryFn: async () => {
      const padrao = "%" + termoBusca + "%";
      const [efetivos, contratados] = await Promise.all([
        idsFolhasEfetivos.length
          ? fetchAllPages(async (from, to) => {
              const { data, error } = await supabase
                .from("frequencia_profissional")
                .select("frequencia_id, profissionais:profissional_id!inner(nome_completo)")
                .in("frequencia_id", idsFolhasEfetivos)
                .ilike("profissionais.nome_completo" as never, padrao)
                .is("deleted_at", null)
                .range(from, to);
              return { data: (data ?? []) as unknown as { frequencia_id: string }[], error };
            })
          : Promise.resolve([] as { frequencia_id: string }[]),
        linhasContratados.length
          ? fetchAllPages(async (from, to) => {
              const { data, error } = await supabase
                .from("frequencias_contratados")
                .select("competencia_id, unidade_id, profissionais:profissional_id!inner(nome_completo, setor_id)")
                .in("competencia_id", competenciasContratados)
                .in("unidade_id", unidadesContratados)
                .ilike("profissionais.nome_completo" as never, padrao)
                .is("deleted_at", null)
                .range(from, to);
              return {
                data: (data ?? []) as unknown as {
                  competencia_id: string;
                  unidade_id: string;
                  profissionais: { setor_id: string | null } | null;
                }[],
                error,
              };
            })
          : Promise.resolve([] as {
              competencia_id: string;
              unidade_id: string;
              profissionais: { setor_id: string | null } | null;
            }[]),
      ]);
      return {
        efetivos: Array.from(new Set(efetivos.map((r) => r.frequencia_id))),
        contratados: contratados.map((r) => ({
          competencia_id: r.competencia_id,
          unidade_id: r.unidade_id,
          setor_id: r.profissionais?.setor_id ?? null,
        })),
      };
    },
  });


  // Preserva os nomes dos setores que compõem cada envio consolidado.
  // A linha consolidada não carrega um único setor em `setores`, então a busca
  // precisa consultar as linhas de origem para não esconder setores do grupo.
  const setoresPorFolha = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const folha of rowsBrutas ?? []) {
      const nome = folha.setores?.nome?.trim();
      if (nome) mapa.set(folha.id, nome);
    }
    return mapa;
  }, [rowsBrutas]);

  const filtradas = useMemo(() => {
    const termo = termoBusca.trim();
    const idsEfetivosComNome = new Set(buscaProfissionais.data?.efetivos ?? []);
    const contratosComNome = buscaProfissionais.data?.contratados ?? [];
    const correspondentes = rowsComFila.filter((r) => {
      if (filtros.unidade !== "todas" && r.competencia_unidades?.unidade_id !== filtros.unidade)
        return false;
      if (filtros.tipo !== "todos" && r.tipo !== filtros.tipo) return false;
      if (filtros.setor !== "todos" && r.setor_id !== filtros.setor) return false;
      if (filtros.status === "reanalise") {
        if (!r.reenvioEm) return false;
      } else if (!correspondeStatusAprovacao(r.status, filtros.status)) return false;
      if (termo) {
        const nomeEfetivo = r.tipo === "efetivos" && (r.grupo_ids?.length ? r.grupo_ids : [r.id])
          .some((id) => idsEfetivosComNome.has(id));
        const nomeContratado = r.tipo === "contratados" && contratosComNome.some((p) =>
          p.competencia_id === r.competencia_unidades?.competencia_id &&
          p.unidade_id === r.competencia_unidades?.unidade_id &&
          (!r.setor_id || p.setor_id === r.setor_id),
        );
        if (!correspondeBuscaAprovacao(r, termo, setoresPorFolha, nomeEfetivo || nomeContratado))
          return false;
      }
      if (filtros.de && (!r.data_envio || r.data_envio.slice(0, 10) < filtros.de)) return false;
      if (filtros.ate && (!r.data_envio || r.data_envio.slice(0, 10) > filtros.ate)) return false;
      return true;
    });
    return ordenarFilaRevisao(correspondentes);
  }, [rowsComFila, termoBusca, buscaProfissionais.data, setoresPorFolha, filtros.unidade, filtros.tipo, filtros.setor, filtros.status, filtros.de, filtros.ate]);

  const alterarStatusFn = useServerFn(alterarStatusFrequencia);
  const alterarStatusConjuntoFn = useServerFn(alterarStatusFrequenciasConjunto);

  // Idempotente: alterar_status apenas move a frequência para um estado alvo.
  const registraMutation = useRetryMutation({
    retry: { operation: "frequencia.alterar_status" },
    mutationFn: async ({
      freqId,
      tipo,
      observacoes,
    }: {
      freqId: string;
      tipo: AcaoTipo;
      observacoes: string;
      statusAnterior: StatusFreq;
      proximaId?: string;
    }) => {
      const statusNovo = ACAO_STATUS[tipo];
      const grupoIds = acao?.grupoIds;
      if (grupoIds && grupoIds.length > 1) {
        await alterarStatusConjuntoFn({
          data: {
            frequencia_ids: grupoIds,
            status: statusNovo,
            observacoes: observacoes || null,
          },
        });
      } else {
        await alterarStatusFn({
          data: {
            frequencia_id: freqId,
            status: statusNovo,
            observacoes: observacoes || null,
          },
        });
      }
    },
    onSuccess: async (_result, variables) => {
      toast.success(approvalActionSuccessMessage({
        action: variables.tipo,
        groupSize: acao?.grupoIds?.length,
        opensNext: !!variables.proximaId,
      }));
      setObs("");
      setMotivosDevolucao([]);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["aprovacoes-list"] }),
        qc.invalidateQueries({ queryKey: ["aprovacoes-historico-reenvios"] }),
        qc.invalidateQueries({ queryKey: ["frequencia"] }),
        qc.invalidateQueries({ queryKey: ["frequencias"] }),
        qc.invalidateQueries({ queryKey: ["competencia-unidades-freq", competenciaId] }),
        qc.invalidateQueries({ queryKey: ["central-comando"] }),
      ]);
      setBotaoAcaoEmProcessamento(null);
      setAcao(variables.proximaId ? { freqId: variables.proximaId, tipo: "aprovar", grupoIds: rows.find(row => row.id === variables.proximaId)?.grupo_ids } : null);
    },
    onError: (e: Error) => {
      setBotaoAcaoEmProcessamento(null);
      toast.error(e.message);
    },
  });

  function abrirAcao(freqId: string, tipo: AcaoTipo, grupoIds?: string[]) {
    setAcao({ freqId, tipo, grupoIds });
    setObs("");
    setMotivosDevolucao([]);
  }

  // Devolução guiada: motivo(s) escolhido(s) + detalhe viram o texto único
  // gravado em observações (histórico/pendência/notificação já existentes).
  const devolucaoValida = devolucaoGuiadaValida(motivosDevolucao, obs);
  const textoDevolucao = montarTextoDevolucao(motivosDevolucao, obs);

  const acaoAtual = acao ? (rows.find((r) => r.id === acao.freqId) ?? null) : null;
  const proximaAcao = acao ? nextReviewItem(filtradas, acao.freqId) : undefined;
  const acaoDisponivel = !!acaoAtual && ["enviada", "em_analise"].includes(acaoAtual.status);
  // Só restringe por setor quando a decisão é de uma folha setorial isolada.
  // Conjuntos consolidados representam a unidade inteira, inclusive profissionais
  // sem setor cadastrado.
  const previaSetorIds = useMemo(
    () => acaoAtual?.setor_id ? [acaoAtual.setor_id] : null,
    [acaoAtual?.setor_id],
  );

  const previaQuery = useQuery({
    queryKey: [
      "aprovacoes-previa-decisao",
      acao?.freqId,
      acao?.grupoIds?.join(","),
      acaoAtual?.tipo,
      acaoAtual?.competencia_unidades?.competencia_id,
      acaoAtual?.competencia_unidades?.unidade_id,
      previaSetorIds?.join(","),
    ],
    enabled: !!acaoAtual && acao?.tipo === "aprovar",
    staleTime: 0,
    queryFn: async (): Promise<LinhaPreviaAprovacao[]> => {
      if (!acao || !acaoAtual) return [];
      if (acaoAtual.tipo === "contratados") {
        const competencia = acaoAtual.competencia_unidades?.competencia_id;
        const unidade = acaoAtual.competencia_unidades?.unidade_id;
        if (!competencia || !unidade) throw new Error("A folha não possui competência e unidade para a pré-conferência.");

        const linhas = await fetchAllPages(async (from, to) => {
          const { data, error } = await supabase
            .from("frequencias_contratados")
            .select(`
              profissional_id, updated_at, dias_trabalhados, dias_falta, atestado,
              he_50, he_100, adn, plantoes, sobreaviso, incentivo,
              profissionais:profissional_id!inner(setor_id)
            `)
            .eq("competencia_id", competencia)
            .eq("unidade_id", unidade)
            .is("deleted_at", null)
            .order("updated_at", { ascending: true })
            .range(from, to);
          return {
            data: (data ?? []) as unknown as (LinhaPreviaAprovacao & {
              profissional_id: string;
              updated_at?: string | null;
              profissionais?: { setor_id: string | null } | null;
            })[],
            error,
          };
        });
        const setoradas = previaSetorIds?.length
          ? linhas.filter((linha) => !!linha.profissionais?.setor_id && previaSetorIds.includes(linha.profissionais.setor_id))
          : linhas;
        const porProfissional = new Map<string, LinhaPreviaAprovacao>();
        for (const linha of setoradas) porProfissional.set(linha.profissional_id, linha);
        return Array.from(porProfissional.values());
      }

      const frequenciaIds = acao.grupoIds?.length ? acao.grupoIds : [acao.freqId];
      const linhas = await fetchAllPages(async (from, to) => {
        const { data, error } = await supabase
          .from("frequencia_profissional")
          .select(`
            profissional_id, updated_at, dias_trabalhados, faltas_injustificadas,
            faltas_justificadas, atestado, ferias, licencas, afastamentos, he_50,
            he_100, adicional_noturno, plantoes_extras, sobreaviso, incentivo,
            ferias_terco, ferias_integral, licenca_premio, sal_sub_h, aulas_suplementares,
            profissionais:profissional_id!inner(setor_id)
          `)
          .in("frequencia_id", frequenciaIds)
          .is("deleted_at", null)
          .order("updated_at", { ascending: true })
          .range(from, to);
        return {
          data: (data ?? []) as unknown as (LinhaPreviaAprovacao & {
            profissional_id: string;
            updated_at?: string | null;
            profissionais?: { setor_id: string | null } | null;
          })[],
          error,
        };
      });
      const setoradas = previaSetorIds?.length
        ? linhas.filter((linha) => !!linha.profissionais?.setor_id && previaSetorIds.includes(linha.profissionais.setor_id))
        : linhas;
      const porProfissional = new Map<string, LinhaPreviaAprovacao>();
      for (const linha of setoradas) porProfissional.set(linha.profissional_id, linha);
      return Array.from(porProfissional.values());
    },
  });


  // Comparativo informativo com a competência anterior da mesma unidade/tipo
  // (e mesmo setor, quando a folha é setorial). Não bloqueia a decisão: falha
  // ou ausência do mês anterior só são avisadas no cartão.
  const compAtual = acaoAtual?.competencia_unidades?.competencias;
  const compAnterior = compAtual ? competenciaAnterior(compAtual.mes, compAtual.ano) : null;
  const rotuloAnterior = compAnterior
    ? `${String(compAnterior.mes).padStart(2, "0")}/${compAnterior.ano}`
    : "o mês anterior";
  const comparativoQuery = useQuery({
    queryKey: [
      "aprovacoes-comparativo-anterior",
      acao?.freqId,
      acao?.grupoIds?.join(","),
      acaoAtual?.tipo,
      acaoAtual?.competencia_unidades?.competencia_id,
      acaoAtual?.competencia_unidades?.unidade_id,
      previaSetorIds?.join(","),
    ],
    enabled: !!acaoAtual && (acao?.tipo === "aprovar" || acao?.tipo === "em_analise" || acao?.tipo === "retornar"),
    staleTime: 60_000,
    queryFn: async () => {
      if (!acao || !acaoAtual || !compAnterior) return compararComMesAnterior([], null);
      const unidade = acaoAtual.competencia_unidades?.unidade_id;
      const competencia = acaoAtual.competencia_unidades?.competencia_id;
      if (!unidade || !competencia) return compararComMesAnterior([], null);

      const { data: compAnt, error: compErr } = await supabase
        .from("competencias")
        .select("id")
        .eq("ano", compAnterior.ano)
        .eq("mes", compAnterior.mes)
        .is("deleted_at", null)
        .maybeSingle();
      if (compErr) throw compErr;

      const filtrarSetor = (linhas: (LinhaComparativo & { setor_id?: string | null })[]) =>
        previaSetorIds?.length
          ? linhas.filter((l) => !!l.setor_id && previaSetorIds.includes(l.setor_id))
          : linhas;

      if (acaoAtual.tipo === "contratados") {
        const buscar = async (competenciaId: string) => filtrarSetor(await fetchAllPages(async (from, to) => {
          const { data, error } = await supabase
            .from("frequencias_contratados")
            .select(`
              profissional_id, updated_at, dias_trabalhados, he_50, he_100, adn,
              profissionais:profissional_id!inner(nome_completo, matricula, setor_id)
            `)
            .eq("competencia_id", competenciaId)
            .eq("unidade_id", unidade)
            .is("deleted_at", null)
            .order("updated_at", { ascending: true })
            .range(from, to);
          return {
            data: ((data ?? []) as unknown as Array<Record<string, unknown> & {
              profissionais?: { nome_completo?: string; matricula?: string | null; setor_id?: string | null } | null;
            }>).map((l) => ({
              ...l,
              nome: l.profissionais?.nome_completo ?? "",
              matricula: l.profissionais?.matricula ?? null,
              setor_id: l.profissionais?.setor_id ?? null,
            })) as (LinhaComparativo & { setor_id?: string | null })[],
            error,
          };
        }));
        const atuais = await buscar(competencia);
        if (!compAnt) return compararComMesAnterior(atuais, null);
        const anteriores = await buscar(compAnt.id);
        return compararComMesAnterior(atuais, anteriores.length ? anteriores : null);
      }

      const buscarEfetivos = async (frequenciaIds: string[]) => {
        if (!frequenciaIds.length) return [];
        return filtrarSetor(await fetchAllPages(async (from, to) => {
          const { data, error } = await supabase
            .from("frequencia_profissional")
            .select(`
              profissional_id, updated_at, dias_trabalhados, he_50, he_100, adicional_noturno,
              profissionais:profissional_id!inner(nome_completo, matricula, setor_id)
            `)
            .in("frequencia_id", frequenciaIds)
            .is("deleted_at", null)
            .order("updated_at", { ascending: true })
            .range(from, to);
          return {
            data: ((data ?? []) as unknown as Array<Record<string, unknown> & {
              profissionais?: { nome_completo?: string; matricula?: string | null; setor_id?: string | null } | null;
            }>).map((l) => ({
              ...l,
              nome: l.profissionais?.nome_completo ?? "",
              matricula: l.profissionais?.matricula ?? null,
              setor_id: l.profissionais?.setor_id ?? null,
            })) as (LinhaComparativo & { setor_id?: string | null })[],
            error,
          };
        }));
      };

      const atuais = await buscarEfetivos(acao.grupoIds?.length ? acao.grupoIds : [acao.freqId]);
      if (!compAnt) return compararComMesAnterior(atuais, null);

      // Folhas do mês anterior: mesma unidade e tipo; folha setorial compara
      // com o mesmo setor, folha geral com o conjunto da unidade.
      const { data: cuAnt, error: cuErr } = await supabase
        .from("competencia_unidades")
        .select("id")
        .eq("competencia_id", compAnt.id)
        .eq("unidade_id", unidade)
        .is("deleted_at", null)
        .maybeSingle();
      if (cuErr) throw cuErr;
      if (!cuAnt) return compararComMesAnterior(atuais, null);

      let folhasQuery = supabase
        .from("frequencias")
        .select("id, setor_id")
        .eq("competencia_unidade_id", cuAnt.id)
        .eq("tipo", "efetivos")
        .is("deleted_at", null);
      if (acaoAtual.setor_id) folhasQuery = folhasQuery.eq("setor_id", acaoAtual.setor_id);
      const { data: folhasAnt, error: folhasErr } = await folhasQuery;
      if (folhasErr) throw folhasErr;
      if (!folhasAnt?.length) return compararComMesAnterior(atuais, null);

      const anteriores = await buscarEfetivos(folhasAnt.map((f) => f.id));
      return compararComMesAnterior(atuais, anteriores.length ? anteriores : null);
    },
  });

  const resumoPrevia = useMemo(() => resumirPreAprovacao(previaQuery.data ?? []), [previaQuery.data]);
  const previaConfirmavel = podeConfirmarPreAprovacao({
    precisaConferir: acao?.tipo === "aprovar",
    consultaConcluida: previaQuery.isSuccess,
    consultando: previaQuery.isFetching,
    erro: previaQuery.isError,
    quantidadeLinhas: previaQuery.data?.length ?? 0,
    totalEsperado: Number(acaoAtual?.total_profissionais ?? 0),
  });


  // Indicador de anexos: conta os documentos de justificativa por submissão
  // (competência + unidade) e vínculo, para sinalizar na listagem.
  const submissaoIds = rows
    .map((r) => r.competencia_unidade_id)
    .filter((v): v is string => !!v);

  const { data: anexosPorSubmissao } = useQuery({
    queryKey: ["aprovacoes-anexos", submissaoIds.join(",")],
    enabled: submissaoIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("documentos")
        .select("entidade_id, metadata")
        .eq("tipo_entidade", "frequencia_submissao")
        .in("entidade_id", [...new Set(submissaoIds)])
        .is("deleted_at", null);
      if (error) throw error;
      const mapa: Record<string, number> = {};
      for (const d of data ?? []) {
        const folha = (d.metadata as { folha?: string } | null)?.folha ?? "efetivos";
        const setorId = (d.metadata as { setor_id?: string } | null)?.setor_id;
        const chave = setorId ? `${d.entidade_id}:${folha}:${setorId}` : `${d.entidade_id}:${folha}`;
        mapa[chave] = (mapa[chave] ?? 0) + 1;
      }
      return mapa;
    },
  });

  const handlers = {
    canAnalisar,
    canAprovar,
    canRejeitar,
    canReabrir: !!me?.is_master || ["GESTOR", "MASTER", "ADMINISTRADOR_MASTER", "ADMIN_SMS"].includes(String(me?.perfil_codigo ?? "")),
    onReabrir: (r: FreqRow) => setReabrirFreqId(r.id),
    onAnexos: (r: FreqRow) =>
      setModalAnexo({
        id: r.competencia_unidade_id as string,
        subtipo: r.tipo === "contratados" ? "contratados" : "efetivos",
        unidadeId: r.competencia_unidades?.unidade_id as string,
        setorId: r.setor_id,
      }),
    onTrilha: (r: FreqRow) => {
      setTrilhaFreqId(r.id);
      setTrilhaAbertura(true);
    },
    onLinhas: (r: FreqRow) => { setAnalysisQueue(filtradas.map(row => row.id)); setLinhasFreqId(r.id); },
    onAcao: abrirAcao,
  };


  return (
    <div className="w-full space-y-6">
      <PageHeader
        eyebrow="GESTÃO DE FREQUÊNCIA · FLUXO DE DECISÃO"
        title="Central de Aprovações"
        description="Analise os envios das unidades, acompanhe pendências e registre decisões com rastreabilidade."
        actions={
          <div className="flex w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-card p-1 shadow-sm sm:w-auto">
            <Button
              size="sm"
              variant={search.visao === "tabela" ? "secondary" : "ghost"}
              aria-pressed={search.visao === "tabela"}
              className="flex-1 rounded-lg whitespace-nowrap sm:flex-none"
              onClick={() => setSearch({ visao: "tabela" })}
            >
              <Table2 className="mr-1 h-4 w-4" />
              Tabela
            </Button>
            <Button
              size="sm"
              variant={search.visao === "agrupada" ? "secondary" : "ghost"}
              aria-pressed={search.visao === "agrupada"}
              className="flex-1 rounded-lg whitespace-nowrap sm:flex-none"
              onClick={() => setSearch({ visao: "agrupada" })}
            >
              <LayoutList className="mr-1 h-4 w-4" />
              <span className="sm:hidden">Por unidade</span>
              <span className="hidden sm:inline">Agrupada por unidade</span>
            </Button>
          </div>
        }
      />

      <AvisosUteisPerfil />

      <ResumoCompetencia
        competencias={competencias ?? []}
        competenciaId={competenciaId}
        onCompetencia={(id) => setSearch({ competencia: id, pagina: 1, setor: "todos" })}
        rows={rowsComFila}
        statusAtivo={search.status}
        onStatus={(status) => setSearch({ status, pagina: 1 })}
        reenvioHistoricoLoading={filaHistoricoCarregando}
        reenvioHistoricoError={filaHistoricoErro}
        carregando={isLoading}
      />

      {filaHistoricoCarregando && (
        <p role="status" className="rounded-xl border border-border/70 bg-card px-4 py-3 text-xs text-muted-foreground">
          Consultando o histórico para identificar reenvios após devolução...
        </p>
      )}
      {filaHistoricoErro && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <span>Não foi possível consultar o histórico atual ou legado. A lista geral permanece disponível, mas a priorização de reenvios está temporariamente indisponível.</span>
          <Button size="sm" variant="outline" onClick={() => void historicoFilaQuery.refetch()}>Tentar novamente</Button>
        </div>
      )}

      <FiltrosAprovacoes
        valores={filtros}
        rows={rowsComFila}
        totalRows={rows.length}
        setores={setoresDisponiveis}
        visibleRows={filtradas.length}
        professionalSearchPending={buscaProfissionais.isFetching}
        carregando={isLoading}
        reenvioHistoricoLoading={filaHistoricoCarregando}
        reenvioHistoricoError={filaHistoricoErro}
        onChange={(patch) => setSearch({
          ...patch,
          ...(patch.unidade !== undefined ? { setor: "todos" } : {}),
          pagina: 1,
        })}
        onLimpar={() =>
          setSearch({
            q: "",
            unidade: "todas",
            tipo: "todos",
            status: "todas",
            de: "",
            ate: "",
            setor: "todos",
            pagina: 1,
          })
        }
      />

      {!isLoading && filtradas.length > 0 && <AuditoriaAprovacoesResumo folhas={filtradas} />}

      {isLoading ? (
        <div className="rounded-2xl border border-border/70 bg-card p-10 text-center text-sm text-muted-foreground shadow-sm">
          Carregando folhas da competência...
        </div>
      ) : filaHistoricoCarregando && filtros.status === "reanalise" ? (
        <div role="status" className="rounded-2xl border border-border/70 bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">
          Identificando os reenvios confirmados no histórico...
        </div>
      ) : filaHistoricoErro && filtros.status === "reanalise" ? (
        <div role="alert" className="rounded-2xl border border-amber-500/25 bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">
          A fila de reanálise está indisponível até que o histórico seja consultado novamente.
        </div>
      ) : buscaProfissionais.isFetching && !filtradas.length ? (
        <div role="status" className="rounded-2xl border border-border/70 bg-card px-6 py-8 text-center text-sm text-muted-foreground shadow-sm">
          Pesquisando também nos nomes dos profissionais desta competência…
        </div>
      ) : !filtradas.length ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Files className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted-foreground">
            Nenhuma frequência encontrada para os filtros selecionados nesta competência.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() =>
              setSearch({
                q: "",
                unidade: "todas",
                tipo: "todos",
                status: "todas",
                de: "",
                ate: "",
                setor: "todos",
                pagina: 1,
              })
            }
          >
            Ver todas as frequências
          </Button>
        </div>
      ) : search.visao === "agrupada" ? (
        <AgrupadoPorUnidade rows={filtradas} handlers={handlers} agora={agoraFila} />
      ) : (
        <TabelaAprovacoes
          rows={filtradas}
          pagina={search.pagina}
          onPagina={(p) => setSearch({ pagina: p })}
          anexos={anexosPorSubmissao}
          handlers={handlers}
          agora={agoraFila}
        />
      )}

      <Dialog
        open={!!acao}
        onOpenChange={(o) => {
          if (!o && !registraMutation.isPending) {
            setAcao(null);
            setObs("");
            setMotivosDevolucao([]);
          }
        }}
      >
        <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1rem)] max-w-xl flex-col overflow-hidden rounded-2xl border-border/70 p-0 shadow-2xl sm:max-h-[90dvh] sm:w-[calc(100%-2rem)]">
          <DialogHeader className="shrink-0 space-y-1.5 border-b border-border/70 px-4 py-4 sm:px-6 sm:py-5">
            <DialogTitle className="text-lg">{acao ? ACAO_LABEL[acao.tipo] : ""}</DialogTitle>
            <DialogDescription>
              {acaoAtual?.competencia_unidades?.unidades?.nome} ·{" "}
              {acaoAtual?.competencia_unidades?.competencias
                ? `${String(acaoAtual.competencia_unidades.competencias.mes).padStart(2, "0")}/${acaoAtual.competencia_unidades.competencias.ano}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {acaoAtual && <div className="rounded-xl border border-border/70 bg-muted/35 p-4 text-sm">
            <p className="font-medium capitalize">{acaoAtual.tipo} · {acaoAtual.setores?.nome ? `Setor: ${acaoAtual.setores.nome}` : "Folha Geral"}</p>
            <p className="mt-1 text-muted-foreground">{acaoAtual.total_profissionais ?? 0} profissionais{acaoAtual.grupo_ids?.length ? ` · ${acaoAtual.grupo_ids.length} folhas no conjunto` : ""}</p>
            {acao?.tipo === "retornar" && <p className="mt-2 text-xs">Informe os profissionais/campos a corrigir e a providência esperada. A liberação de edição e reenvio segue o contexto devolvido e as permissões existentes.</p>}
            {acao?.tipo === "aprovar" && <p className="mt-2 text-xs">Confira lançamentos, anexos e pendências antes de confirmar esta decisão.</p>}
          </div>}
          {!acaoDisponivel && <p role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">A folha não está mais pendente de decisão. Feche esta janela e confira a lista atualizada.</p>}
          {(acao?.tipo === "aprovar" || acao?.tipo === "em_analise" || acao?.tipo === "retornar") && acaoAtual && (
            <ComparativoMesAnterior
              comparativo={comparativoQuery.data}
              rotuloAnterior={rotuloAnterior}
              loading={comparativoQuery.isLoading || comparativoQuery.isFetching}
              error={comparativoQuery.isError}
              onRetry={() => void comparativoQuery.refetch()}
            />
          )}
          {acao?.tipo === "aprovar" && acaoAtual && (
            <ResumoPreAprovacao
              resumo={previaQuery.data ? resumoPrevia : undefined}
              loading={previaQuery.isLoading || previaQuery.isFetching}
              error={previaQuery.isError}
              expectedTotal={Number(acaoAtual.total_profissionais ?? 0)}
              onRetry={() => void previaQuery.refetch()}
            />
          )}
          {acao?.tipo === "retornar" ? (
            <DevolucaoGuiadaFields
              motivos={motivosDevolucao}
              onMotivos={setMotivosDevolucao}
              detalhe={obs}
              onDetalhe={setObs}
              disabled={registraMutation.isPending}
            />
          ) : (
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Observações {acao?.tipo === "rejeitar" ? "(obrigatório)" : "(opcional)"}
              </label>
              <Textarea
                rows={4}
                disabled={registraMutation.isPending}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                placeholder="Justifique a decisão / oriente a unidade..."
                className="min-h-28 resize-y rounded-xl bg-background"
              />
            </div>
          )}
          {acaoAtual?.competencia_unidade_id && (
            <div className="rounded-xl border border-border/70 bg-background p-4">
              <AnexosEntidade
                entidadeId={acaoAtual.competencia_unidade_id as string}
                tipoEntidade="frequencia_submissao"
                subtipo={acaoAtual.tipo === "contratados" ? "contratados" : "efetivos"}
                unidadeId={acaoAtual.competencia_unidades?.unidades?.id ?? null}
                canEdit={false}
                mostrarLixeira={false}
                titulo="Documentos de justificativa"
              />
            </div>
          )}
          </div>
          <DialogFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 bg-muted/20 px-4 py-3 sm:flex-row sm:px-6 sm:py-4 sm:justify-end">
            <OfflineButton
              variant="ghost"
              disabled={registraMutation.isPending}
              onClick={() => {
                setAcao(null);
                setObs("");
                setMotivosDevolucao([]);
              }}
            >
              Cancelar
            </OfflineButton>
            <OfflineButton
              requireOnline
              disabled={
                registraMutation.isPending || !acaoDisponivel ||
                (acao?.tipo === "aprovar" && !previaConfirmavel) ||
                (acao?.tipo === "retornar" && !devolucaoValida) ||
                (acao?.tipo === "rejeitar" && !obs.trim())
              }
              onClick={() => {
                if (!acao || !acaoAtual || registraMutation.isPending || (acao.tipo === "aprovar" && !previaConfirmavel)) return;
                setBotaoAcaoEmProcessamento("confirmar");
                registraMutation.mutate({
                  freqId: acao.freqId,
                  tipo: acao.tipo,
                  observacoes: acao.tipo === "retornar" ? textoDevolucao : obs.trim(),
                  statusAnterior: acaoAtual.status,
                });
              }}
            >
              {registraMutation.isPending && botaoAcaoEmProcessamento === "confirmar" ? (
                <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Registrando…</>
              ) : "Confirmar"}
            </OfflineButton>
            {acao?.tipo === "aprovar" && proximaAcao && <OfflineButton requireOnline variant="outline"
              disabled={registraMutation.isPending || !acaoDisponivel || !previaConfirmavel}
              onClick={() => {
                if (acao && acaoAtual && previaConfirmavel && !registraMutation.isPending) {
                  setBotaoAcaoEmProcessamento("proxima");
                  registraMutation.mutate({
                    freqId: acao.freqId,
                    tipo: acao.tipo,
                    observacoes: obs.trim(),
                    statusAnterior: acaoAtual.status,
                    proximaId: proximaAcao.id,
                  });
                }
              }}>
              {registraMutation.isPending && botaoAcaoEmProcessamento === "proxima" ? (
                <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Aprovando e abrindo…</>
              ) : "Aprovar e abrir próxima folha"}
            </OfflineButton>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TrilhaDialog
        freqId={trilhaFreqId}
        open={trilhaAberta}
        onClose={() => {
          setTrilhaFreqId(null);
          setTrilhaAbertura(false);
        }}
      />

      {modalAnexo && (
        <UploadAnexoModal
          open={!!modalAnexo}
          onOpenChange={(o) => !o && setModalAnexo(null)}
          entidadeId={modalAnexo.id}
          subtipo={modalAnexo.subtipo}
          setorId={modalAnexo.setorId}
          unidadeId={modalAnexo.unidadeId}
        />
      )}

      <ReabrirFolhaDialog freqId={reabrirFreqId} onClose={() => setReabrirFreqId(null)} />

      <LinhasAnaliseDialog
        key={linhasFreqId ?? "sem-folha"}
        navigation={{
          position: linhasFreqId ? analysisQueue.indexOf(linhasFreqId) + 1 : 0, total: analysisQueue.length,
          canPrevious: !!linhasFreqId && analysisQueue.indexOf(linhasFreqId) > 0,
          canNext: !!linhasFreqId && analysisQueue.indexOf(linhasFreqId) >= 0 && analysisQueue.indexOf(linhasFreqId) + 1 < analysisQueue.length,
          move: async direction => {
            const next = analysisQueue[analysisQueue.indexOf(linhasFreqId ?? "") + direction];
            if (next && rows.some(row => row.id === next)) setLinhasFreqId(next);
          },
        }}
        freqId={linhasFreqId}
        onClose={() => {
          setLinhasFreqId(null);
          qc.invalidateQueries({ queryKey: ["aprovacoes-list"] });
        }}
        meId={me?.id}
        me={me}
        canAprovar={canAprovar}
        canRejeitar={canRejeitar}
        isMaster={!!me?.is_master}
      />
    </div>
  );
}

