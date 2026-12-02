import { dadosLotacaoExportacao } from "@/lib/lotacao-formatador";
import { BannerReabrirFolha } from "./BannerReabrirFolha";
import { BannerRecuperacaoContingencia } from "./BannerRecuperacaoContingencia";
import { useFolhaContingencia } from "@/hooks/use-folha-contingencia";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { offlineGuard } from "@/lib/offline-guard";
import { notificarModuloDesatualizado } from "@/lib/pwa";
import { useServerFn } from "@tanstack/react-start";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { AutosaveBadge } from "@/components/frequencias/autosave-badge";
import { useAutosaveFolha } from "@/hooks/use-autosave-folha";
import { useBlocker, useNavigate, useSearch } from "@tanstack/react-router";
import {
  listarFolhaContratados,
  listarConsolidadoContratados,
  salvarFolhaContratados,
  enviarFolhaContratados,
} from "@/lib/frequencias-contratados.functions";
import { ALL_UNITS, MSG_VISAO_CONSOLIDADA } from "@/lib/unidade-escopo";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Save,
  Send,
  Search,
  FileSpreadsheet,
  FileDown,
  Download,
  Palmtree,
  HeartPulse,
  AlertOctagon,
  Ban,
  ArrowRightLeft,
  Filter as FilterIcon,
  AlertTriangle,
} from "lucide-react";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";

import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { bloqueadoPorPrazo, emRetificacao, MSG_RETIFICACAO, MSG_PRAZO_ENCERRADO } from "@/lib/prazo-envio";
import { masterPodeEditarAprovada, statusAprovado, statusArquivado, linhaAprovadaEditavel } from "@/lib/edicao-folha-aprovada";
import type { Database } from "@/integrations/supabase/types";
import type { ItemContratado } from "@/lib/excel-folha-contratados";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useConferenciaProfissionais, mergeConferencia } from "@/hooks/use-conferencia";
import {
  SituacaoResumo,
  SituacaoFilter,
  ProfissionalNomeCell,
  SituacaoBadge,
  ProfissionalEdicaoModal,
  type SituacaoFilterValue,
} from "@/components/shared/gerencial";
import { UnidadeFilter } from "@/components/shared";

import { LinhaAnexos } from "@/components/frequencias/linha-anexos";
import { EnviarFolhaDialog } from "@/components/frequencias/enviar-folha-dialog";
import {
  contarSituacoes,
  derivarSituacao,
  overrideSituacaoFolha,
  aplicarOverrideSituacao,
  type ProfConferencia,
} from "@/lib/situacao-funcional";
import {
  ErpGridProvider,
  ErpTbody,
  NumberCell,
  TextCell,
  normalizarParaSoma,
  KpiFolhaBar,
  InconsistenciasPanel,
  frozenLeftMap,
  type FrozenCol,
} from "@/components/erp-grid";
import {
  FolhaBreadcrumb,
  ResumoDiasFaltasAtt,
  useSelectedErpRow,
} from "@/components/frequencias/resumo-dias-faltas-att";
import { MultiSelect } from "@/components/ui/multi-select";
import { useFrequencyRealtime } from "@/lib/realtime/frequency-realtime";
import { resolverStatusUnidadeContratados } from "@/lib/frequencia-status-unidade";

type StatusFreq = Database["public"]["Enums"]["status_frequencia"];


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

const STATUS_SETOR_ENVIO_CONCLUIDO = ["enviada", "em_analise", "aprovada", "aprovadas", "arquivada"] as const;
const STATUS_SETOR_ENVIO_PENDENTE = ["rascunho", "com_pendencias", "rejeitada", "devolvida"] as const;

type LinhaState = {
  profissional_id: string;
  status: StatusFreq;
  dias_trabalhados: number | string;
  dias_falta: number | string;
  atestado: number | string;
  he_50: number | string;
  he_100: number | string;
  adn: number | string;
  plantoes: number | string;
  sobreaviso: number | string;
  incentivo: number | string;
  observacoes: string;
  _dirty?: boolean;
  _persistida?: boolean;
};

/** Converte uma linha da grade no payload aceito pelo servidor. */
function mapLinhaPayloadContratados(l: LinhaState): any {
  return {
    profissional_id: l.profissional_id,
    status: l.status,
    dias_trabalhados: l.dias_trabalhados,
    dias_falta: l.dias_falta,
    atestado: l.atestado,
    he_50: l.he_50,
    he_100: l.he_100,
    adn: l.adn,
    plantoes: l.plantoes,
    sobreaviso: l.sobreaviso,
    incentivo: l.incentivo,
    observacoes: l.observacoes || null,
  };
}

const CAMPOS_NUM = [
  "dias_trabalhados",
  "dias_falta",
  "atestado",
  "he_50",
  "he_100",
  "adn",
  "plantoes",
  "sobreaviso",
  "incentivo",
] as const;

/** Formata dados bancários em uma única linha limpa, sem prefixos duplicados. */
function formatContaBancaria(
  banco?: string | null,
  agencia?: string | null,
  conta?: string | null,
): string {
  const parts: string[] = [];
  if (banco) parts.push(String(banco).trim());
  if (agencia)
    parts.push(
      `AG: ${String(agencia)
        .replace(/^\s*AG[:\s]*/i, "")
        .trim()}`,
    );
  if (conta)
    parts.push(
      `CC: ${String(conta)
        .replace(/^\s*CC[:\s]*/i, "")
        .trim()}`,
    );
  return parts.length ? parts.join(" | ") : "—";
}

  const FROZEN: FrozenCol[] = [
    { key: "num", label: "Nº", width: 40 },
    { key: "matricula", label: "Matrícula", width: 96 },
    { key: "nome", label: "Nome", width: 240 },
    { key: "cpf", label: "CPF", width: 120 },
  ];
  const L = frozenLeftMap(FROZEN);

  const validateGeneric = (v: number | string) => {
    const n = normalizarParaSoma(v);
    return !isNaN(n) && n < 0 ? "Valor negativo" : null;
  };
  const validateHoras = (v: number | string) => {
    const n = normalizarParaSoma(v);
    return !isNaN(n) && n > 400 ? "Valor incomum (> 400h)" : null;
  };
  const validateFalta = (v: number | string) => {
    const n = normalizarParaSoma(v);
    return !isNaN(n) && n > 31 ? "Faltas acima de 31 dias" : null;
  };

  /** Ícone antes do nome conforme situação funcional. */
  function IconeSituacao({ situ }: { situ: string }) {
    const cls = "h-3.5 w-3.5 shrink-0";
    if (situ === "ferias") return <Palmtree className={cn(cls, "text-info")} />;
    if (situ === "licenca")
      return <HeartPulse className={cn(cls, "text-warning-soft-foreground")} />;
    if (situ === "afastado") return <AlertOctagon className={cn(cls, "text-destructive")} />;
    if (situ === "cedido")
      return <ArrowRightLeft className={cn(cls, "text-warning-soft-foreground")} />;
    if (situ === "desligado" || situ === "inativo")
      return <Ban className={cn(cls, "text-muted-foreground")} />;
    return null;
  }

const LinhaContratadoRow = memo(function LinhaContratadoRow({ it, conf, l, ro, idx, lotacaoLabel, lotacaoFull, openDossie, updateCampo }: {
  it: any;
  conf: ProfConferencia;
  l: LinhaState;
  ro: boolean;
  idx: number;
  lotacaoLabel: string | undefined;
  lotacaoFull: string | undefined;
  openDossie: (prof: ProfConferencia) => void;
  updateCampo: (pid: string, campo: keyof LinhaState, valor: number | string) => void;
}) {
  const p = it.profissional;
                const situ = derivarSituacao(conf);
                const overrideSituacao = overrideSituacaoFolha(conf);
                const semConta = !p.banco && !p.agencia && !p.conta_corrente;
                const semContaConf = !conf.banco && !conf.agencia && !conf.conta_corrente;
                return (
                  <tr data-row-id={p.id} data-situacao={situ}>
                    <td
                      className="erp-sticky text-center text-muted-foreground font-mono tabular-nums"
                      style={{ width: 40, left: L.num }}
                    >
                      {idx + 1}
                    </td>
                    <td
                      className="erp-sticky text-center font-mono"
                      style={{ width: 96, left: L.matricula }}
                    >
                      {p.matricula ?? "—"}
                    </td>
                    <td
                      className="erp-sticky font-medium text-slate-900"
                      style={{ width: 240, left: L.nome }}
                    >
                      <div className="flex items-center gap-1.5">
                        <IconeSituacao situ={situ} />
                        <div className="min-w-0 flex-1 truncate">
                          <ProfissionalNomeCell prof={conf} onOpenDossie={openDossie} />
                        </div>
                      </div>
                    </td>
                    <td
                      className="erp-sticky erp-sticky-last text-center text-muted-foreground font-mono"
                      style={{ width: 120, left: L.cpf }}
                    >
                      {p.cpf ?? "—"}
                    </td>
                    <td
                      className="text-slate-700 truncate"
                      style={{ maxWidth: 200 }}
                      title={p.cargo ?? undefined}
                    >
                      {p.cargo ?? "—"}
                    </td>
                    {(() => {
                      const lot = { label: lotacaoLabel, full: lotacaoFull };
                      return (
                        <td
                          className="text-slate-700 truncate"
                          style={{ maxWidth: 200 }}
                          title={lot?.full ?? undefined}
                        >
                          {lot?.label ?? "—"}
                        </td>
                      );
                    })()}
                    {CAMPOS_NUM.map((c) => {
                      const isDias = c === "dias_trabalhados";
                      const isFalta = c === "dias_falta";
                      const isHora = c === "he_50" || c === "he_100" || c === "adn";
                      if (overrideSituacao && isDias) {
                        return (
                          <td key={c} className="text-center">
                            <input
                              type="text"
                              readOnly
                              disabled
                              value={overrideSituacao}
                              title={overrideSituacao}
                              className="w-full truncate rounded border border-slate-200 bg-slate-100 px-1 text-center text-[10px] font-semibold text-slate-600"
                            />
                          </td>
                        );
                      }
                      return (
                        <td key={c} className="text-center font-mono">
                          <NumberCell
                            rowId={p.id}
                            colKey={c}
                            value={(l as any)[c] ?? ""}
                            disabled={ro}
                            decimals={0}
                            validate={
                              isDias
                                ? validateFalta
                                : isFalta
                                  ? validateFalta
                                  : isHora
                                    ? validateHoras
                                    : validateGeneric
                            }
                            onChange={(v) => updateCampo(p.id, c, v)}
                          />
                        </td>
                      );
                    })}
                    <td
                      className={cn(
                        "whitespace-nowrap text-[12px]",
                        semContaConf ? "text-destructive" : "text-slate-700",
                      )}
                      title={
                        semContaConf
                          ? undefined
                          : formatContaBancaria(conf.banco, conf.agencia, conf.conta_corrente)
                      }
                    >
                      {semContaConf
                        ? "—"
                        : formatContaBancaria(conf.banco, conf.agencia, conf.conta_corrente)}
                    </td>
                    <td className="text-center">
                      <TextCell
                        rowId={p.id}
                        value={l.observacoes ?? ""}
                        disabled={ro}
                        onChange={(v) => updateCampo(p.id, "observacoes", v)}
                        placeholder="—"
                      />
                    </td>
                    <td className="text-center">
                      <StatusBadge domain="frequencia" value={l.status ?? "rascunho"} />
                    </td>
                  </tr>
                );
});

export function FrequenciasContratadosPage() {
  const qc = useQueryClient();
  const search = useSearch({ from: "/_authenticated/frequencia/contratados" });
  const navigate = useNavigate({ from: "/frequencia/contratados" });
  const [enviarAberto, setEnviarAberto] = useState(false);
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const { data: compAtiva } = useCompetenciaAtiva();
  const { isGlobal, unidadesPermitidas, unidadePadraoId } = useUnitScope();

  const [competenciaId, setCompetenciaId] = useState<string>(search.competenciaId || "");
  const [unidadeId, setUnidadeId] = useState<string>(search.unidadeId || "");

  // Sincroniza unidadeId com a padrão do escopo
  useEffect(() => {
    if (!unidadeId && unidadePadraoId) {
      setUnidadeId(unidadePadraoId);
    }
  }, [unidadePadraoId, unidadeId]);



  const [busca, setBusca] = useState("");
  const [cargoFilter, setCargoFilter] = useState<string>("todos");
  const [funcaoFilter, setFuncaoFilter] = useState<string>("todos");
  const [setorFilter, setSetorFilter] = useState<string[]>(
    search.setorId ? [search.setorId] : [],
  );
  const [situacaoFilter, setSituacaoFilter] = useState<SituacaoFilterValue>("todas");
  const [pendFilter, setPendFilter] = useState<
    "todos" | "sem_conta" | "sem_cargo" | "sem_lotacao" | "sem_matricula" | "sem_cpf"
  >("todos");
  const [dossieProf, setDossieProf] = useState<ProfConferencia | null>(null);
  const [dossieOpen, setDossieOpen] = useState(false);

  const { data: cargosOpts } = useQuery({
    queryKey: ["cargos-filter"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("cargos")
        .select("id, nome")
        .is("deleted_at", null)
        
        .order("nome");
      return data ?? [];
    },
  });
  const { data: funcoesOpts } = useQuery({
    queryKey: ["funcoes-filter"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("funcoes")
        .select("id, nome")
        .is("deleted_at", null)
        
        .order("nome");
      return data ?? [];
    },
  });
  const isGlobalView = unidadeId === ALL_UNITS && isGlobal;

  const { data: setoresOpts } = useQuery({
    queryKey: ["setores-filter", unidadeId],
    staleTime: 5 * 60_000,
    enabled: !!unidadeId && !isGlobalView,
    queryFn: async () => {
      const { data } = await supabase
        .from("setores")
        .select("id, nome")
        .eq("unidade_id", unidadeId)
        .eq("status", "ativa")
        .is("deleted_at", null)
        .order("nome");
      return data ?? [];
    },
  });
  const { data: statusSetoresRaw } = useQuery({
    queryKey: ["frequencias-setores-status", "contratados", competenciaId, unidadeId, (setoresOpts ?? []).map((s: any) => s.id).join(",")],
    enabled: !!competenciaId && !!unidadeId && !isGlobalView && (setoresOpts?.length ?? 0) > 0,
    staleTime: 15_000,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data: cu, error: cuErr } = await supabase
        .from("competencia_unidades")
        .select("id")
        .eq("competencia_id", competenciaId)
        .eq("unidade_id", unidadeId)
        .is("deleted_at", null)
        .maybeSingle();
      if (cuErr) throw new Error(cuErr.message);

      const setores = setoresOpts ?? [];
      if (!setores.length) return [];
      if (!cu?.id) return setores.map((s: any) => ({ id: String(s.id), nome: s.nome, status: "rascunho", temFolha: false }));

      const { data: folhasSetoriais, error: folhasErr } = await supabase
        .from("frequencias")
        .select("setor_id, status")
        .eq("competencia_unidade_id", cu.id)
        .eq("tipo", "contratados")
        .in("setor_id", setores.map((s: any) => String(s.id)))
        .is("deleted_at", null);
      if (folhasErr) throw new Error(folhasErr.message);

      const statusPorSetor = new Map(
        (folhasSetoriais ?? []).map((f: any) => [String(f.setor_id), String(f.status ?? "rascunho").toLowerCase()]),
      );
      return setores.map((s: any) => ({
        id: String(s.id),
        nome: String(s.nome ?? "Setor sem nome"),
        status: statusPorSetor.get(String(s.id)) ?? "rascunho",
        temFolha: statusPorSetor.has(String(s.id)),
      }));
    },
  });

  // Preserva somente setores ativos da unidade corrente; limpa também IDs órfãos da URL.
  useEffect(() => {
    if (!unidadeId || isGlobalView || !setoresOpts) return;
    const idsValidos = new Set(setoresOpts.map((s: any) => String(s.id)));
    const setorDaUrlValido = !!search.setorId
      && search.unidadeId === unidadeId
      && idsValidos.has(search.setorId);
    setSetorFilter((atual) => {
      const desejados = search.setorId && search.unidadeId === unidadeId
        ? (setorDaUrlValido ? [search.setorId] : [])
        : atual.filter((id) => idsValidos.has(id));
      return atual.length === desejados.length && atual.every((id, ix) => id === desejados[ix])
        ? atual : desejados;
    });
    if (search.setorId && !setorDaUrlValido) {
      void navigate({ search: (prev) => ({ ...prev, setorId: undefined }), replace: true });
    }
  }, [unidadeId, isGlobalView, setoresOpts, search.setorId, search.unidadeId, navigate]);

  const setorFilterValido = useMemo(
    () => setorFilter.filter((id) => setoresOpts?.some((s: any) => String(s.id) === id)),
    [setorFilter, setoresOpts],
  );

  // Competências
  const { data: competencias } = useQuery({
    queryKey: ["comps-contratados"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("competencias")
        .select("id, ano, mes, status, prazo_envio")
        .is("deleted_at", null)
        .order("ano", { ascending: false })
        .order("mes", { ascending: false });
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!competenciaId && compAtiva?.id) setCompetenciaId(compAtiva.id);
    else if (!competenciaId && competencias?.length) setCompetenciaId(competencias[0].id);
  }, [compAtiva, competencias, competenciaId]);

  const compSel = competencias?.find((c) => c.id === competenciaId);
  const compFechada = compSel?.status === "encerrada" || compSel?.status === "arquivada";

  // Unidades visíveis - Prioriza o que vem do contexto do usuário
  const isGestor = useMemo(() => 
    !!me?.is_master || !!me?.acesso_todas_unidades, 
    [me]
  );

  const { data: unidades } = useQuery({
    queryKey: ["unidades-contratados-lista", me?.id],
    enabled: !!me,
    queryFn: async () => {
      const { data } = await supabase
        .from("unidades")
        .select("id, nome, sigla, tipo_unidade")
        .is("deleted_at", null)
        .order("nome");
      return data ?? [];
    },
  });

  const unidadesVisiveis = useMemo(() => {
    if (!me || !unidades) return [];
    if (isGlobal) return unidades;
    
    // Para Diretores, filtra as unidades globais baseando-se no array de unidades do contexto
    const permitidas = new Set(unidadesPermitidas || []);
    return unidades.filter(u => permitidas.has(u.id));
  }, [me, unidades, isGlobal, unidadesPermitidas]);

  useEffect(() => {
    // Se unidadeId está vazio, tenta a padrão do escopo
    if (!unidadeId && unidadePadraoId) {
      setUnidadeId(unidadePadraoId);
    } 
    // Se ainda vazio e temos unidades visíveis, pega a primeira
    else if (!unidadeId && unidadesVisiveis.length > 0) {
      setUnidadeId(unidadesVisiveis[0].id);
    }
  }, [unidadesVisiveis, unidadeId, unidadePadraoId]);


  const unidadeSel = useMemo(() => 
    unidadesVisiveis.find((u: any) => u.id === unidadeId),
    [unidadesVisiveis, unidadeId]
  );

  // Folha
  const carregar = useServerFn(listarFolhaContratados);
  const carregarConsolidado = useServerFn(listarConsolidadoContratados);
  const { data: folha, isFetching } = useQuery({
    queryKey: isGlobalView
      ? ["folha-contratados-consolidado", competenciaId]
      : ["folha-contratados", competenciaId, unidadeId, (setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0)) ? setorFilterValido : "all"],
    enabled: !!competenciaId && !!unidadeId && (isGlobalView || !!setoresOpts),
    queryFn: () =>
      isGlobalView
        ? carregarConsolidado({ data: { competencia_id: competenciaId } })
        : carregar({ data: { competencia_id: competenciaId, unidade_id: unidadeId, setor_id: (setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0)) ? setorFilterValido : undefined } }),
  });

  const escopoResumo = useMemo(() => {
    const filtroParcial =
      setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0);
    if (!filtroParcial) return { modo: "geral" as const, setorId: null as string | null };
    if (setorFilter.length === 1) {
      return { modo: "setor" as const, setorId: setorFilter[0] };
    }
    // Com múltiplos setores parciais não existe uma única frequência física que
    // represente todo o filtro; nesse caso o status vem das próprias linhas.
    return { modo: "multiplo" as const, setorId: null as string | null };
  }, [setorFilter, setoresOpts?.length]);

  // Exportação PDF / Excel — só liberadas quando toda a folha estiver aprovada.
  const { data: summary } = useQuery({
    queryKey: [
      "frequencia-resumo",
      competenciaId,
      unidadeId,
      "contratados",
      escopoResumo.modo,
      escopoResumo.setorId ?? "sem-setor",
    ],
    enabled:
      !!competenciaId &&
      !!unidadeId &&
      !isGlobalView &&
      escopoResumo.modo !== "multiplo",
    queryFn: async () => {
      let q = supabase
        .from("frequencias")
        .select("id, status, setor_id, competencia_unidades!inner(competencia_id, unidade_id)")
        .eq("tipo", "contratados")
        .eq("competencia_unidades.competencia_id", competenciaId)
        .is("deleted_at", null);

      if (unidadeId !== "__all__" && unidadeId) {
        q = q.eq("competencia_unidades.unidade_id", unidadeId);
      }

      if (escopoResumo.modo === "setor" && escopoResumo.setorId) {
        q = q.eq("setor_id", escopoResumo.setorId);
      } else {
        q = q.is("setor_id", null);
      }

      const { data, error } = await q.maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const frequenciaId = summary?.id;
  useFrequencyRealtime({
    competenciaId,
    unidadeId: isGlobalView ? undefined : unidadeId,
    frequenciaId,
  });

  const folhaStatusUnificado = useMemo(() => {
    // Se temos um resumo sincronizado no banco, ele é a fonte da verdade para o status global
    if (summary?.status) return summary.status;
    
    if (!folha?.length) return "rascunho";
    const statuses = new Set(
      folha.map((it: any) => String(it.linha?.status ?? "rascunho").toLowerCase()),
    );

    if (statuses.has("arquivada")) return "arquivada";
    if (statuses.has("aprovadas")) return "aprovadas";
    if (statuses.has("rejeitada")) return "rejeitada";
    if (statuses.has("devolvida")) return "devolvida";
    if (statuses.has("com_pendencias")) return "com_pendencias";
    if (statuses.has("em_analise")) return "em_analise";
    if (statuses.has("enviada")) return "enviada";
    if (statuses.size === 1 && statuses.has("aprovada")) return "aprovada";
    
    return "rascunho";
  }, [folha, summary]);

  // Carrega última justificativa se devolvida
  const { data: ultimaAcao } = useQuery({
    queryKey: [
      "frequencia-ultima-acao",
      competenciaId,
      unidadeId,
      "contratados",
      escopoResumo.modo,
      escopoResumo.setorId ?? "sem-setor",
    ],
    enabled:
      !!competenciaId && !!unidadeId && !isGlobalView && folhaStatusUnificado === "devolvida",
    queryFn: async () => {
      let freqQuery = supabase
        .from("frequencias")
        .select("id, competencia_unidades!inner(competencia_id, unidade_id)")
        .eq("tipo", "contratados")
        .eq("competencia_unidades.competencia_id", competenciaId)
        .eq("competencia_unidades.unidade_id", unidadeId);

      if (escopoResumo.modo === "setor" && escopoResumo.setorId) {
        freqQuery = freqQuery.eq("setor_id", escopoResumo.setorId);
      } else {
        freqQuery = freqQuery.is("setor_id", null);
      }

      const { data: res } = await freqQuery.maybeSingle();

      if (!res?.id) return null;

      const { data } = await supabase
        .from("frequencia_aprovacoes")
        .select("observacoes, executado_por, created_at")
        .eq("frequencia_id", res.id)
        .eq("status_novo", "devolvida")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data;
    },
  });

  // Estado local editável
  const [linhas, setLinhas] = useState<Record<string, LinhaState>>({});
  useEffect(() => {
    if (!folha) return;
    setLinhas((prev) => {
      const next: Record<string, LinhaState> = {};
      for (const item of folha) {
        const l = item.linha;
        const anterior = prev[item.profissional.id];
        // Nunca sobrescreve valores digitados e ainda não salvos (refetch/realtime).
        if (anterior?._dirty) {
          next[item.profissional.id] = anterior;
          continue;
        }
        next[item.profissional.id] = {
          profissional_id: item.profissional.id,
          status: (l?.status as StatusFreq) ?? "rascunho",
          _persistida: !!l,
          dias_trabalhados: String(l?.dias_trabalhados ?? "0"),
          dias_falta: String(l?.dias_falta ?? "0"),
          atestado: String(l?.atestado ?? "0"),
          he_50: String(l?.he_50 ?? "0"),
          he_100: String(l?.he_100 ?? "0"),
          adn: String(l?.adn ?? "0"),
          plantoes: String(l?.plantoes ?? "0"),
          sobreaviso: String(l?.sobreaviso ?? "0"),
          incentivo: String(l?.incentivo ?? "0"),
          observacoes: l?.observacoes ?? "",
        };
      }
      return next;
    });
  }, [folha]);

  const consolidacaoSetorial = useMemo(() => {
    const total = (setoresOpts ?? []).length;
    const geral = !isGlobalView && (setorFilter.length === 0 || (total > 0 && setorFilter.length === total));
    const parcialInvalida = !isGlobalView && total > 0 && setorFilter.length > 1 && setorFilter.length < total;
    const carregado = statusSetoresRaw !== undefined;
    const setores = statusSetoresRaw ?? [];
    const concluidos = setores.filter((s: any) =>
      (STATUS_SETOR_ENVIO_CONCLUIDO as readonly string[]).includes(String(s.status ?? "").toLowerCase()),
    ).length;
    const pendentes = setores.filter((s: any) =>
      (STATUS_SETOR_ENVIO_PENDENTE as readonly string[]).includes(String(s.status ?? "").toLowerCase()),
    ).length;
    const todosEnviados = geral && total > 0 && carregado && concluidos === total;
    const parcial = geral && total > 0 && carregado && concluidos > 0 && concluidos < total;
    // O cabeçalho Geral é a fonte oficial do fluxo de aprovação.
    // A consolidação de setores só complementa a visualização enquanto a Geral
    // ainda está em rascunho; nunca rebaixa uma Geral aprovada para "enviada".
    const status = resolverStatusUnidadeContratados({
      statusGeral: String(folhaStatusUnificado ?? "rascunho"),
      visaoGeral: geral,
      setoresCarregados: carregado,
      statusSetores: setores.map((s: any) => String(s.status ?? "rascunho")),
    });
    return {
      ativo: geral,
      temSetores: total > 0,
      carregado,
      total,
      concluidos,
      pendentes,
      todosEnviados,
      parcial,
      parcialInvalida,
      status,
      setoresEnvio: geral ? setores.map((s: any) => ({
        ...s,
        jaEnviado: (STATUS_SETOR_ENVIO_CONCLUIDO as readonly string[]).includes(String(s.status ?? "").toLowerCase()),
      })) : [],
    };
  }, [setoresOpts, statusSetoresRaw, isGlobalView, setorFilter, folhaStatusUnificado]);

  const isMaster = !!me?.is_master;
  const perfilCodigo = me?.perfil_codigo || "";
  const masterEdicaoAprovada = masterPodeEditarAprovada(isMaster, perfilCodigo);
  const isDiretor = perfilCodigo === "DIRETOR_UNIDADE" || isMaster;
  const prazoGeralBloqueado = bloqueadoPorPrazo({
    prazo: (compSel as any)?.prazo_envio,
    perfilCodigo,
    isMaster,
  });
  const setorRetornado = (setorId?: string | null) => setorId
    ? emRetificacao(statusSetoresRaw?.find(s => s.id === setorId)?.status)
    : emRetificacao(summary?.status);
  const setoresSelecionados = setorFilter.length ? setorFilter : (setoresOpts ?? []).map(s => String(s.id));
  const retificacaoLiberada = prazoGeralBloqueado && !isGlobalView && !compFechada &&
    perfilCodigo === "DIRETOR_UNIDADE" && (
      setoresSelecionados.some(id => setorRetornado(id)) ||
      (setorFilter.length === 0 || setorFilter.length === (setoresOpts?.length ?? 0)) && emRetificacao(summary?.status)
    );
  const prazoBloqueado = prazoGeralBloqueado && !retificacaoLiberada;
  // A exceção Master não modifica o bloqueio de envio nem o de visão consolidada.
  const folhaSomenteLeitura = ["aprovada", "aprovadas", "arquivada"].includes(
    String(folhaStatusUnificado ?? "").toLowerCase(),
  );
  const canEdit =
    !isGlobalView &&
    !prazoBloqueado &&
    !compFechada &&
    (!folhaSomenteLeitura || (masterEdicaoAprovada && statusAprovado(folhaStatusUnificado))) &&
    has("frequencia.editar");

  function readonlyLinha(l: LinhaState | undefined, setorId?: string | null) {
    if (!l || !canEdit) return true;
    const statusLinha = String(l.status ?? "").toLowerCase();
    const setor = setorId ? statusSetoresRaw?.find(item => item.id === setorId) : undefined;
    const statusSetor = setor?.temFolha ? setor.status : undefined;
    if (folhaSomenteLeitura || statusAprovado(statusLinha) || statusArquivado(statusLinha) || (masterEdicaoAprovada && (statusAprovado(statusSetor) || statusArquivado(statusSetor)))) {
      return !linhaAprovadaEditavel(masterEdicaoAprovada, !!l._persistida, statusLinha, statusSetor ?? folhaStatusUnificado, folhaStatusUnificado);
    }
    if (prazoGeralBloqueado) return !(retificacaoLiberada && setorRetornado(setorId));
    if (isMaster || perfilCodigo === "GESTOR") return false;
    return !(statusLinha === "rascunho" || statusLinha === "rejeitada" || statusLinha === "devolvida");
  }

  const salvarFn = useServerFn(salvarFolhaContratados);
  const enviarFn = useServerFn(enviarFolhaContratados);

  // ---------- Autosalvamento em segundo plano ----------
  const setorUnico = useMemo(
    () =>
      setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0)
        ? setorFilter[0]
        : undefined,
    [setorFilter, setoresOpts],
  );

  const linhasRef = useRef<Record<string, LinhaState>>({});
  linhasRef.current = linhas;

  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;

  const autosaveRun = useCallback(async () => {
    if (!canEditRef.current || !competenciaId || !unidadeId) return false;
    const pendentes = Object.values(linhasRef.current).filter((l) => l._dirty);
    if (!pendentes.length) return false;

    const list = pendentes.map(mapLinhaPayloadContratados);
    const snapshot = new Map<string, string>(
      list.map((p: any) => [p.profissional_id as string, JSON.stringify(p)]),
    );

    let processadas = 0;
    if (retificacaoLiberada || (setorFilter.length > 1 && setorFilter.length !== (setoresOpts?.length ?? 0))) {
      const setorPorProfissional = new Map(
        ((folha ?? []) as any[]).map((it) => [
          it.profissional.id as string,
          (it.profissional.setor_id ?? null) as string | null,
        ]),
      );
      const lotes = new Map<string | undefined, any[]>();
      for (const linha of list) {
        const setor = setorPorProfissional.get(linha.profissional_id) ?? undefined;
        const lote = lotes.get(setor) ?? [];
        lote.push(linha);
        lotes.set(setor, lote);
      }

      for (const [setorId, linhasLote] of lotes) {
        const result = await salvarFn({
          data: {
            competencia_id: competenciaId,
            unidade_id: unidadeId,
            setor_id: setorId,
            linhas: linhasLote,
          },
        });
        if (!result?.ok || result.processadas !== linhasLote.length) return false;
        processadas += result.processadas;
      }
    } else {
      const result = await salvarFn({
        data: {
          competencia_id: competenciaId,
          unidade_id: unidadeId,
          setor_id: setorUnico,
          linhas: list,
        },
      });
      if (!result?.ok || result.processadas !== list.length) return false;
      processadas = result.processadas;
    }
    if (processadas !== list.length) return false;

    // Limpa o "sujo" apenas das linhas cujo conteúdo não mudou durante o envio.
    setLinhas((prev) => {
      const next: Record<string, LinhaState> = { ...prev };
      for (const [pid, serial] of snapshot) {
        const atual = next[pid];
        if (!atual) continue;
        if (JSON.stringify(mapLinhaPayloadContratados(atual)) === serial) {
          next[pid] = { ...atual, _dirty: false };
        }
      }
      return next;
    });

    // A resposta bem-sucedida de salvarFn confirma a gravação das linhas no banco.
    // Atualizar os caches ativos em segundo plano evita segurar o indicador "Salvo"
    // esperando uma nova leitura de toda a folha; edições mais recentes continuam protegidas
    // pelo snapshot e pelo flag _dirty.
    void Promise.all([
      qc.invalidateQueries({
        queryKey: ["folha-contratados", competenciaId, unidadeId],
        refetchType: "active",
      }),
      qc.invalidateQueries({
        queryKey: ["frequencia-resumo", competenciaId, unidadeId],
        refetchType: "active",
      }),
    ]).catch((error) => {
      console.error("[autosave contratados] Falha ao atualizar consultas após gravação confirmada:", error);
    });
    return true;
  }, [competenciaId, unidadeId, setorUnico, setorFilter, setoresOpts?.length, folha, salvarFn, qc, retificacaoLiberada]);

  const autosave = useAutosaveFolha({
    enabled: canEdit,
    run: autosaveRun,
    delay: 300,
    onError: (error) =>
      toast.error(
        error instanceof Error
          ? `Falha no autosalvamento: ${error.message}`
          : "Falha no autosalvamento. As alterações continuam pendentes.",
      ),
  });
  const autosaveRef = useRef(autosave);
  autosaveRef.current = autosave;

  const contingencia = useFolhaContingencia({
    contexto: { usuarioId: me?.id ?? "", tipo: "contratados", competenciaId, unidadeId,
      setores: setorFilter.length === (setoresOpts?.length ?? 0) ? [] : setorFilter },
    enabled: canEdit,
    ready: !!folha && !isFetching && !isGlobalView,
    linhas,
    editavel: (id) => {
      const item = folha?.find(it => it.profissional.id === id);
      return !!item && !readonlyLinha(linhas[id], item.profissional.setor_id);
    },
    aplicar: (next) => {
      linhasRef.current = next;
      setLinhas(next);
      autosaveRef.current.schedule();
    },
  });

  const temAlteracoesPendentes = useCallback(
    () =>
      Object.values(linhasRef.current).some((l) => l._dirty) ||
      autosaveRef.current.hasPending(),
    [],
  );

  useBlocker({
    shouldBlockFn: async () => {
      if (!temAlteracoesPendentes()) return false;
      const ok = await autosaveRef.current.flush();
      if (ok) return false;
      return !window.confirm(
        "Não foi possível confirmar o salvamento das alterações. Deseja sair mesmo assim?",
      );
    },
    enableBeforeUnload: () => temAlteracoesPendentes(),
  });

  useEffect(() => () => {
    if (temAlteracoesPendentes()) void autosaveRef.current.flush();
  }, [temAlteracoesPendentes]);

  const trocarContextoComFlush = useCallback(
    async (aplicar: () => void) => {
      if (!temAlteracoesPendentes()) {
        aplicar();
        return;
      }
      const ok = await autosaveRef.current.flush();
      if (ok) {
        aplicar();
        return;
      }
      const sairMesmoAssim = window.confirm(
        "Não foi possível salvar todas as alterações. Deseja trocar mesmo assim? Os valores não confirmados podem ser perdidos.",
      );
      if (sairMesmoAssim) {
        autosaveRef.current.discardPending();
        aplicar();
      }
    },
    [temAlteracoesPendentes],
  );

  const updateCampo = useCallback((pid: string, campo: keyof LinhaState, valor: number | string) => {
    const cur = linhasRef.current[pid];
    if (!cur) return;
    const next = { ...linhasRef.current, [pid]: { ...cur, [campo]: valor, _dirty: true } };
    contingencia.checkpoint(linhasRef.current, next);
    linhasRef.current = next;
    setLinhas(next);

    // Autosalve: campos numéricos chegam aqui no onBlur (grava na hora);
    // texto livre usa debounce enquanto o usuário digita.
    if (campo === "observacoes") autosaveRef.current.schedule();
    else void autosaveRef.current.saveNow();
  }, [contingencia.checkpoint]);

  const mSalvar = useMutation({
    mutationFn: async () => {
      if (offlineGuard()) throw new Error("Offline");

      const temDirty = Object.values(linhasRef.current).some((l) => l._dirty);
      if (!temDirty && !autosaveRef.current.hasPending()) {
        return { ok: true, sem_alteracoes: true };
      }

      // O botão manual usa a MESMA fila serial e a mesma proteção por snapshot
      // do autosave. Assim não há duas escritas concorrentes e uma resposta
      // antiga nunca limpa uma edição feita enquanto o servidor respondia.
      const ok = await autosaveRef.current.flush();
      if (!ok) {
        throw new Error("Não foi possível confirmar o salvamento no servidor.");
      }
      return { ok: true, sem_alteracoes: false };
    },
    onSuccess: (r: any) => {
      if (r?.sem_alteracoes) toast.info("Nenhuma alteração para salvar.");
      else toast.success("Alterações salvas com sucesso!");
      // O autosaveRun já limpa somente o snapshot realmente confirmado e
      // também sincroniza a query da folha. Não limpamos _dirty em massa aqui.
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao salvar."),
  });

  const mEnviar = useMutation({
    mutationFn: async () => {
      if (offlineGuard()) throw new Error("Offline");

      if (temAlteracoesPendentes()) {
        const ok = await autosaveRef.current.flush();
        if (!ok) {
          throw new Error("Existem alterações que ainda não foram confirmadas. A folha não foi enviada.");
        }
      }

      const sId = (setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0))
        ? setorFilter[0]
        : undefined;
      return enviarFn({ data: { competencia_id: competenciaId, unidade_id: unidadeId, setor_id: sId } });
    },
    onSuccess: (r: any) => {
      toast.success(`Enviado para aprovação (${r?.enviadas ?? 0} linhas).`);
      setEnviarAberto(false);
      qc.invalidateQueries({ queryKey: ["folha-contratados", competenciaId, unidadeId] });
      qc.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId, "contratados"] });
      qc.invalidateQueries({ queryKey: ["frequencias-setores-status", "contratados", competenciaId, unidadeId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao enviar."),
  });

  // Exportação PDF / Excel — só liberadas quando toda a folha estiver aprovada.
  
  const folhaAprovada = folhaStatusUnificado === "aprovada";
  const podeEnviar = useMemo(() => {
    if (isGlobalView || !folha?.length || prazoBloqueado || compFechada || folhaSomenteLeitura) return false;
    if (!(isDiretor || isMaster || perfilCodigo === "GESTOR") || !has("frequencia.enviar")) return false;
    if (consolidacaoSetorial.parcialInvalida) return false;
    if (retificacaoLiberada) return true;
    if (consolidacaoSetorial.ativo && consolidacaoSetorial.temSetores) {
      return consolidacaoSetorial.carregado && !consolidacaoSetorial.todosEnviados && consolidacaoSetorial.pendentes > 0;
    }
    if (["em_analise", "enviada", "aprovada"].includes(String(folhaStatusUnificado).toLowerCase())) return false;
    return folha.some((it: any) =>
      !it.linha || ["rascunho", "com_pendencias", "devolvida", "rejeitada"].includes(String(it.linha.status ?? "").toLowerCase())
    );
  }, [folha, folhaStatusUnificado, isGlobalView, prazoBloqueado, consolidacaoSetorial, isDiretor, isMaster, perfilCodigo, compFechada, folhaSomenteLeitura, retificacaoLiberada]);

  const unidadeNomeExport = isGlobalView
    ? "TODAS AS UNIDADES"
    : unidadeSel
      ? `${unidadeSel.sigla ? unidadeSel.sigla + " — " : ""}${unidadeSel.nome}`
      : "";

  function mapExportItens(): ItemContratado[] {
    // Respeita os filtros aplicados na tela (competência já vem embutida
    // na consulta; cargo/função/setor/situação/busca são aplicados em
    // `filtradas` + `linhasFinais`). Assim, o PDF/Excel exportam somente
    // as linhas visíveis atualmente na tabela.
    const visiveis = linhasFinais.map((x) => ({ ...x.it, conf: x.conf }));
    return visiveis.map((it: any) => {
      // Mescla o que está digitado na tela (mesmo ainda não salvo) sobre o
      // registro persistido, para o PDF/Excel refletirem exatamente a grade.
      const editada = linhas[it.profissional.id];
      const linha = editada
        ? { ...(it.linha ?? {}), ...editada, status: editada.status ?? it.linha?.status ?? "rascunho" }
        : it.linha;
      const override = overrideSituacaoFolha(it.conf ?? it.profissional);
      return {
        lotacao: dadosLotacaoExportacao(it.profissional, it.linha, unidadesVisiveis, isGlobalView ? null : unidadeId, it.conf),
        profissional: {
          matricula: it.profissional.matricula,
          nome: it.profissional.nome,
          cpf: it.profissional.cpf ?? null,
          cargo: it.profissional.cargo,
          setor: it.profissional.setor,
          banco: it.profissional.banco,
          agencia: it.profissional.agencia,
          conta_corrente: it.profissional.conta_corrente,
        },
        linha: aplicarOverrideSituacao(linha as any, override, ["dias_trabalhados"]),
      };
    });
  }

  async function handleExportarExcel() {
    if (!compSel) return;
    try {
      const { gerarExcelFolhaContratados } = await import("@/lib/excel-folha-contratados");
      await gerarExcelFolhaContratados({
        competencia: { mes: compSel.mes as number, ano: compSel.ano as number },
        unidadeNome: unidadeNomeExport,
        itens: mapExportItens(),
      });
    } catch (e: any) {
      if (
        notificarModuloDesatualizado(e, {
          beforeReload: async () => {
            if (!temAlteracoesPendentes()) return true;
            return await autosaveRef.current.flush();
          },
        })
      ) {
        return;
      }
      toast.error(e?.message ?? "Falha ao gerar Excel.");
    }
  }

  async function handleExportarPdf() {
    if (!compSel) return;
    try {
      const { gerarFolhaContratadosOficial } = await import("@/lib/pdf-folha-contratados-oficial");
      await gerarFolhaContratadosOficial({
        competencia: { mes: compSel.mes as number, ano: compSel.ano as number },
        unidadeNome: unidadeNomeExport,
        itens: mapExportItens(),
        emitidoPor: me?.nome_completo ?? me?.email ?? "—",
        unidadeId: unidadeSel?.id ?? null,
        secretariaId: me?.secretaria_id ?? null,
      });
    } catch (e: any) {
      if (
        notificarModuloDesatualizado(e, {
          beforeReload: async () => {
            if (!temAlteracoesPendentes()) return true;
            return await autosaveRef.current.flush();
          },
        })
      ) {
        return;
      }
      toast.error(e?.message ?? "Falha ao gerar PDF.");
    }
  }

  async function handleExportarPdfModeloCer() {
    if (!compSel) return;
    try {
      const { gerarFolhaContratadosModeloCer } =
        await import("@/lib/pdf-folha-contratados-modelo-cer");
      await gerarFolhaContratadosModeloCer({
        competencia: { mes: compSel.mes as number, ano: compSel.ano as number },
        unidadeNome: unidadeNomeExport,
        itens: mapExportItens(),
        emitidoPor: me?.nome_completo ?? me?.email ?? "—",
        unidadeId: unidadeSel?.id ?? null,
        secretariaId: me?.secretaria_id ?? null,
      });
    } catch (e: any) {
      if (
        notificarModuloDesatualizado(e, {
          beforeReload: async () => {
            if (!temAlteracoesPendentes()) return true;
            return await autosaveRef.current.flush();
          },
        })
      ) {
        return;
      }
      toast.error(e?.message ?? "Falha ao gerar PDF (Modelo Gestão-SMS).");
    }
  }

  async function handleExportarExcelModeloCer() {
    if (!compSel) return;
    try {
      const { gerarExcelFolhaContratadosModeloCer } =
        await import("@/lib/excel-folha-contratados-modelo-cer");
      await gerarExcelFolhaContratadosModeloCer({
        competencia: { mes: compSel.mes as number, ano: compSel.ano as number },
        unidadeNome: unidadeNomeExport,
        itens: mapExportItens(),
      });
    } catch (e: any) {
      if (
        notificarModuloDesatualizado(e, {
          beforeReload: async () => {
            if (!temAlteracoesPendentes()) return true;
            return await autosaveRef.current.flush();
          },
        })
      ) {
        return;
      }
      toast.error(e?.message ?? "Falha ao gerar Excel (Modelo Gestão-SMS).");
    }
  }

  const filtradas = useMemo(() => {
    if (!folha) return [];
    const q = busca.trim().toLowerCase();
    return folha.filter((it: any) => {
      const p = it.profissional;
      if (cargoFilter !== "todos" && p.cargo_id !== cargoFilter) return false;
      if (funcaoFilter !== "todos" && p.funcao_id !== funcaoFilter) return false;
      if (setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0) && !setorFilter.includes(p.setor_id || "")) return false;
      if (pendFilter !== "todos") {
        const semConta = !p.banco || !p.agencia || !p.conta_corrente;
        if (pendFilter === "sem_conta" && !semConta) return false;
        if (pendFilter === "sem_cargo" && p.cargo) return false;
        if (pendFilter === "sem_lotacao" && p.setor) return false;
        if (pendFilter === "sem_matricula" && p.matricula) return false;
        if (pendFilter === "sem_cpf" && p.cpf) return false;
      }
      if (!q) return true;
      return (
        p.nome.toLowerCase().includes(q) ||
        (p.matricula ?? "").toLowerCase().includes(q) ||
        (p.cpf ?? "").toLowerCase().includes(q) ||
        (p.cargo ?? "").toLowerCase().includes(q)
      );
    });
  }, [folha, busca, cargoFilter, funcaoFilter, setorFilter, pendFilter]);

  const idsPagina = useMemo(
    () => filtradas.map((it: any) => it.profissional.id as string),
    [filtradas],
  );
  const { data: confMap } = useConferenciaProfissionais(idsPagina);

  const linhasConferencia = useMemo(
    () =>
      filtradas.map((it: any) => {
        const base: ProfConferencia = {
          id: it.profissional.id,
          nome: it.profissional.nome,
          matricula: it.profissional.matricula ?? null,
          cpf: it.profissional.cpf ?? null,
          cargo: it.profissional.cargo ?? null,
          setor: it.profissional.setor ?? null,
          banco: it.profissional.banco ?? null,
          agencia: it.profissional.agencia ?? null,
          conta_corrente: it.profissional.conta_corrente ?? null,
          cargo_id: it.profissional.cargo_id ?? null,
          funcao_id: it.profissional.funcao_id ?? null,
          setor_id: it.profissional.setor_id ?? null,
          vinculo: "Contratado",
          ...(it.profissional.unidade_nome
            ? {
                unidade_nome: it.profissional.unidade_nome,
                unidade_sigla: it.profissional.unidade_sigla ?? null,
              }
            : {}),
        } as ProfConferencia;
        return { it, conf: mergeConferencia(base, confMap) };
      }),
    [filtradas, confMap],
  );

  const profissionaisSemDias = useMemo(() => {
    const diasZeradosOuVazios = (valor: unknown) => {
      if (valor == null || String(valor).trim() === "") return true;
      return Number(String(valor).trim().replace(",", ".")) === 0;
    };
    const temLancamento = (valor: unknown) => {
      if (valor == null || String(valor).trim() === "") return false;
      const numero = Number(String(valor).trim().replace(",", "."));
      return Number.isFinite(numero) && numero > 0;
    };

    return ((folha ?? []) as any[]).flatMap((item: any) => {
      const profissional = item.profissional;
      const linha = linhas[profissional.id] ?? item.linha ?? {};
      const situacao = derivarSituacao(mergeConferencia({
        id: profissional.id,
        status: profissional.status ?? null,
        situacao_funcional: profissional.situacao_funcional ?? null,
      } as ProfConferencia, confMap));
      if (
        !diasZeradosOuVazios(linha.dias_trabalhados) ||
        temLancamento(linha.atestado) ||
        temLancamento(linha.dias_falta) ||
        situacao !== "ativo"
      ) {
        return [];
      }
      return [{
        id: profissional.id,
        nome: profissional.nome ?? "Profissional sem nome",
        cargo: profissional.cargo ?? undefined,
        setor: profissional.setor ?? undefined,
      }];
    });
  }, [folha, linhas, confMap]);

  const linhasFinais = useMemo(
    () =>
      situacaoFilter === "todas"
        ? linhasConferencia
        : linhasConferencia.filter((x) => derivarSituacao(x.conf) === situacaoFilter),
    [linhasConferencia, situacaoFilter],
  );

  // Lotação = nome da unidade selecionada, exceto quando a unidade for do
  // tipo UBS ("Atenção Básica") — nesse caso mostramos o setor do
  // profissional. Regra pedida pela SMS: só a Atenção Básica é
  // gerenciada por setor; nas demais a lotação é a própria unidade.
  const tipoUnidade = String((unidadeSel as any)?.tipo_unidade ?? "").toUpperCase();
  const isAtencaoBasica =
    tipoUnidade === "UBS" || tipoUnidade.includes("ATEN"); /* ATENÇÃO BÁSICA / ATENCAO BASICA */
  const lotacaoDe = (conf: ProfConferencia): { label: string; full: string } | null => {
    // Visão consolidada: a lotação é a unidade do próprio profissional.
    if (isGlobalView) {
      const uNome = (conf as any).unidade_nome ?? conf.setor ?? null;
      if (!uNome) return null;
      const uSigla = (conf as any).unidade_sigla ?? null;
      return { label: uSigla || uNome, full: uNome };
    }
    if (isAtencaoBasica) {
      const full = conf.setor ?? null;
      if (full) {
        const sigla = (conf as any).setor_sigla ?? null;
        return { label: sigla || full, full };
      }
      // Sem setor vinculado: cai para o nome da unidade (regra SMS).
      const uNome = (unidadeSel as any)?.nome ?? null;
      if (!uNome) return null;
      const uSigla = (unidadeSel as any)?.sigla ?? null;
      return { label: uSigla || uNome, full: uNome };
    }
    const uNome = (unidadeSel as any)?.nome ?? conf.setor ?? null;
    if (!uNome) return null;
    const uSigla = (unidadeSel as any)?.sigla ?? null;
    return { label: uSigla || uNome, full: uNome };
  };

  const rowsConf = useMemo(() => linhasConferencia.map((x) => x.conf), [linhasConferencia]);

  const openDossie = useCallback((p: ProfConferencia) => {
    setDossieProf(p);
    setDossieOpen(true);
  }, []);

  const canView = has("frequencia.visualizar");

  /* ------- ERP grid derivados de UI ------- */

  const colKeysAll = useMemo(() => [...CAMPOS_NUM] as string[], []);
  const rowIdsAll = useMemo(
    () => linhasFinais.map((x: any) => x.it.profissional.id as string),
    [linhasFinais],
  );
  // 3 (Nº/Matrícula/Nome) + CPF + Cargo + Lotação
  // + CAMPOS_NUM (Dias, Faltas, ATT, HE50, HE100, ADN, Plantões, Sobreavisos, Incentivo)
  // + Conta + Observações + Status
  const colCount = 3 + 3 + CAMPOS_NUM.length + 3;

  const totCampo = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const k of colKeysAll) acc[k] = 0;
    for (const { it } of linhasFinais) {
      const l = linhas[it.profissional.id];
      if (!l) continue;
      for (const k of colKeysAll) {
        const raw = (l as any)[k];
        acc[k] += normalizarParaSoma(raw);
      }
    }
    return acc;
  }, [linhasFinais, linhas, colKeysAll]);

  const kpi = useMemo(() => {
    const sit = contarSituacoes(rowsConf);
    return {
      total: rowsConf.length,
      ativos: sit.ativos,
      ferias: sit.ferias,
      licenca: sit.licenca,
      afastados: sit.afastados,
      pendencias: sit.pendencias,
      naoElegiveis: sit.nao_elegiveis ?? 0,
      totalHE50: totCampo.he_50 ?? 0,
      totalHE100: totCampo.he_100 ?? 0,
      totalPlantoes: totCampo.plantoes ?? 0,
      totalFaltas: totCampo.dias_falta ?? 0,
    };
  }, [rowsConf, totCampo]);

  const handlePaste = useCallback(
    (rowId: string, colKey: string, matrix: string[][]) => {
      const rStart = rowIdsAll.indexOf(rowId);
      const cStart = colKeysAll.indexOf(colKey);
      if (rStart < 0 || cStart < 0) return;
      setLinhas((prev) => {
        const next = { ...prev };
        let touched = 0;
        matrix.forEach((row, dr) => {
          row.forEach((cell, dc) => {
            const rId = rowIdsAll[rStart + dr];
            const cKey = colKeysAll[cStart + dc];
            if (!rId || !cKey) return;
            const cur = next[rId];
            if (!cur) return;
            const raw = String(cell ?? "").trim();
            const n = normalizarParaSoma(raw);
            const finalValue = /^-?\d+([.,]\d+)?$/.test(raw) ? n : raw;
            next[rId] = { ...cur, [cKey]: finalValue, _dirty: true };
            touched++;
          });
        });
        if (touched) toast.success(`${touched} valor(es) colado(s).`);
        if (touched) {
          contingencia.checkpoint(prev, next);
          linhasRef.current = next;
          void autosaveRef.current.saveNow();
        }
        return next;
      });
    },
    [rowIdsAll, colKeysAll, contingencia.checkpoint],
  );



  function focarLinha(rowId: string) {
    const tr = document.querySelector<HTMLTableRowElement>(
      `.erp-grid tr[data-row-id="${rowId.replace(/"/g, "")}"]`,
    );
    tr?.scrollIntoView({ block: "center", behavior: "smooth" });
    tr?.querySelector<HTMLInputElement>(".erp-cell-input")?.focus();
  }

  const [selectedRowId] = useSelectedErpRow();



  const PEND_OPTS: Array<{ id: typeof pendFilter; label: string }> = [
    { id: "todos", label: "Sem pendências" },
    { id: "sem_conta", label: "Sem conta bancária" },
    { id: "sem_cargo", label: "Sem cargo" },
    { id: "sem_lotacao", label: "Sem lotação" },
    { id: "sem_matricula", label: "Sem matrícula" },
    { id: "sem_cpf", label: "Sem CPF" },
  ];

  if (!canView) {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold mb-2">Acesso negado</h1>
        <p className="text-muted-foreground">Você não tem permissão para visualizar frequências.</p>
      </div>
    );
  }

  const itemDossie = dossieProf ? folha?.find(it => it.profissional.id === dossieProf.id) : undefined;
  const statusDossie = itemDossie?.linha?.status;
  const setorDossie = itemDossie?.profissional.setor_id;
  const statusSetorDossie = setorDossie ? statusSetoresRaw?.find(s => s.id === setorDossie)?.status : undefined;
  const edicaoAdministrativaDossie = masterEdicaoAprovada && (
    statusAprovado(folhaStatusUnificado) || statusAprovado(statusDossie) || statusAprovado(statusSetorDossie)
  );
  const podeEditarFluxoDossie = canEdit && !folhaSomenteLeitura && !edicaoAdministrativaDossie;
  const podeEditarDadosDossie = !!itemDossie && canEdit && !readonlyLinha(dossieProf ? linhas[dossieProf.id] : undefined, setorDossie);

  return (
    <div className="p-4 md:p-6 space-y-4">
      <BannerRecuperacaoContingencia {...contingencia} />
      <FolhaBreadcrumb current="Folha Pagamento — Contratados" />
      {canEdit && masterEdicaoAprovada && (statusAprovado(folhaStatusUnificado) || statusSetoresRaw?.some(s => statusAprovado(s.status))) && (
        <div role="status" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          <strong>Edição administrativa — folha aprovada.</strong> Os lançamentos existentes na folha aprovada podem ser corrigidos na grade sem reabrir a folha; a aprovação original é preservada.
        </div>
      )}
      {retificacaoLiberada && (
        <div role="status" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{MSG_RETIFICACAO} Os setores não devolvidos permanecem bloqueados.</span>
        </div>
      )}
      {prazoBloqueado && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{MSG_PRAZO_ENCERRADO}</span>
        </div>
      )}
      {isGlobalView && (
        <div className="flex items-start gap-2 rounded-md border border-primary/40 bg-primary/10 p-3 text-sm text-primary">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{MSG_VISAO_CONSOLIDADA}</span>
        </div>
      )}
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <h1 className="text-2xl font-semibold">Frequência — Contratados</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Folha de contratados no formato HMO — uma linha por profissional, com dados bancários
            para conferência da folha de pagamento.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AutosaveBadge status={autosave.status} onRetry={autosave.retry} />
          <Button
            variant="outline"
            onClick={() => mSalvar.mutate()}
            disabled={!canEdit || mSalvar.isPending}
          >
            <Save className="mr-1.5 h-4 w-4" /> Salvar rascunho
          </Button>
          <Button
            onClick={() => setEnviarAberto(true)}
            disabled={!podeEnviar || mEnviar.isPending}
            title={consolidacaoSetorial.todosEnviados ? "Todos os setores desta unidade já foram enviados para análise." : undefined}
          >
            <Send className="mr-1.5 h-4 w-4" /> Enviar para análise
          </Button>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="secondary" onClick={handleExportarPdf} disabled={!folhaAprovada}>
                    <FileDown className="mr-1.5 h-4 w-4" /> PDF Oficial
                  </Button>
                </span>
              </TooltipTrigger>
              {!folhaAprovada && <TooltipContent>Disponível somente após aprovação</TooltipContent>}
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="outline" onClick={handleExportarExcel} disabled={!folhaAprovada}>
                    <Download className="mr-1.5 h-4 w-4" /> Exportar Excel
                  </Button>
                </span>
              </TooltipTrigger>
              {!folhaAprovada && <TooltipContent>Disponível somente após aprovação</TooltipContent>}
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="secondary" onClick={handleExportarPdfModeloCer}>
                    <FileDown className="mr-1.5 h-4 w-4" /> PDF Modelo Gestão-SMS
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Réplica do modelo oficial da SMS (com brasões)</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="outline" onClick={handleExportarExcelModeloCer}>
                    <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Excel Modelo Gestão-SMS
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Réplica do modelo oficial da SMS (com brasões)</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </header>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 items-end">
        <div>
          <label className="text-xs text-muted-foreground">Competência</label>
          <Select
            value={competenciaId}
            onValueChange={(v) => void trocarContextoComFlush(() => setCompetenciaId(v))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Selecionar" />
            </SelectTrigger>
            <SelectContent>
              {competencias?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {MESES[(c.mes ?? 1) - 1]}/{c.ano}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Unidade</label>
          <UnidadeFilter
            value={unidadeId}
            onChange={(v) => void trocarContextoComFlush(() => setUnidadeId(v))}
            placeholder="Selecionar unidade"
            className="w-[200px]"
          />

        </div>
        <div>
          <label className="text-xs text-muted-foreground">Buscar</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Nome, matrícula ou cargo"
              className="pl-8"
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Cargo</label>
          <Select value={cargoFilter} onValueChange={setCargoFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              {cargosOpts?.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Função</label>
          <Select value={funcaoFilter} onValueChange={setFuncaoFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas</SelectItem>
              {funcoesOpts?.map((f: any) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-[200px]">
          <label className="text-xs text-muted-foreground block mb-1">Setor</label>
          <MultiSelect
            options={(setoresOpts ?? []).map((s: any) => ({ label: s.nome, value: s.id }))}
            onValueChange={(v) => void trocarContextoComFlush(() => setSetorFilter(v))}
            defaultValue={setorFilter}
            placeholder={
              isGlobalView
                ? "Indisponível na visão consolidada"
                : unidadeId
                  ? "Selecionar Setores"
                  : "Selecione uma unidade"
            }
            maxCount={2}
            disabled={!unidadeId || isGlobalView}
          />
        </div>
      </div>

      <BannerReabrirFolha
        visivel={
          !isGlobalView &&
          String(folhaStatusUnificado ?? "") === "aprovada" &&
          (isMaster || perfilCodigo === "GESTOR")
        }
        tipo="contratados"
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        setorId={escopoResumo.modo === "setor" ? (escopoResumo.setorId ?? null) : null}
      />

      {compFechada && (
        <div className="rounded-md border border-warning/40 bg-warning-soft text-warning-soft-foreground text-sm px-3 py-2">
          Competência encerrada — folha em modo somente leitura.
        </div>
      )}

      {folhaStatusUnificado === "devolvida" && (
        <Alert variant="destructive" className="mb-6 border-amber-200 bg-amber-50 text-amber-900">
          <AlertOctagon className="h-4 w-4 stroke-amber-600" />
          <AlertTitle className="font-semibold text-amber-800">Folha devolvida para correção</AlertTitle>
          <AlertDescription className="text-amber-700">
            Esta frequência foi devolvida pelo analista e está aberta para edição.
            {ultimaAcao?.observacoes && (
              <div className="mt-2 rounded bg-amber-100/50 p-2 text-sm italic border border-amber-200">
                <strong>Motivo:</strong> {ultimaAcao.observacoes}
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {consolidacaoSetorial.parcialInvalida && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
          Para enviar por setor, selecione apenas um setor. Para enviar todos os setores pendentes, limpe o filtro de setor ou selecione todos.
        </div>
      )}
      {consolidacaoSetorial.todosEnviados && (
        <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">
          <span aria-hidden="true" className="mt-0.5 text-emerald-300">✓</span>
          <span>Todos os setores desta unidade já foram enviados para análise.</span>
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <KpiFolhaBar k={kpi} className="flex-1" />
        <div className="shrink-0 flex items-center gap-2 px-4 py-2 rounded-lg border bg-card shadow-sm">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Status da Unidade:
          </span>
          {consolidacaoSetorial.status === "parcialmente_enviada" ? (
            <span title="Parte dos setores já foi enviada; os demais continuam disponíveis para envio." className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200">
              Parcialmente Enviada ({consolidacaoSetorial.concluidos} de {consolidacaoSetorial.total})
            </span>
          ) : (
            <StatusBadge domain="frequencia" value={consolidacaoSetorial.status} />
          )}
        </div>
      </div>
      <ResumoDiasFaltasAtt
        totais={{
          dias: totCampo.dias_trabalhados ?? 0,
          faltas: totCampo.dias_falta ?? 0,
          att: totCampo.atestado ?? 0,
        }}
        selecionado={(() => {
          if (!selectedRowId) return null;
          const l = linhas[selectedRowId];
          const p = rowsConf.find((r) => r.id === selectedRowId);
          if (!l || !p) return null;
          return {
            nome: p.nome ?? "—",
            valores: {
              dias: Number(l.dias_trabalhados ?? 0),
              faltas: Number(l.dias_falta ?? 0),
              att: Number(l.atestado ?? 0),
            },
          };
        })()}
      />
      <div className="space-y-2 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <InconsistenciasPanel rows={rowsConf} onGoto={focarLinha} />
        </div>
        <SituacaoFilter value={situacaoFilter} onChange={setSituacaoFilter} />
        <div className="flex flex-wrap items-center gap-1.5">
          <FilterIcon className="mr-0.5 h-3.5 w-3.5 text-muted-foreground" />
          {PEND_OPTS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setPendFilter(o.id)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs ring-1 transition",
                pendFilter === o.id
                  ? "bg-primary text-primary-foreground ring-primary"
                  : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="erp-grid">
        <ErpGridProvider rowIds={rowIdsAll} colKeys={colKeysAll} onPaste={handlePaste}>
          <table>
            <thead>
              <tr>
                <th className="erp-sticky" style={{ width: 40, textAlign: "center", left: L.num }}>
                  Nº
                </th>
                <th
                  className="erp-sticky"
                  style={{ width: 96, textAlign: "center", left: L.matricula }}
                >
                  Matrícula
                </th>
                <th className="erp-sticky" style={{ width: 240, textAlign: "left", left: L.nome }}>
                  Nome
                </th>
                <th
                  className="erp-sticky erp-sticky-last"
                  style={{ textAlign: "center", width: 120, left: L.cpf }}
                >
                  CPF
                </th>
                <th style={{ textAlign: "left", minWidth: 140 }}>Cargo</th>
                <th style={{ textAlign: "left", minWidth: 140 }}>Lotação</th>
                <th style={{ textAlign: "center", width: 48 }}>Dias</th>
                <th style={{ textAlign: "center", width: 48 }}>Faltas</th>
                <th style={{ textAlign: "center", width: 48 }}>ATT</th>
                <th style={{ textAlign: "center", width: 48 }}>HE 50%</th>
                <th style={{ textAlign: "center", width: 48 }}>HE 100%</th>
                <th style={{ textAlign: "center", width: 48 }}>ADN</th>
                <th style={{ textAlign: "center", width: 48 }}>Plantões</th>
                <th style={{ textAlign: "center", width: 48 }}>Sobreavisos</th>
                <th style={{ textAlign: "center", width: 48 }}>Incentivo</th>
                <th style={{ textAlign: "left", minWidth: 200, whiteSpace: "nowrap" }}>Conta</th>
                <th style={{ textAlign: "center", width: 96 }}>Observações</th>
                <th style={{ textAlign: "center", width: 110 }}>Status</th>
              </tr>
            </thead>
            <ErpTbody>
              {isFetching && (
                <tr>
                  <td colSpan={colCount} className="px-3 py-6 text-center text-muted-foreground">
                    Carregando…
                  </td>
                </tr>
              )}
              {!isFetching && linhasFinais.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="px-3 py-6 text-center text-muted-foreground">
                    Nenhum profissional contratado nesta unidade.
                  </td>
                </tr>
              )}
              {linhasFinais.map(({ it, conf }, idx) => {
                const p = it.profissional;
                const l = linhas[p.id];
                if (!l) return null;
                const lot = lotacaoDe(conf);
                return <LinhaContratadoRow key={p.id} it={it} conf={conf} l={l}
                  ro={readonlyLinha(l, it.profissional.setor_id)} idx={idx} lotacaoLabel={lot?.label} lotacaoFull={lot?.full}
                  openDossie={openDossie} updateCampo={updateCampo} />;
              })}
            </ErpTbody>
            <tfoot>
              <tr>
                <td className="erp-sticky" style={{ width: 40, left: L.num }}></td>
                <td className="erp-sticky" style={{ width: 96, left: L.matricula }}></td>
                <td className="erp-sticky" style={{ width: 240, left: L.nome }}>
                  Totais
                </td>
                <td className="erp-sticky erp-sticky-last" style={{ width: 120, left: L.cpf }}></td>
                <td colSpan={2}></td>
                {CAMPOS_NUM.map((c) => (
                  <td key={c} className="text-center font-mono">
                    {(totCampo[c] ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                  </td>
                ))}
                <td></td>
                <td></td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </ErpGridProvider>
      </div>

      <p className="text-xs text-muted-foreground">
        A coluna <strong>Conta</strong> (Banco / AG / CC) e <strong>CPF</strong> são somente leitura
        — são atualizados no cadastro do profissional. A coluna <strong>Dias</strong> vem zerada por
        padrão e deve ser preenchida manualmente pelo Diretor/Gestor (0 a 31).
      </p>

      <ProfissionalEdicaoModal
        prof={dossieProf}
        linha={dossieProf ? linhas[dossieProf.id] : undefined}
        open={dossieOpen}
        onOpenChange={setDossieOpen}
        canEdit={podeEditarDadosDossie}
        canEditStatus={podeEditarFluxoDossie}
        canEditSituacao={podeEditarFluxoDossie}
        onSituacaoSalva={(sit, ini, fim) => {
          setDossieProf((p) => (p ? ({ ...p, status: sit, situacao_funcional: sit, situacao_data_inicio: ini, situacao_data_fim: fim } as any) : p));
          qc.invalidateQueries({ queryKey: ["conferencia-profissionais"] });
          qc.invalidateQueries({ queryKey: ["profissionais"] });
          qc.invalidateQueries({ queryKey: ["folha-contratados", competenciaId, unidadeId] });
        }}
        statusValue={dossieProf ? linhas[dossieProf.id]?.status : undefined}
        onStatusChange={(v) => {
          if (!dossieProf || !podeEditarFluxoDossie || !podeEditarDadosDossie) return;
          updateCampo(dossieProf.id, "status" as keyof LinhaState, v);
        }}
        campos={[
          { key: "dias_trabalhados", label: "Dias Trabalhados", min: 0, max: 31 },
          { key: "dias_falta", label: "Faltas", min: 0, max: 31 },
          { key: "atestado", label: "Atestado (ATT)", min: 0, max: 31 },
          { key: "he_50", label: "HE 50%" },
          { key: "he_100", label: "HE 100%" },
          { key: "adn", label: "Adic. Noturno" },
          { key: "plantoes", label: "Plantões" },
          { key: "sobreaviso", label: "Sobreaviso" },
          { key: "incentivo", label: "Incentivo" },
        ]}
        onChangeCampo={(campo, valor) => {
          if (!dossieProf || !podeEditarDadosDossie) return;
          updateCampo(dossieProf.id, campo as keyof LinhaState, valor);
        }}
        onSave={async () => {
          if (!podeEditarDadosDossie) return;
          await mSalvar.mutateAsync();
          setDossieOpen(false);
        }}
        saving={mSalvar.isPending}
        anexosSlot={
          <LinhaAnexos
            frequenciaProfissionalId={
              dossieProf
                ? ((folha as any[] | undefined)?.find(
                    (it: any) => it.profissional.id === dossieProf.id,
                  )?.linha?.id ?? null)
                : null
            }
            unidadeId={unidadeId}
            canEdit={podeEditarFluxoDossie}
            competenciaId={competenciaId}
            profissionalId={dossieProf?.id ?? null}
            folha="contratados"
          />
        }
      />
      <EnviarFolhaDialog
        open={enviarAberto}
        onOpenChange={setEnviarAberto}
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        folha="contratados"
        statusLinha={folhaStatusUnificado}
        setorId={setorFilter.length === 1 && setorFilter.length !== (setoresOpts?.length ?? 0) ? setorFilter[0] : null}
        enviando={mEnviar.isPending}
        onConfirm={() => mEnviar.mutate()}
        profissionaisSemDias={profissionaisSemDias}
        setoresEnvio={consolidacaoSetorial.ativo && consolidacaoSetorial.temSetores ? (retificacaoLiberada ? consolidacaoSetorial.setoresEnvio.filter(s => emRetificacao(s.status)) : consolidacaoSetorial.setoresEnvio) : undefined}
      />
    </div>
  );
}
