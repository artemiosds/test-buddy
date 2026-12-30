import { ExclusoesCompetenciaDialog } from "@/components/frequencias/ExclusoesCompetenciaDialog";
import { useConfirmedNavigation } from "@/hooks/use-confirmed-navigation";
import { FrequencyWorkspaceNav } from "./frequency-workspace-nav";
import { FrequencyProfessionalDossier } from "./frequency-professional-dossier";
import { FrequencyGridState, FrequencyGridTools, FrequencyPasteReview, FrequencyPendingIndicator } from "./frequency-grid-tools";
import { EFETIVOS_CAMPOS_OFICIAIS, EFETIVOS_CAMPOS_SMS, FREQUENCY_FROZEN_COLUMNS, getFrequencyGridLayout } from "./frequency-grid-columns";
import { frequencyContextSearch, frequencyWorkspaceSearchSchema } from "@/lib/frequency-workspace";
import { FrequencyContextBar } from "./frequency-context-bar";
import { serializarPayloadSemVersao } from "@/lib/frequencia-concorrencia";
import { calcularProgressoRetificacao, indiceProximaPendencia, linhaTemApontamento, contarLinhasComApontamento, confirmarPersistenciaAntesDoReenvio, obterMotivoApontamento } from "@/lib/frequencia-retificacao";
import { linhaPossuiLancamentoQueEvitaAlertaDias } from "@/lib/frequencia-pre-envio";
import { HistoricoRetificacao } from "@/components/frequencias/HistoricoRetificacao";
import { planFrequencyPaste, applyFrequencyPaste, type PastePlan } from "@/lib/frequency-paste";
import {
  CAMPOS_COPIA_MES_ANTERIOR,
  buscaCorresponde,
  competenciaAnterior,
  DIAS_MES_COMERCIAL,
  planBulkLaunch,
  planCopyPreviousMonth,
  type AcaoAtalhoGrade,
  type PlanoCopiaMesAnterior,
} from "@/lib/frequency-grid-bulk";
import {
  BuscaShortcutHint,
  CopyPreviousMonthDialog,
  FrequencyBulkBar,
  SelecaoLinhaCheckbox,
  SelecaoVisiveisCheckbox,
  TextoDestacado,
  useBuscaShortcut,
} from "./frequency-grid-bulk";
import { dadosLotacaoExportacao } from "@/lib/lotacao-formatador";
import { BannerReabrirFolha } from "./BannerReabrirFolha";
import { BannerRecuperacaoContingencia } from "./BannerRecuperacaoContingencia";
import { useFolhaContingencia } from "@/hooks/use-folha-contingencia";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { offlineGuard } from "@/lib/offline-guard";
import { notificarModuloDesatualizado } from "@/lib/pwa";
import { parseNumeroPtBr, valorCelula } from "@/lib/numero-ptbr";
import { useServerFn } from "@tanstack/react-start";
import { useBlocker, useNavigate, useSearch, useRouterState } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  listarFolhaEfetivos,
  listarConsolidadoEfetivos,
  salvarFolhaEfetivos,
  enviarFolhaEfetivos,
} from "@/lib/frequencias-efetivos.functions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import { toast, Toaster } from "sonner";
import { Save, Send, Search, FileSpreadsheet, FileDown, AlertTriangle,
  X,
} from "lucide-react";
import type { UnidadeFolha } from "@/lib/pdf-folha-efetivos-oficial";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";

import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { bloqueadoPorPrazo, emRetificacao, MSG_RETIFICACAO, MSG_PRAZO_ENCERRADO } from "@/lib/prazo-envio";
import { masterPodeEditarAprovada, statusAprovado, statusArquivado, linhaAprovadaEditavel } from "@/lib/edicao-folha-aprovada";
import type { Database } from "@/integrations/supabase/types";
import { useConferenciaProfissionais, mergeConferencia } from "@/hooks/use-conferencia";
import {
  SituacaoResumo,
  SituacaoFilter,
  ProfissionalNomeCell,
  SituacaoBadge,
  ProfissionalEdicaoModal,
  type EdicaoCampo,
  type SituacaoFilterValue,
} from "@/components/shared/gerencial";
import { ALL_UNITS, MSG_VISAO_CONSOLIDADA } from "@/lib/unidade-escopo";

import { LinhaAnexos } from "@/components/frequencias/linha-anexos";
import { AutosaveBadge } from "@/components/frequencias/autosave-badge";
import { useAutosaveFolha } from "@/hooks/use-autosave-folha";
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
import { useFrequencyRealtime } from "@/lib/realtime/frequency-realtime";

type StatusFreq = Database["public"]["Enums"]["status_frequencia"];

const STATUS_SETOR_ENVIO_CONCLUIDO = ["enviada", "em_analise", "aprovada", "aprovadas", "arquivada"] as const;
const STATUS_SETOR_ENVIO_PENDENTE = ["rascunho", "com_pendencias", "rejeitada", "devolvida"] as const;

type LinhaState = {
  profissional_id: string;
  updated_at?: string | null;
  status_linha: StatusFreq;
  dias_trabalhados: number | string;
  faltas_injustificadas: number | string;
  atestado: number | string;
  he_50: number | string;
  he_100: number | string;
  ferias_terco: number | string;
  ferias_integral: number | string;
  sal_sub_h: number | string;
  adicional_noturno: number | string;
  aulas_suplementares: number | string;
  sobreaviso: number | string;
  plantoes_extras: number | string;
  incentivo: number | string;
  ferias: number | string;
  licenca_premio: number | string;
  observacoes: string;
  _dirty?: boolean;
};

/** Converte uma linha da grade no payload aceito pelo servidor. */
function mapLinhaPayloadEfetivos(l: LinhaState): any {
  return {
    profissional_id: l.profissional_id,
    updated_at: l.updated_at ?? null,
    status_linha: l.status_linha,
    dias_trabalhados: l.dias_trabalhados,
    faltas_injustificadas: l.faltas_injustificadas,
    atestado: l.atestado,
    he_50: l.he_50,
    he_100: l.he_100,
    ferias_terco: l.ferias_terco,
    ferias_integral: l.ferias_integral,
    sal_sub_h: l.sal_sub_h,
    adicional_noturno: l.adicional_noturno,
    aulas_suplementares: l.aulas_suplementares,
    sobreaviso: l.sobreaviso,
    plantoes_extras: l.plantoes_extras,
    incentivo: l.incentivo,
    ferias: l.ferias,
    licenca_premio: l.licenca_premio,
    observacoes: l.observacoes || null,
  };
}


const CAMPOS_OFICIAIS = EFETIVOS_CAMPOS_OFICIAIS;
const CAMPOS_SMS = EFETIVOS_CAMPOS_SMS;
const CAMPOS_NUM = [...CAMPOS_OFICIAIS.map((c) => c.key), ...CAMPOS_SMS.map((c) => c.key)] as const;

const FROZEN: FrozenCol[] = FREQUENCY_FROZEN_COLUMNS.efetivos;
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

const LinhaEfetivoRow = memo(function LinhaEfetivoRow({ it, conf, l, ro, isGlobalView, openDossie, digitarCampoNumerico, confirmarCampoNumerico, updateCampo, compact, linhasRevisadas, selecionado, onToggleSelecionado, destaqueBusca }: {
  it: any;
  conf: ProfConferencia;
  l: LinhaState;
  ro: boolean;
  isGlobalView: boolean;
  openDossie: (prof: ProfConferencia) => void;
  digitarCampoNumerico: (pid: string, campo: keyof LinhaState, valor: number | string) => void;
  confirmarCampoNumerico: () => Promise<void>;
  updateCampo: (pid: string, campo: keyof LinhaState, valor: number | string) => void;
  compact: boolean;
  linhasRevisadas: ReadonlySet<string>;
  selecionado: boolean;
  onToggleSelecionado: (id: string) => void;
  destaqueBusca: string;
}) {
  const p = it.profissional;
  const statusLinhaOriginal = String((it.linha as any)?.status_linha ?? (it.linha as any)?.status ?? "pendente");
                const folhaAprovada = statusAprovado((it.linha as any)?.frequencia_status);
                const statusLinha = statusAprovado(statusLinhaOriginal) || folhaAprovada ? "aprovada" : statusLinhaOriginal;
                const apontada = !folhaAprovada && !statusAprovado(statusLinhaOriginal) && linhaTemApontamento(it.linha);
                const revisada = apontada && linhasRevisadas.has(p.id);
                const motivoApontamento = apontada ? obterMotivoApontamento(it.linha) ?? "" : "";
                const situ = derivarSituacao(conf);
                const overrideSituacao = overrideSituacaoFolha(conf);
                const CelulaSituacao = (
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={overrideSituacao ?? ""}
                    aria-label={`Situação funcional de ${p.nome ?? "profissional"}`}
                    title={overrideSituacao ?? ""}
                    className="min-h-9 w-full truncate rounded border border-slate-200 bg-slate-100 px-1 text-right text-xs font-semibold text-slate-600"
                  />
                );
                return (
                  <tr
                    data-row-id={p.id}
                    data-dirty={l._dirty ? "true" : undefined}
                    data-situacao={situ}
                    data-apontamento={apontada ? "true" : undefined}
                    data-revisada={revisada ? "true" : undefined}
                    data-status-linha={apontada ? statusLinha : undefined}
                    data-selecionado={selecionado ? "true" : undefined}
                    className={selecionado && !apontada
                      ? "bg-primary/[0.06]"
                      : apontada
                      ? statusLinha === "rejeitada"
                        ? "border-l-2 border-l-rose-500/55 bg-rose-500/[0.045] dark:bg-rose-500/[0.055]"
                        : "border-l-2 border-l-amber-500/55 bg-amber-500/[0.045] dark:bg-amber-500/[0.055]"
                      : undefined}
                  >
                    <td
                      className="erp-sticky"
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: 12,
                        left: L.matricula,
                        width: 85,
                      }}
                    >
                      <TextoDestacado texto={p.matricula ?? "—"} termo={destaqueBusca} />
                    </td>
                    <td className="erp-sticky erp-sticky-primary" style={{ left: L.nome, width: 230 }}>
                      <div className="flex items-start gap-1.5">
                        <SelecaoLinhaCheckbox
                          nome={p.nome ?? "profissional"}
                          selecionado={selecionado}
                          disabled={ro}
                          onToggle={() => onToggleSelecionado(p.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <ProfissionalNomeCell
                            prof={conf}
                            onOpenDossie={openDossie}
                            secondary={p.cargo}
                            tooltipMeta={isGlobalView ? ((p as any).unidade_sigla || (p as any).unidade_nome) : undefined}
                            showAlerts={false}
                            destaqueBusca={destaqueBusca}
                          />
                          <FrequencyPendingIndicator pending={!!l._dirty} />
                        </div>
                      </div>
                    </td>
                    <td className={`erp-sticky ${compact ? "erp-sticky-last" : ""}`} style={{ left: L.situacao, width: 110 }}>
                      <SituacaoBadge prof={conf} />
                    </td>
{!compact && (<>                    <td
                      className="erp-sticky erp-sticky-last text-right text-muted-foreground tabular-nums"
                      style={{ left: L.proj, width: 60 }}
                    >
                      {p.proj ?? "-"}
                    </td>
                    <td className="text-right text-muted-foreground tabular-nums">
                      {p.h_p ?? "-"}
                    </td>
                    <td className="text-right text-muted-foreground tabular-nums">
                      {p.c_h ?? "-"}
                    </td>
                    <td className="text-right text-muted-foreground tabular-nums">
                      {p.jorn ?? "-"}
                    </td>
                    </>)}
{CAMPOS_OFICIAIS.map((c) => {
                      const isFalta = c.key === "faltas_injustificadas";
                      const isHora =
                        c.key === "he_50" ||
                        c.key === "he_100" ||
                        c.key === "sal_sub_h" ||
                        c.key === "adicional_noturno";
                      return (
                        <td key={c.key} className="erp-group-lanc">
                          {overrideSituacao && c.key === "dias_trabalhados" ? CelulaSituacao : <NumberCell
                            rowId={p.id}
                            colKey={c.key}
                            ariaLabel={`${c.label} de ${p.nome ?? "profissional"}`}
                            value={(l as any)[c.key] ?? ""}
                            disabled={ro}
                            inputMode="decimal"
                            decimals={0}
                            className="w-full text-right text-xs"
                            validate={
                              isFalta ? validateFalta : isHora ? validateHoras : validateGeneric
                            }
                            onInput={(v) =>
                              digitarCampoNumerico(p.id, c.key as keyof LinhaState, v)
                            }
                            onChange={async () => {
                              await confirmarCampoNumerico();
                            }}
                          />}
                        </td>
                      );
                    })}
                    
{CAMPOS_SMS.map((c) => (
                      <td key={c.key} className="erp-group-sms">
                        {<NumberCell
                          rowId={p.id}
                          colKey={c.key}
                          ariaLabel={`${c.label} de ${p.nome ?? "profissional"}`}
                          value={(l as any)[c.key] ?? ""}
                          disabled={ro}
                          className="w-full text-right text-xs"
                          validate={validateGeneric}
                          onInput={(v) =>
                            digitarCampoNumerico(p.id, c.key as keyof LinhaState, v)
                          }
                          onChange={async () => {
                            await confirmarCampoNumerico();
                          }}
                        />}
                      </td>
                    ))}
                    
{!compact && (<><td className="erp-group-obs">
                      <TextCell
                        rowId={p.id}
                        ariaLabel={`Observações de ${p.nome ?? "profissional"}`}
                        value={l.observacoes ?? ""}
                        disabled={ro}
                        onChange={(v) => updateCampo(p.id, "observacoes", v)}
                        placeholder="—"
                      />
                    </td>
</>)}
                    <td className="text-center">
                      <div className="flex min-w-24 flex-col items-center gap-1">
                        <StatusBadge
                          domain="linha"
                          value={statusLinha}
                          title={motivoApontamento ? `Motivo: ${motivoApontamento}` : undefined}
                        />
                        {apontada && (
                          <span className={revisada
                            ? "rounded-md border border-emerald-500/20 bg-emerald-500/[0.08] px-1.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                            : statusLinha === "rejeitada"
                              ? "rounded-md border border-rose-500/20 bg-rose-500/[0.08] px-1.5 py-0.5 text-xs font-medium text-rose-700 dark:text-rose-300"
                              : "rounded-md border border-amber-500/20 bg-amber-500/[0.08] px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"}>
                            {revisada ? "Revisada" : "Pendente de ajuste"}
                          </span>
                        )}
                        {motivoApontamento && (
                          <p className="max-w-72 whitespace-pre-wrap text-left text-xs leading-relaxed text-foreground/80" title={motivoApontamento}>
                            {motivoApontamento}
                          </p>
                        )}
                      </div>
                    </td>

                  </tr>
                );
});

export function FrequenciasEfetivosPage({ contextManaged = false, showWorkspaceNav = true }: {
  contextManaged?: boolean;
  showWorkspaceNav?: boolean;
} = {}) {
  const qc = useQueryClient();
  const [enviarAberto, setEnviarAberto] = useState(false);
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const { data: compAtiva } = useCompetenciaAtiva();
  const { isGlobal, unidadesPermitidas, unidadePadraoId } = useUnitScope();

  const search = frequencyWorkspaceSearchSchema.parse(useSearch({ strict: false }));
  const navigate = useNavigate();
  const sheetPath = useRouterState({ select: state => state.location.pathname === "/frequencia/efetivos" ? "/frequencia/efetivos" as const : "/frequencias" as const });

  const [competenciaId, setCompetenciaId] = useState<string>(search.competenciaId || "");
  const [unidadeId, setUnidadeId] = useState<string>(search.unidadeId || "");

  // Sincroniza unidadeId com a padrão do escopo
  useEffect(() => {
    if (!unidadeId && unidadePadraoId) {
      setUnidadeId(unidadePadraoId);
    }
  }, [unidadePadraoId, unidadeId]);

  const [compact, setCompact] = useState(false);
  const [pdfCompacto, setPdfCompacto] = useState(false);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [pastePlan, setPastePlan] = useState<PastePlan | null>(null);
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(() => new Set());
  const [copyPlan, setCopyPlan] = useState<PlanoCopiaMesAnterior | null>(null);
  const [copiandoMesAnterior, setCopiandoMesAnterior] = useState(false);
  const toggleSelecionado = useCallback((id: string) => {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const [busca, setBusca] = useState("");
  const limparBusca = useCallback(() => setBusca(""), []);
  useBuscaShortcut("busca-efetivos-grade", limparBusca);
  const [cargoFilter, setCargoFilter] = useState<string>("todos");
  const [funcaoFilter, setFuncaoFilter] = useState<string>("todos");
  const [setorFilter, setSetorFilter] = useState<string[]>(
    search.setores ?? (search.setorId ? [search.setorId] : []),
  );
  // SEM SETOR e filtro de visualizacao sobre a folha geral: nao muda a folha,
  // o salvamento nem o envio (continuam valendo para a unidade inteira).
  const [semSetorOnly, setSemSetorOnly] = useState(false);
  const [situacaoFilter, setSituacaoFilter] = useState<SituacaoFilterValue>("todas");
  const [dossieProf, setDossieProf] = useState<ProfConferencia | null>(null);
  const [dossieOpen, setDossieOpen] = useState(false);
  const [dossieHistoricoOpen, setDossieHistoricoOpen] = useState(false);
  useEffect(() => setDossieHistoricoOpen(false), [dossieProf?.id]);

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
    queryKey: ["frequencias-setores-status", "efetivos", competenciaId, unidadeId, (setoresOpts ?? []).map((s: any) => s.id).join(",")],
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
      if (!cu?.id) return setores.map((s: any) => ({ id: String(s.id), nome: s.nome, status: "rascunho" }));

      const { data: folhasSetoriais, error: folhasErr } = await supabase
        .from("frequencias")
        .select("setor_id, status")
        .eq("competencia_unidade_id", cu.id)
        .eq("tipo", "efetivos")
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
      }));
    },
  });

  const setoresDaUrl = search.setores?.join(",") ?? search.setorId ?? "";

  // Preserva somente setores ativos da unidade corrente; limpa também IDs órfãos da URL.
  useEffect(() => {
    if (!unidadeId || isGlobalView || !setoresOpts) return;
    const idsValidos = new Set(setoresOpts.map((s: any) => String(s.id)));
    const setoresRecebidos = setoresDaUrl ? setoresDaUrl.split(",") : [];
    const setoresValidos = search.unidadeId === unidadeId ? setoresRecebidos.filter(id => idsValidos.has(id)) : [];
    setSetorFilter((atual) => {
      const desejados = setoresRecebidos.length && search.unidadeId === unidadeId
        ? setoresValidos : atual.filter(id => idsValidos.has(id));
      return atual.length === desejados.length && atual.every((id, ix) => id === desejados[ix]) ? atual : desejados;
    });
    if (setoresRecebidos.length && (search.unidadeId !== unidadeId || setoresValidos.length !== setoresRecebidos.length)) {
      void navigate({ to: sheetPath, search: { ...search, setorId: undefined, setores: setoresValidos }, replace: true });
    }
  }, [unidadeId, isGlobalView, setoresOpts, setoresDaUrl, search.unidadeId, sheetPath, navigate]);

  const setorFilterValido = useMemo(
    () => setorFilter.filter((id) => setoresOpts?.some((s: any) => String(s.id) === id)),
    [setorFilter, setoresOpts],
  );

  const { data: competencias } = useQuery({
    queryKey: ["comps-efetivos"],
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

  const isGestor = useMemo(() => 
    !!me?.is_master || !!me?.acesso_todas_unidades, 
    [me]
  );

  const { data: unidades } = useQuery({
    queryKey: ["unidades-efetivos-lista", me?.id],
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

  // Filtro de setor efetivo — precisa ser IDÊNTICO na leitura e na gravação,
  // senão salva numa folha (setor) diferente da que está sendo exibida.
  const setorParam = useMemo(
    () =>
      setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0)
        ? setorFilterValido
        : undefined,
    [setorFilterValido, setoresOpts],
  );

  const filtroSetorAtivo = !!setorParam;

  // Contagem de profissionais por setor (e sem setor) para os seletores e
  // para o aviso de lotacao: mesma tabela e mesma regra de vinculo da
  // consulta anterior, somente leitura.
  const { data: contagemProfissionais, isSuccess: consultaSemSetorConcluida, isPlaceholderData: contagemAnterior } = useQuery({
    queryKey: ["frequencias-contagem-profissionais-setor", "efetivos", unidadeId],
    placeholderData: (anterior) => anterior,
    enabled: !!unidadeId && !isGlobalView,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select("id, setor_id, vinculos!inner(natureza, nome)")
        .eq("unidade_id", unidadeId)
        .is("deleted_at", null)
        .not("status", "in", "(inativo)");
      if (error) throw error;

      const porSetor = new Map<string, number>();
      let semSetor = 0;
      let total = 0;
      for (const profissional of (data ?? []) as any[]) {
        const natureza = String(profissional.vinculos?.natureza ?? "").toLowerCase();
        const nomeVinculo = String(profissional.vinculos?.nome ?? "").toLowerCase();
        const terceirizado = natureza.includes("terceir") || nomeVinculo.includes("terceir");
        const estatutario = natureza.includes("estatut") || natureza.includes("efetiv")
          || nomeVinculo.includes("efetiv") || nomeVinculo.includes("estatut");
        const comissionado = natureza.includes("comission") || nomeVinculo.includes("comission");
        const pertence = !terceirizado && (estatutario || comissionado);
        if (!pertence) continue;
        total += 1;
        if (profissional.setor_id) {
          const setorId = String(profissional.setor_id);
          porSetor.set(setorId, (porSetor.get(setorId) ?? 0) + 1);
        } else {
          semSetor += 1;
        }
      }
      return { porSetor, semSetor, total };
    },
  });
  const profissionaisSemSetor = contagemProfissionais?.semSetor ?? 0;

  const carregar = useServerFn(listarFolhaEfetivos);
  const carregarConsolidado = useServerFn(listarConsolidadoEfetivos);
  const { data: folha, isFetching, isPlaceholderData: folhaAnterior, isError: folhaComErro, error: folhaErro, refetch: recarregarFolha } = useQuery({
    queryKey: isGlobalView
      ? ["folha-efetivos-consolidado", competenciaId]
      : ["folha-efetivos", competenciaId, unidadeId, setorParam ?? "all"],
    enabled: !!competenciaId && !!unidadeId && (isGlobalView || !!setoresOpts) && has("frequencia.visualizar"),
    queryFn: () =>
      isGlobalView
        ? carregarConsolidado({ data: { competencia_id: competenciaId } })
        : carregar({ data: { competencia_id: competenciaId, unidade_id: unidadeId, setor_id: setorParam } }),
    // Troca de unidade/competência/setor: mantém a leitura anterior
    // rotulada como "atualizando" (edição pausada via canEdit) em vez
    // de zerar a grade e os contadores até a nova folha chegar.
    placeholderData: (anterior) => anterior,
  });
  const carregandoContexto =
    !folhaComErro && (folhaAnterior || (!folha && !!competenciaId));

  // Setor único (server aceita apenas um UUID ao gravar/enviar)
  const setorUnico = setorParam && setorParam.length === 1 ? setorParam[0] : undefined;

  useFrequencyRealtime({
    competenciaId,
    unidadeId: isGlobalView ? undefined : unidadeId,
    frequenciaId: folhaAnterior ? undefined : folha?.frequencia_id ?? undefined,
  });

  const [linhas, setLinhas] = useState<Record<string, LinhaState>>({});
  const [linhasRevisadas, setLinhasRevisadas] = useState<Set<string>>(() => new Set());
  const [pendenciaAtualId, setPendenciaAtualId] = useState<string | null>(null);
  const idsApontadosRef = useRef<Set<string>>(new Set());
  const idsApontadosFolha = useMemo(
    () => (folha?.itens ?? []).filter((item: any) => linhaTemApontamento(item.linha)).map((item: any) => item.profissional.id as string),
    [folha?.itens],
  );
  idsApontadosRef.current = new Set(idsApontadosFolha);
  const progressoRetificacao = useMemo(
    () => calcularProgressoRetificacao(idsApontadosFolha, linhasRevisadas),
    [idsApontadosFolha, linhasRevisadas],
  );
  const [linhasResetNonce, setLinhasResetNonce] = useState(0);
  const linhasRef = useRef<Record<string, LinhaState>>({});
  linhasRef.current = linhas;

  const linhasScopeKey = JSON.stringify([competenciaId, unidadeId, [...(setorParam ?? [])].sort()]);
  const lastLinhasScopeRef = useRef(linhasScopeKey);
  useEffect(() => {
    if (lastLinhasScopeRef.current !== linhasScopeKey) {
      lastLinhasScopeRef.current = linhasScopeKey;
      // Sem edição pendente, as linhas anteriores ficam só para exibição
      // rotulada durante a troca (canEdit bloqueia edição/autosave e a
      // nova folha as substitui). Com _dirty, mantém a limpeza anterior:
      // nada digitado no contexto antigo pode vazar para o novo.
      if (Object.values(linhasRef.current).some((linha) => linha._dirty)) {
        linhasRef.current = {};
        setLinhas({});
        autosaveRef.current.discardPending();
      }
    }
  }, [linhasScopeKey]);
  const revisaoScopeKey = JSON.stringify([linhasScopeKey, folha?.frequencia_id ?? null]);
  const lastRevisaoScopeRef = useRef(revisaoScopeKey);
  useEffect(() => {
    if (lastRevisaoScopeRef.current !== revisaoScopeKey) {
      lastRevisaoScopeRef.current = revisaoScopeKey;
      setLinhasRevisadas(new Set());
      setPendenciaAtualId(null);
    }
  }, [revisaoScopeKey]);

  const lastHydratedScopeRef = useRef<string | null>(null);
  useEffect(() => {
    if (!folha?.itens || folhaAnterior) return;
    const mesmoEscopo = lastHydratedScopeRef.current === linhasScopeKey;
    lastHydratedScopeRef.current = linhasScopeKey;
    setLinhas((prev) => {
      const next: Record<string, LinhaState> = {};
      for (const item of folha.itens) {
        const l = item.linha as any;
        const anterior = prev[item.profissional.id];
        // Nunca sobrescreve valores digitados e ainda não salvos (refetch/realtime).
        if (anterior?._dirty) {
          next[item.profissional.id] = anterior;
          continue;
        }
        // Releitura em segundo plano regredida não pode regredir a versão já confirmada
        // no mesmo escopo (causava falso conflito de edição ao avançar no modal).
        if (mesmoEscopo && anterior && anterior.updated_at) {
          const anteriorTs = Date.parse(anterior.updated_at);
          const servidorTs = l?.updated_at ? Date.parse(l.updated_at) : NaN;
          if (Number.isFinite(anteriorTs) && (!Number.isFinite(servidorTs) || servidorTs < anteriorTs)) {
            next[item.profissional.id] = anterior;
            continue;
          }
        }
        next[item.profissional.id] = {
          profissional_id: item.profissional.id,
          updated_at: l?.updated_at ?? null,
          status_linha: (l?.status_linha as StatusFreq) ?? "pendente",
          dias_trabalhados: String(l?.dias_trabalhados ?? "0"),
          faltas_injustificadas: String(l?.faltas_injustificadas ?? "0"),
          atestado: String(l?.atestado ?? "0"),
          he_50: String(l?.he_50 ?? "0"),
          he_100: String(l?.he_100 ?? "0"),
          ferias_terco: String(l?.ferias_terco ?? "0"),
          ferias_integral: String(l?.ferias_integral ?? "0"),
          sal_sub_h: String(l?.sal_sub_h ?? "0"),
          adicional_noturno: String(l?.adicional_noturno ?? "0"),
          aulas_suplementares: String(l?.aulas_suplementares ?? "0"),
          sobreaviso: String(l?.sobreaviso ?? "0"),
          plantoes_extras: String(l?.plantoes_extras ?? "0"),
          incentivo: String(l?.incentivo ?? "0"),
          ferias: String(l?.ferias ?? "0"),
          licenca_premio: String(l?.licenca_premio ?? "0"),
          observacoes: l?.observacoes ?? "",
        };
      }
      return next;
    });
  }, [folha, folhaAnterior, linhasScopeKey, linhasResetNonce]);


  const folhaStatus = (folha?.frequencia_status as StatusFreq) ?? "rascunho";
  const folhaEditavel =
    folhaStatus === "rascunho" ||
    folhaStatus === "com_pendencias" ||
    folhaStatus === "rejeitada" ||
    folhaStatus === "devolvida";
  const folhaSomenteLeitura = ["aprovada", "aprovadas", "arquivada"].includes(
    String(folhaStatus).toLowerCase(),
  );

  // Mapeamento de perfis para controle de botões na interface (EFETIVOS).
  const isMaster = !!me?.is_master;
  const perfilCodigo = me?.perfil_codigo || "";
  const masterEdicaoAprovada = masterPodeEditarAprovada(isMaster, perfilCodigo);
  const isGestorPerfil = perfilCodigo === "GESTOR" || isMaster;
  const isDiretor = perfilCodigo === "DIRETOR_UNIDADE" || isMaster;

  const prazoGeralBloqueado = bloqueadoPorPrazo({
    prazo: (compSel as any)?.prazo_envio,
    perfilCodigo,
    isMaster,
  });
  const setorRetornado = (setorId?: string | null) => setorId
    ? emRetificacao(statusSetoresRaw?.find(s => s.id === setorId)?.status)
    : emRetificacao(folhaStatus);
  const setoresSelecionados = setorFilter.length ? setorFilter : (setoresOpts ?? []).map(s => String(s.id));
  const retificacaoLiberada = prazoGeralBloqueado && !isGlobalView && !compFechada &&
    perfilCodigo === "DIRETOR_UNIDADE" && (
      setoresSelecionados.some(id => setorRetornado(id)) ||
      (setorFilter.length === 0 || setorFilter.length === (setoresOpts?.length ?? 0)) && emRetificacao(folhaStatus)
    );
  const prazoBloqueado = prazoGeralBloqueado && !retificacaoLiberada;

  // Exceção Master só para lançamentos existentes em folha aprovada; o envio continua bloqueado.
  // Alinhado à grade de contratados e ao detalhe da folha: quem tem
  // frequencia.editar edita (ex.: ADMINISTRATIVO, que tem a permissão mas
  // ficava bloqueado aqui pela lista de perfis). O envio (canEnviar) segue
  // restrito a DIRETOR_UNIDADE/GESTOR/MASTER.
  const canEdit =
    !folhaAnterior &&
    !isGlobalView &&
    !prazoBloqueado &&
    !compFechada &&
    (!folhaSomenteLeitura || (masterEdicaoAprovada && statusAprovado(folhaStatus))) &&
    has("frequencia.editar");

  const linhaEditavel = (
    statusLinha: string | null | undefined,
    statusFolhaLinha?: string | null,
    setorId?: string | null,
    temRegistro = false,
  ) => {
    const s = String(statusLinha ?? "pendente").toLowerCase();
    const statusDaFolha = String(statusFolhaLinha ?? "").toLowerCase();
    const statusSetor = setorId ? statusSetoresRaw?.find(item => item.id === setorId)?.status : undefined;
    if (folhaSomenteLeitura || [statusDaFolha, s].some(v => statusAprovado(v) || statusArquivado(v))) {
      return linhaAprovadaEditavel(masterEdicaoAprovada, temRegistro, s, statusDaFolha || statusSetor || folhaStatus, folhaStatus, statusSetor);
    }
    if (prazoGeralBloqueado) return retificacaoLiberada && setorRetornado(setorId) && (!statusFolhaLinha || emRetificacao(statusFolhaLinha));
    if (isMaster) return true;
    if (folhaEditavel) return true;
    return s === "rejeitada" || s === "devolvida";
  };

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
    let status: StatusFreq | "parcialmente_enviada" = folhaStatus;
    if (geral && total > 0 && carregado) {
      if (concluidos === 0) status = "rascunho";
      else if (parcial) status = "parcialmente_enviada";
      else if (todosEnviados && setores.every((s: any) => ["aprovada", "aprovadas"].includes(String(s.status ?? "").toLowerCase()))) status = "aprovada";
      else if (todosEnviados && setores.every((s: any) => String(s.status ?? "").toLowerCase() === "arquivada")) status = "arquivada";
      else if (todosEnviados) status = "enviada";
    }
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
  }, [setoresOpts, statusSetoresRaw, isGlobalView, setorFilter, folhaStatus]);

  const temStatusSetorialParaEnviar = consolidacaoSetorial.ativo && consolidacaoSetorial.temSetores
    ? consolidacaoSetorial.carregado && !consolidacaoSetorial.todosEnviados && consolidacaoSetorial.pendentes > 0
    : (folhaStatus === "rascunho" || folhaStatus === "com_pendencias" || folhaStatus === "rejeitada" || folhaStatus === "devolvida" || ((folha?.itens ?? []) as any[]).some((it) => { const s = (it.linha as any)?.status_linha; return s === "rejeitada" || s === "devolvida"; }));
  const bloqueadaParaEnvio = consolidacaoSetorial.ativo && consolidacaoSetorial.temSetores && consolidacaoSetorial.carregado
    ? consolidacaoSetorial.todosEnviados
    : folhaSomenteLeitura;
  const canEnviar = !folhaAnterior && !isGlobalView && !compFechada && !prazoBloqueado && (!bloqueadaParaEnvio || (retificacaoLiberada && !folhaSomenteLeitura)) && !consolidacaoSetorial.parcialInvalida && (retificacaoLiberada || temStatusSetorialParaEnviar) && has("frequencia.enviar") && (isDiretor || isGestorPerfil);


  const salvarFn = useServerFn(salvarFolhaEfetivos);
  const enviarFn = useServerFn(enviarFolhaEfetivos);

  // ---------- Autosalvamento em segundo plano ----------
  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;

  const autosaveRun = useCallback(async () => {
    if (!canEditRef.current || !competenciaId || !unidadeId) return false;
    const pendentes = Object.values(linhasRef.current).filter((l) => l._dirty);
    // Nada pendente = já confirmado; não é falha de salvamento (mesmo padrão de frequencias_.$id.tsx).
    if (!pendentes.length) return true;

    const list = pendentes.map(mapLinhaPayloadEfetivos);
    const snapshot = new Map<string, string>(
      list.map((p) => [p.profissional_id, serializarPayloadSemVersao(p)]),
    );
    const versoesAtualizadas = new Map<string, string>();
    const registrarVersoes = (versoes: Array<{ profissional_id: string; updated_at: string }> | undefined) => {
      for (const versao of versoes ?? []) versoesAtualizadas.set(versao.profissional_id, versao.updated_at);
    };
    const aplicarVersoesAtualizadas = (confirmarSnapshot = false) => {
      if (!versoesAtualizadas.size) return;
      const next = { ...linhasRef.current };
      const revisadasConfirmadas: string[] = [];
      for (const [pid, updatedAt] of versoesAtualizadas) {
        const atual = next[pid];
        if (!atual) continue;
        const serialAtual = serializarPayloadSemVersao(mapLinhaPayloadEfetivos(atual));
        const snapshotConfirmado = confirmarSnapshot && serialAtual === snapshot.get(pid);
        next[pid] = snapshotConfirmado
          ? { ...atual, updated_at: updatedAt, _dirty: false }
          : { ...atual, updated_at: updatedAt };
        if (snapshotConfirmado && idsApontadosRef.current.has(pid)) revisadasConfirmadas.push(pid);
      }
      linhasRef.current = next;
      setLinhas(next);
      if (revisadasConfirmadas.length) {
        setLinhasRevisadas((prev) => {
          const novas = new Set(prev);
          revisadasConfirmadas.forEach((id) => novas.add(id));
          return novas;
        });
      }
    };

    // Quando há múltiplos setores selecionados, cada profissional deve ser
    // persistido na folha do seu próprio setor. Com zero/um setor, preserva-se
    // exatamente o comportamento anterior.
    let processadas = 0;
    if (retificacaoLiberada || (setorParam && setorParam.length > 1)) {
      const setorPorProfissional = new Map(
        ((folha?.itens ?? []) as any[]).map((it) => [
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
        registrarVersoes(result?.versoes);
        if (!result?.ok || result.processadas !== linhasLote.length || (result?.versoes?.length ?? 0) !== linhasLote.length) {
          aplicarVersoesAtualizadas();
          return false;
        }
        processadas += result.processadas;
        aplicarVersoesAtualizadas();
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
      registrarVersoes(result?.versoes);
      if (!result?.ok || result.processadas !== list.length || (result?.versoes?.length ?? 0) !== list.length) {
        aplicarVersoesAtualizadas();
        return false;
      }
      processadas = result.processadas;
      aplicarVersoesAtualizadas();
    }
    if (processadas !== list.length) {
      aplicarVersoesAtualizadas();
      return false;
    }

    // Atualiza versões confirmadas e só limpa _dirty se o conteúdo ainda for
    // igual ao snapshot enviado; edições posteriores permanecem na fila.
    aplicarVersoesAtualizadas(true);

    // A resposta bem-sucedida de salvarFn confirma a gravação das linhas no banco.
    // Atualizar os caches ativos em segundo plano evita segurar o indicador "Salvo"
    // esperando uma nova leitura de toda a folha; edições mais recentes continuam protegidas
    // pelo snapshot e pelo flag _dirty.
    void Promise.all([
      qc.invalidateQueries({
        queryKey: ["folha-efetivos", competenciaId, unidadeId],
        refetchType: "active",
      }),
      qc.invalidateQueries({
        queryKey: ["frequencia-resumo", competenciaId, unidadeId],
        refetchType: "active",
      }),
    ]).catch((error) => {
      console.error("[autosave efetivos] Falha ao atualizar consultas após gravação confirmada:", error);
    });
    return true;
  }, [competenciaId, unidadeId, setorUnico, setorParam, folha?.itens, salvarFn, qc, retificacaoLiberada]);

  // Último motivo real de recusa do servidor, para Salvar/Fechar não
  // mostrarem só texto genérico. Limpo quando o autosave confirma.
  const lastAutosaveErrorRef = useRef<string | null>(null);
  const autosave = useAutosaveFolha({
    enabled: canEdit,
    run: async () => {
      const ok = await autosaveRun();
      if (ok) lastAutosaveErrorRef.current = null;
      return ok;
    },
    delay: 300,
    onError: (error) => {
      lastAutosaveErrorRef.current =
        error instanceof Error ? error.message : null;
      toast.error(
        error instanceof Error
          ? `Falha no autosalvamento: ${error.message}`
          : "Falha no autosalvamento. As alterações continuam pendentes.",
      );
    },
  });
  const autosaveRef = useRef(autosave);
  autosaveRef.current = autosave;

  const contingencia = useFolhaContingencia({
    contexto: { usuarioId: me?.id ?? "", tipo: "efetivos", competenciaId, unidadeId, setores: setorParam ?? [] },
    enabled: canEdit,
    ready: !!folha && !folhaAnterior && !isFetching && !folhaComErro && !isGlobalView,
    checkpointEnabled: !!folha && !folhaAnterior && !isGlobalView,
    linhas,
    editavel: (id) => {
      const item = folha?.itens.find(it => it.profissional.id === id);
      return !!item && canEdit && linhaEditavel(linhas[id]?.status_linha, (item.linha as any)?.frequencia_status, item.profissional.setor_id, !!item.linha);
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

  // Navegação interna: tenta persistir antes de sair. Se falhar, pergunta ao
  // usuário e preserva a tela quando ele optar por ficar.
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

  // Fechamento/reload do navegador não permite aguardar fetch assíncrono;
  // o blocker acima registra o aviso nativo enquanto houver algo pendente.
  useEffect(() => () => {
    // Durante unmount normal, dispara uma última tentativa sem apagar a fila.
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
        linhasRef.current = {};
        setLinhas({});
        setLinhasResetNonce((nonce) => nonce + 1);
        aplicar();
      }
    },
    [temAlteracoesPendentes],
  );

  const atualizarCampoLocal = useCallback(
    (pid: string, campo: keyof LinhaState, valor: number | string) => {
      const cur = linhasRef.current[pid];
      if (!cur) return;
      const next = {
        ...linhasRef.current,
        [pid]: { ...cur, [campo]: valor, _dirty: true },
      };
      // Atualiza a fonte principal imediatamente para que refetch/realtime
      // preserve exatamente o que está sendo digitado.
      contingencia.checkpoint(linhasRef.current, next);
      linhasRef.current = next;
      setLinhas(next);
    },
    [contingencia.checkpoint],
  );

  const updateCampo = useCallback(
    (pid: string, campo: keyof LinhaState, valor: number | string) => {
      atualizarCampoLocal(pid, campo, valor);
      // Campos fora da grade numérica (observação, modal/dossiê etc.) mantêm
      // o autosave compatível já existente.
      if (campo === "observacoes") autosaveRef.current.schedule();
      else void autosaveRef.current.saveNow();
    },
    [atualizarCampoLocal],
  );

  const digitarCampoNumerico = useCallback(
    (pid: string, campo: keyof LinhaState, valor: number | string) => {
      atualizarCampoLocal(pid, campo, valor);
      // Não grava a cada tecla: apenas reinicia o debounce.
      autosaveRef.current.schedule();
    },
    [atualizarCampoLocal],
  );

  const confirmarCampoNumerico = useCallback(async () => {
    // No blur, garante que a última edição digitada foi confirmada antes de
    // considerar a célula concluída.
    await autosaveRef.current.flush();
  }, []);

  function payloadDirty(): any[] {
    return Object.values(linhas)
      .filter((l) => l._dirty)
      .map((l) => ({
        profissional_id: l.profissional_id,
        status_linha: l.status_linha,
        dias_trabalhados: l.dias_trabalhados,
        faltas_injustificadas: l.faltas_injustificadas,
        atestado: l.atestado,
        he_50: l.he_50,
        he_100: l.he_100,
        ferias_terco: l.ferias_terco,
        ferias_integral: l.ferias_integral,
        sal_sub_h: l.sal_sub_h,
        adicional_noturno: l.adicional_noturno,
        aulas_suplementares: l.aulas_suplementares,
        sobreaviso: l.sobreaviso,
        plantoes_extras: l.plantoes_extras,
        incentivo: l.incentivo,
        ferias: l.ferias,
        licenca_premio: l.licenca_premio,
        observacoes: l.observacoes || null,
      }));
  }

  /** Itens para exportação: mescla o que está digitado na grade (mesmo não salvo). */
  function itensParaExport() {
    return ((folha?.itens ?? []) as any[]).map((it) => {
      const editada = (linhas as any)[it.profissional.id];
      const base = editada
        ? { ...(it.linha ?? {}), ...editada, status_linha: editada.status_linha ?? it.linha?.status_linha ?? "pendente" }
        : (it.linha ?? null);
      
      const conf = (confMap as any)?.get?.(it.profissional.id) || { ...it.profissional, vinculo: "Efetivo" };
      const override = overrideSituacaoFolha(conf);
      
      return {
        ...it,
        lotacao: dadosLotacaoExportacao(it.profissional, it.linha, unidadesVisiveis, isGlobalView ? null : unidadeId, confMap?.get(it.profissional.id)),
        profissional: {
          ...it.profissional,
          situacao: override
        },
        linha: aplicarOverrideSituacao(base as any, override, ["dias_trabalhados"]),
      };
    });
  }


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
      // _dirty fora da fila exige saveNow(): flush() retornaria true
      // sem rodar o autosave e declararia sucesso sem gravar.
      const ok = temDirty
        ? await autosaveRef.current.saveNow()
        : await autosaveRef.current.flush();
      if (!ok) {
        throw new Error(
          lastAutosaveErrorRef.current
            ? `Não foi possível confirmar o salvamento no servidor: ${lastAutosaveErrorRef.current}`
            : "Não foi possível confirmar o salvamento no servidor.",
        );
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

      // Antes de tramitar, garante que toda edição automática pendente foi
      // confirmada pelo backend e que a grade/cache estão sincronizados.
      await confirmarPersistenciaAntesDoReenvio(
        () => temAlteracoesPendentes() || autosaveRef.current.hasPending(),
        () => autosaveRef.current.flush(),
        () => autosaveRef.current.hasPending(),
        () => autosaveRef.current.saveNow(),
      );

      return enviarFn({ data: { competencia_id: competenciaId, unidade_id: unidadeId, setor_id: setorUnico } });
    },
    onSuccess: (r: any) => {
      const profissionais = Number(r?.enviadas ?? 0);
      const folhas = Number(r?.frequencias ?? 1);
      const setores = Number(r?.setores ?? 0);
      const mensagemEnvio = r?.consolidado
        ? `Envio da unidade concluído: ${profissionais} profissionais${setores ? ` em ${setores} setores` : ""} · ${folhas} folha(s).`
        : `Enviado para aprovação: ${profissionais} profissionais · ${folhas} folha(s).`;
      toast.success(mensagemEnvio);
      setEnviarAberto(false);
      setLinhasRevisadas(new Set());
      setPendenciaAtualId(null);
      setLinhas((prev) => {
        const next: Record<string, LinhaState> = {};
        for (const [k, v] of Object.entries(prev)) next[k] = { ...v, _dirty: false };
        return next;
      });
      qc.invalidateQueries({ queryKey: ["folha-efetivos", competenciaId, unidadeId] });
      qc.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId] });
      qc.invalidateQueries({ queryKey: ["frequencias-setores-status", "efetivos", competenciaId, unidadeId] });
      qc.invalidateQueries({ queryKey: ["central-comando"] });
      qc.invalidateQueries({ queryKey: ["competencias-progresso-entregas"] });
      qc.invalidateQueries({ queryKey: ["frequencias"] });
      qc.invalidateQueries({ queryKey: ["competencia-unidades-freq"] });
      qc.invalidateQueries({ queryKey: ["aprovacoes-list"] });
      qc.invalidateQueries({ queryKey: ["frequencia"] });
      qc.invalidateQueries({ queryKey: ["linhas-retificacao-efetivos"] });
      qc.invalidateQueries({ queryKey: ["linhas-retificacao-contratados"] });
      qc.invalidateQueries({ queryKey: ["frequencia-justificativas-retificacao"] });
      qc.invalidateQueries({ queryKey: ["frequencia-historico-retificacao"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao enviar."),
  });

  const filtradas = useMemo(() => {
    const list = folha?.itens ?? [];
    return list.filter((it: any) => {
      const p = it.profissional;
      if (cargoFilter !== "todos" && p.cargo_id !== cargoFilter) return false;
      if (funcaoFilter !== "todos" && p.funcao_id !== funcaoFilter) return false;
      if (semSetorOnly && p.setor_id) return false;
      if (setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0) && !setorFilter.includes(p.setor_id || "")) return false;
      // Busca por nome/matrícula/cargo sem diferenciar acento nem caixa.
      return buscaCorresponde(busca, p.nome, p.matricula, p.cargo);
    });
  }, [folha, busca, cargoFilter, funcaoFilter, setorFilter, semSetorOnly]);

  // Enriquecimento gerencial (UI-only): usa dados já cadastrados nos
  // profissionais para derivar situação, alertas e elegibilidade.
  const idsPagina = useMemo(
    () => filtradas.map((it: any) => it.profissional.id as string),
    [filtradas],
  );
  const { data: confMap } = useConferenciaProfissionais(idsPagina);

  const linhasConferencia: Array<{ it: any; conf: ProfConferencia }> = useMemo(() => {
    return filtradas.map((it: any) => {
      const base: ProfConferencia = {
        id: it.profissional.id,
        nome: it.profissional.nome,
        matricula: it.profissional.matricula ?? null,
        cargo: it.profissional.cargo ?? null,
        funcao: it.profissional.funcao ?? null,
        setor: it.profissional.setor ?? null,
        cargo_id: it.profissional.cargo_id ?? null,
        funcao_id: it.profissional.funcao_id ?? null,
        setor_id: it.profissional.setor_id ?? null,
        vinculo: "Efetivo",
      };
      return { it, conf: mergeConferencia(base, confMap) };
    });
  }, [filtradas, confMap]);

  const profissionaisSemDias = useMemo(() => {
    const diasZeradosOuVazios = (valor: unknown) => {
      if (valor == null || String(valor).trim() === "") return true;
      return Number(String(valor).trim().replace(",", ".")) === 0;
    };
    return ((folha?.itens ?? []) as any[]).flatMap((item: any) => {
      const profissional = item.profissional;
      const linha = linhas[profissional.id] ?? item.linha ?? {};
      const situacao = derivarSituacao(mergeConferencia({
        id: profissional.id,
        status: profissional.status ?? null,
        situacao_funcional: profissional.situacao_funcional ?? null,
      } as ProfConferencia, confMap));
      if (
        !diasZeradosOuVazios(linha.dias_trabalhados) ||
        linhaPossuiLancamentoQueEvitaAlertaDias(linha) ||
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

  // Conferência pré-envio (fase 2): linhas atuais da folha, somente leitura.
  const linhasConferenciaPreEnvio = useMemo(
    () => ((folha?.itens ?? []) as any[]).map((item: any) => ({
      id: item.profissional.id,
      nome: item.profissional.nome ?? "Profissional sem nome",
      cargo: item.profissional.cargo ?? undefined,
      setor: item.profissional.setor ?? undefined,
      valores: (linhas[item.profissional.id] ?? item.linha ?? {}) as Record<string, unknown>,
    })),
    [folha, linhas],
  );

  const linhasApontadasCount = useMemo(
    () => contarLinhasComApontamento(linhasConferencia.map(({ it }) => it.linha)),
    [linhasConferencia],
  );

  const linhasFinais = useMemo(
    () =>
      linhasConferencia.filter(x => (situacaoFilter === "todas" || derivarSituacao(x.conf) === situacaoFilter)
        && (!pendingOnly || linhaTemApontamento(x.it.linha))),
    [linhasConferencia, situacaoFilter, pendingOnly],
  );
  const linhasApontadasVisiveis = linhasFinais
    .filter(({ it }) => linhaTemApontamento(it.linha))
    .map(({ it }) => it.profissional.id);
  const indicePendenciaEncontrada = linhasApontadasVisiveis.indexOf(pendenciaAtualId ?? "");
  const posicaoPendenciaAtual = linhasApontadasVisiveis.length
    ? (indicePendenciaEncontrada >= 0 ? indicePendenciaEncontrada : 0) + 1
    : 0;

  const rowsConf = useMemo(() => linhasConferencia.map((x) => x.conf), [linhasConferencia]);

  const filtrosAtivos = [busca.trim().length > 0, cargoFilter !== "todos", funcaoFilter !== "todos",
    setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0), semSetorOnly, situacaoFilter !== "todas", pendingOnly].filter(Boolean).length;
  const limparFiltros = () => {
    void trocarContextoComFlush(() => {
      setBusca(""); setCargoFilter("todos"); setFuncaoFilter("todos");
      setSetorFilter([]); setSemSetorOnly(false); setSituacaoFilter("todas"); setPendingOnly(false);
      void navigate({ to: sheetPath, search: { ...search, setorId: undefined, setores: undefined }, replace: true });
    });
  };

  const canView = has("frequencia.visualizar");

  const openDossie = useCallback((p: ProfConferencia) => {
    setDossieProf(p);
    setDossieOpen(true);
  }, []);

  /* ------- ERP grid: derivados de UI (sem impacto em back-end) ------- */


  const gridLayout = useMemo(() => getFrequencyGridLayout("efetivos", compact), [compact]);
  const colKeysAll = useMemo(() => gridLayout.launch.map((column) => column.key), [gridLayout]);
  const rowIdsAll = useMemo(
    () => linhasFinais.map((x: any) => x.it.profissional.id as string),
    [linhasFinais],
  );
  const colCount = 3 + gridLayout.launch.length + gridLayout.auxiliary.length + 1;

  /* Totais por campo (rodapé) e agregados p/ KPIs (topo) */
  const totCampo = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const k of colKeysAll) acc[k] = 0;
    for (const { it } of linhasFinais) {
      const l = linhas[it.profissional.id];
      if (!l) continue;
      for (const k of colKeysAll) {
        const v = (l as any)[k];
        acc[k] += Number(normalizarParaSoma(v));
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
      totalPlantoes: totCampo.plantoes_extras ?? 0,
      totalFaltas: totCampo.faltas_injustificadas ?? 0,
    };
  }, [rowsConf, totCampo]);

  const pasteContext = JSON.stringify([competenciaId, unidadeId, [...setorFilterValido].sort()]);
  useEffect(() => {
    setPastePlan(null);
    setCopyPlan(null);
    setSelecionados(new Set());
  }, [pasteContext]);
  const pasteEditable = (id: string) => {
    const item = folha?.itens.find(it => it.profissional.id === id);
    return !!item && canEdit && linhaEditavel(linhasRef.current[id]?.status_linha, (item.linha as any)?.frequencia_status, item.profissional.setor_id, !!item.linha);
  };
  const handlePaste = (rowId: string, field: string, matrix: string[][]) => {
    if (matrix.reduce((total, row) => total + row.length, 0) > 5000) {
      toast.error("Cole até 5.000 células por vez para conferir o preenchimento.");
      return;
    }
    const plan = planFrequencyPaste({ context: pasteContext, rowId, field, matrix,
      rowIds: rowIdsAll, fields: colKeysAll, rows: linhasRef.current, editable: pasteEditable, normalize: normalizarParaSoma });
    if (!plan.changes.length) { toast.info("Nenhuma alteração em células editáveis nesta seleção."); return; }
    setPastePlan(plan);
  };
  const confirmarColagem = () => {
    if (!pastePlan) return;
    try {
      const before = linhasRef.current;
      const next = applyFrequencyPaste(pastePlan, pasteContext, before, pasteEditable);
      contingencia.checkpoint(before, next);
      linhasRef.current = next;
      setLinhas(next);
      setPastePlan(null);
      setSelecionados(new Set());
      void autosaveRef.current.saveNow();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível aplicar a colagem."); }
  };

  /* ----- Melhorias profissionais: lote, mês anterior e atalhos ----- */
  // Copiar mês anterior / lote: em mês fechado ou folha somente leitura a
  // barra continua visível e desabilitada, com o motivo (não some).
  const motivoLoteIndisponivel = canEdit
    ? null
    : carregandoContexto
      ? "Atualizando unidade, competência ou setor: aguarde a nova folha carregar para copiar o mês anterior ou lançar em lote."
      : compFechada
        ? "Competência encerrada, em modo somente leitura: copiar o mês anterior e lançar em lote ficam desabilitados."
        : folhaSomenteLeitura
          ? "Folha aprovada ou arquivada, em modo somente leitura: copiar o mês anterior e lançar em lote ficam desabilitados."
          : prazoBloqueado
            ? "Prazo de envio encerrado: copiar o mês anterior e lançar em lote ficam desabilitados."
            : isGlobalView
              ? "Visão consolidada de todas as unidades, somente para consulta: selecione uma unidade para copiar o mês anterior ou lançar em lote."
              : null;
  const visiveisEditaveis = rowIdsAll.filter((id) => pasteEditable(id));
  const selecionadosVisiveis = rowIdsAll.filter((id) => selecionados.has(id));
  const compAnterior = competenciaAnterior(competencias, compSel);
  const rotuloMesAnterior = compAnterior
    ? `${String(compAnterior.mes).padStart(2, "0")}/${compAnterior.ano}`
    : null;
  const camposCopiaEfetivos = CAMPOS_COPIA_MES_ANTERIOR.efetivos;
  const rotulosCamposCopia = camposCopiaEfetivos
    .map((key) => [...CAMPOS_OFICIAIS, ...CAMPOS_SMS].find((c) => c.key === key)?.label ?? key)
    .join(", ");

  const aplicarLote = (campo: string, valor: string) => {
    const plan = planBulkLaunch({
      context: pasteContext,
      rowIds: selecionadosVisiveis,
      field: campo,
      value: valor,
      rows: linhasRef.current,
      editable: pasteEditable,
    });
    if (!plan.changes.length) {
      toast.info(
        plan.inalterados > 0
          ? "Os selecionados já têm esse valor; nada para lançar."
          : "Nenhum selecionado editável para lançar.",
      );
      return;
    }
    // Mesma conferência da colagem: nada grava antes de confirmar.
    setPastePlan(plan);
  };

  const copiarMesAnterior = async () => {
    if (!compAnterior || !rotuloMesAnterior || !canEdit || isGlobalView) return;
    setCopiandoMesAnterior(true);
    try {
      // Somente leitura direta (RLS do usuário): listarFolhaEfetivos criaria
      // o cabeçalho da folha anterior se ela não existisse.
      const { data: folhasAnt, error: folhasErr } = await supabase
        .from("frequencias")
        .select("id, competencia_unidades!inner(competencia_id, unidade_id)")
        .eq("tipo", "efetivos")
        .eq("competencia_unidades.competencia_id", compAnterior.id)
        .eq("competencia_unidades.unidade_id", unidadeId)
        .is("deleted_at", null);
      if (folhasErr) throw folhasErr;
      const folhaIdsAnt = ((folhasAnt ?? []) as any[]).map((f) => f.id as string);
      if (!folhaIdsAnt.length) {
        toast.info(`Não há folha de efetivos em ${rotuloMesAnterior} nesta unidade.`);
        return;
      }
      const origem = new Map<string, Record<string, unknown>>();
      const colunas = ["profissional_id", ...camposCopiaEfetivos].join(", ");
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("frequencia_profissional")
          .select(colunas)
          .in("frequencia_id", folhaIdsAnt)
          .is("deleted_at", null)
          .order("updated_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) throw error;
        for (const linhaAnt of (data ?? []) as any[]) {
          // Folhas irmãs (geral/setores): a mais recente vence, como na leitura da folha.
          origem.set(linhaAnt.profissional_id, linhaAnt);
        }
        if (!data || data.length < 1000) break;
      }
      const plan = planCopyPreviousMonth({
        context: pasteContext,
        rowIds: rowIdsAll,
        fields: camposCopiaEfetivos,
        rows: linhasRef.current,
        source: origem,
        editable: pasteEditable,
      });
      if (!plan.comOrigem) {
        toast.info(`Nenhum profissional visível tem lançamento em ${rotuloMesAnterior}.`);
        return;
      }
      setCopyPlan(plan);
    } catch (error) {
      toast.error(error instanceof Error ? `Falha ao buscar o mês anterior: ${error.message}` : "Falha ao buscar o mês anterior.");
    } finally {
      setCopiandoMesAnterior(false);
    }
  };

  const escolherCopiaMesAnterior = (modo: "seguro" | "completo") => {
    if (!copyPlan) return;
    const plan = modo === "seguro" ? copyPlan.seguro : copyPlan.completo;
    setCopyPlan(null);
    if (!plan.changes.length) {
      toast.info("Nada para copiar: os valores já estão iguais aos do mês anterior.");
      return;
    }
    // Conferência detalhada atual → novo antes de gravar (mesma da colagem).
    setPastePlan(plan);
  };

  const atalhoLancamento = (rowId: string, colKey: string, acao: AcaoAtalhoGrade) => {
    if (!pasteEditable(rowId)) return;
    const linha = linhasRef.current[rowId];
    if (!linha) return;
    if (acao === "dias-do-mes") {
      if (!compSel) return;
      const item = folha?.itens.find((it: any) => it.profissional.id === rowId);
      const conf = mergeConferencia(
        { id: rowId, status: item?.profissional.status ?? null, situacao_funcional: (item?.profissional as any)?.situacao_funcional ?? null } as ProfConferencia,
        confMap,
      );
      if (overrideSituacaoFolha(conf)) {
        toast.info("Profissional em situação que substitui os dias (férias/licença/afastamento): dias não lançados.");
        return;
      }
      updateCampo(rowId, "dias_trabalhados", String(DIAS_MES_COMERCIAL));
    } else if (acao === "falta-mais-um") {
      updateCampo(rowId, "faltas_injustificadas", String(normalizarParaSoma(linha.faltas_injustificadas) + 1));
    } else {
      const indice = rowIdsAll.indexOf(rowId);
      if (indice <= 0) return;
      const valorAcima = (linhasRef.current[rowIdsAll[indice - 1]] as any)?.[colKey];
      if (typeof valorAcima !== "string" && typeof valorAcima !== "number") return;
      updateCampo(rowId, colKey as keyof LinhaState, valorAcima);
    }
  };



  function focarLinha(rowId: string) {
    const tr = document.querySelector<HTMLTableRowElement>(
      `.erp-grid tr[data-row-id="${rowId.replace(/"/g, "")}"]`,
    );
    tr?.scrollIntoView({ block: "center", behavior: "smooth" });
    tr?.querySelector<HTMLInputElement>(".erp-cell-input")?.focus();
  }

  const navegarPendencia = (direcao: -1 | 1) => {
    const indiceAtual = linhasApontadasVisiveis.indexOf(pendenciaAtualId ?? "");
    const proximo = indiceProximaPendencia(linhasApontadasVisiveis.length, indiceAtual, direcao);
    if (proximo === null) return;
    const profissionalId = linhasApontadasVisiveis[proximo];
    setPendenciaAtualId(profissionalId);
    focarLinha(profissionalId);
  };

  const professionalNavigation = useConfirmedNavigation({
    items: linhasFinais.map(item => item.conf), currentId: dossieProf?.id,
    select: setDossieProf, flush: () => (temAlteracoesPendentes() ? autosaveRef.current.saveNow() : autosaveRef.current.flush()),
  });

  const [selectedRowId] = useSelectedErpRow();

  if (!canView) {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold mb-2">Acesso negado</h1>
        <p className="text-muted-foreground">Você não tem permissão para visualizar frequências.</p>
      </div>
    );
  }

  const itemDossie = dossieProf ? folha?.itens?.find(it => it.profissional.id === dossieProf.id) : undefined;
  const statusDossie = itemDossie?.linha?.status_linha;
  const setorDossie = itemDossie?.profissional.setor_id;
  const statusSetorDossie = setorDossie ? statusSetoresRaw?.find(s => s.id === setorDossie)?.status : undefined;
  const edicaoAdministrativaDossie = masterEdicaoAprovada && (
    statusAprovado(folhaStatus) || statusAprovado(statusDossie) || statusAprovado(statusSetorDossie) || statusAprovado((itemDossie?.linha as any)?.frequencia_status)
  );
  const podeEditarFluxoDossie = canEdit && !folhaSomenteLeitura && !edicaoAdministrativaDossie;
  const podeEditarDadosDossie = !!itemDossie && canEdit && linhaEditavel(statusDossie, (itemDossie.linha as any)?.frequencia_status, setorDossie, !!itemDossie.linha);
  const profissionalHistorico = dossieProf ? {
    id: dossieProf.id,
    nome_completo: dossieProf.nome ?? "Profissional",
    matricula: dossieProf.matricula ?? null,
    status: dossieProf.status ?? dossieProf.situacao_funcional ?? "ativo",
    unidade_id: dossieProf.unidade_id ?? unidadeId ?? null,
    setor_id: dossieProf.setor_id ?? null,
    cargos: dossieProf.cargo ? { nome: dossieProf.cargo } : null,
    funcoes: dossieProf.funcao ? { nome: dossieProf.funcao } : null,
    setores: dossieProf.setor ? { nome: dossieProf.setor } : null,
    unidades: { nome: unidadesVisiveis.find((u: any) => String(u.id) === String(dossieProf.unidade_id ?? unidadeId))?.nome ?? "Unidade não informada" },
    vinculos: { nome: dossieProf.vinculo ?? "Efetivo", natureza: dossieProf.vinculo_natureza ?? "Estatutário" },
  } : null;
  const statusAtualHistorico = String((itemDossie?.linha as any)?.status_linha ?? folhaStatus);
  const competenciaLabelDossie = compSel
    ? `${String(compSel.mes ?? "").padStart(2, "0")}/${compSel.ano ?? ""}`
    : "Competência não identificada";

  const handleExportarPdfOficial = async () => {
    try {
      const itensExportacao = itensParaExport();
      const unidadeNome = isGlobalView
        ? "TODAS AS UNIDADES"
        : (unidadesVisiveis.find((u: any) => u.id === unidadeId)?.nome ?? "UNIDADE");
      const unidadesAgrupadas = new Map<string, UnidadeFolha>();
      const grupos = new Map<string, UnidadeFolha["grupos"][number]>();
      let seq = 1;
      for (const it of itensExportacao as any[]) {
        const lot = it.lotacao;
        const chaveUnidade = lot.unidadeId || "sem-unidade";
        let unidade = unidadesAgrupadas.get(chaveUnidade);
        if (!unidade) {
          unidade = {
            codigo_unidade: "1.18.XXX",
            nome_unidade: lot.unidadeNome || (isGlobalView ? "UNIDADE NÃO IDENTIFICADA" : unidadeNome),
            sigla_unidade: lot.unidadeSigla,
            grupos: [],
          };
          unidadesAgrupadas.set(chaveUnidade, unidade);
        }
        const chaveSetor = JSON.stringify([chaveUnidade, lot.setorId || null]);
        let grupo = grupos.get(chaveSetor);
        if (!grupo) {
          grupo = {
            codigo_setor: String(seq++),
            nome_setor: lot.setorNome || unidade.nome_unidade,
            sigla_setor: lot.setorSigla || (!lot.setorNome ? lot.unidadeSigla : null),
            itens: [],
          };
          grupos.set(chaveSetor, grupo);
          unidade.grupos.push(grupo);
        }
        const l = it.linha ?? {};
        grupo.itens.push({
          profissional: it.profissional,
          totais: {
            dias_trabalhados: valorCelula(l.dias_trabalhados ?? 0),
            dias_falta: valorCelula(l.faltas_injustificadas ?? 0),
            atestado: valorCelula(l.atestado ?? 0),
            maternidade: 0,
            he_50: valorCelula(l.he_50 ?? 0),
            he_100: valorCelula(l.he_100 ?? 0),
            ferias_terco: valorCelula(l.ferias_terco ?? 0),
            ferias_integral: valorCelula(l.ferias_integral ?? 0),
            sal_sub_h: valorCelula(l.sal_sub_h ?? 0),
            adicional_noturno: valorCelula(l.adicional_noturno ?? 0),
            aulas_suplementares: valorCelula(l.aulas_suplementares ?? 0),
            plantao: valorCelula(l.plantoes_extras ?? 0),
            sobreaviso: valorCelula(l.sobreaviso ?? 0),
            incentivo: valorCelula(l.incentivo ?? 0),
          },
        });
      }
      const unidadesInput: UnidadeFolha[] = [...unidadesAgrupadas.values()];
      const { gerarFolhaEfetivosOficial } = await import("@/lib/pdf-folha-efetivos-oficial");
      await gerarFolhaEfetivosOficial({
        compacto: pdfCompacto,
        competencia: {
          mes: compSel?.mes ?? 1,
          ano: compSel?.ano ?? new Date().getFullYear(),
        },
        unidades: unidadesInput,
        emitidoPor: me?.nome_completo ?? me?.email ?? "SISTEMA",
        unidadeId: unidadeId ?? null,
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
  };
  const handleExportarExcelOficial = async () => {
    try {
      const itensExportacao = itensParaExport();
      const unidadeNome = isGlobalView
        ? "TODAS AS UNIDADES"
        : (unidadesVisiveis.find((u: any) => u.id === unidadeId)?.nome ?? "UNIDADE");
      const { gerarExcelFolhaEfetivos } = await import("@/lib/excel-folha-efetivos");
      await gerarExcelFolhaEfetivos({
        competencia: {
          mes: compSel?.mes ?? 1,
          ano: compSel?.ano ?? new Date().getFullYear(),
        },
        unidadeNome,
        itens: (itensExportacao as any[]).map((it) => ({
          profissional: it.profissional,
          lotacao: it.lotacao,
          linha: it.linha ?? null,
        })),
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
  };

  return (
    <div className="frequency-sheet space-y-2 p-1 sm:p-2 md:p-3">
      {showWorkspaceNav && <FrequencyWorkspaceNav active="efetivos" competenciaId={competenciaId} unidadeId={unidadeId} setores={setorFilterValido} />}
      {!contextManaged && <FolhaBreadcrumb current="Folha Pagamento — Efetivos" />}
      <BannerRecuperacaoContingencia {...contingencia} />
      {canEdit && masterEdicaoAprovada && (statusAprovado(folhaStatus) || statusSetoresRaw?.some(s => statusAprovado(s.status))) && (
        <div role="status" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          <strong>Edição administrativa — folha aprovada.</strong> Os lançamentos existentes na folha aprovada podem ser corrigidos na grade sem reabrir a folha; a aprovação original é preservada.
        </div>
      )}
      {!carregandoContexto && (retificacaoLiberada || emRetificacao(folhaStatus)) && (
        <div role="status" className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.055] p-3 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p>{MSG_RETIFICACAO} {retificacaoLiberada && "Os setores não devolvidos permanecem bloqueados."}</p>
            <p className="mt-1 text-xs">
              {progressoRetificacao.total > 0
                ? `${progressoRetificacao.revisadas} de ${progressoRetificacao.total} pendências revisadas · ${progressoRetificacao.pendentes} pendente(s) de ajuste.`
                : "Nenhuma pendência de retificação identificada nesta folha."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <span className="text-xs tabular-nums" aria-live="polite">
              {linhasApontadasVisiveis.length > 0 ? `Pendência ${posicaoPendenciaAtual} de ${linhasApontadasVisiveis.length}` : "Sem pendências visíveis"}
            </span>
            <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={!linhasApontadasVisiveis.length} onClick={() => navegarPendencia(-1)}>Anterior</Button>
            <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={!linhasApontadasVisiveis.length} onClick={() => navegarPendencia(1)}>Próxima</Button>
            <Button type="button" size="sm" variant={pendingOnly ? "default" : "outline"} aria-pressed={pendingOnly}
              disabled={linhasApontadasCount === 0 && !pendingOnly} onClick={() => setPendingOnly((current) => !current)}>
              {pendingOnly ? "Mostrar todos" : `Filtrar pendências (${linhasApontadasCount})`}
            </Button>
          </div>
        </div>
      )}
      {folha?.frequencia_id && !carregandoContexto && (
        <HistoricoRetificacao frequenciaIds={[folha.frequencia_id]} />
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
      {folhaComErro && (
        <div className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {folhaErro instanceof Error
                ? folhaErro.message
                : "Não foi possível carregar a folha de efetivos."}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void recarregarFolha()}>
            Tentar novamente
          </Button>
        </div>
      )}
      <FrequencyContextBar
        tipo="efetivos"
        usuarioId={me?.id ?? null}
        competencias={competencias ?? []}
        competenciaId={competenciaId}
        competenciaAtualId={compAtiva?.id ?? null}
        onCompetencia={(id) => void trocarContextoComFlush(() => {
          setCompetenciaId(id);
          if (contextManaged) void navigate({ to: sheetPath, search: frequencyContextSearch(search, { competenciaId: id }), replace: true });
        })}
        unidades={unidadesVisiveis}
        unidadeId={unidadeId}
        onUnidade={(id) => void trocarContextoComFlush(() => {
          setSemSetorOnly(false);
          setUnidadeId(id);
          if (contextManaged) void navigate({ to: sheetPath, search: frequencyContextSearch(search, { unidadeId: id }), replace: true });
        })}
        podeTodasUnidades={isGlobal}
        unidadeTravada={!isGlobal && unidadesVisiveis.length <= 1}
        setores={(setoresOpts ?? []).map((s: any) => ({
          id: String(s.id),
          nome: String(s.nome ?? "Setor sem nome"),
          status: statusSetoresRaw?.find((item) => item.id === String(s.id))?.status ?? null,
        }))}
        setoresSelecionados={setorFilterValido}
        onSetores={(v) => void trocarContextoComFlush(() => { setSemSetorOnly(false); setSetorFilter(v); void navigate({ to: sheetPath, search: contextManaged ? { ...search, setorId: undefined, setores: v } : { ...search, setorId: undefined, setores: undefined }, replace: true }); })}
        semSetorAtivo={semSetorOnly}
        onSemSetor={() => void trocarContextoComFlush(() => { setSemSetorOnly(true); setSetorFilter([]); void navigate({ to: sheetPath, search: contextManaged ? { ...search, setorId: undefined, setores: [] } : { ...search, setorId: undefined, setores: undefined }, replace: true }); })}
        contagemPorSetor={contagemAnterior ? null : contagemProfissionais?.porSetor ?? null}
        profissionaisSemSetor={!contagemAnterior && consultaSemSetorConcluida ? profissionaisSemSetor : null}
        totalProfissionaisUnidade={!contagemAnterior && consultaSemSetorConcluida ? contagemProfissionais?.total ?? null : null}
        setorIndisponivel={isGlobalView}
      />
      {carregandoContexto && (
        <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
          <span className="frequency-grid-state-spinner" aria-hidden="true" />
          <span>
            <strong>Atualizando unidade, competência ou setor…</strong>{" "}
            {linhasFinais.length > 0
              ? "Exibindo a leitura anterior apenas para consulta; a edição fica pausada até a nova folha carregar."
              : "Buscando os profissionais do contexto selecionado."}
          </span>
        </div>
      )}
      <header className="frequency-sheet-command-header frequency-sheet-command-header--modern">
        <div className="frequency-sheet-command-context flex min-w-0 flex-wrap items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 shrink-0 text-primary" />
          <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">Folha — Efetivos</h1>
        </div>
        <div className="frequency-sheet-command-actions flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          <AutosaveBadge status={autosave.status} onRetry={autosave.retry} />
          <div className="frequency-sheet-header-status flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-background px-3 py-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status da Unidade:</span>
          <StatusBadge domain="frequencia" value={consolidacaoSetorial.status} />
          {consolidacaoSetorial.status === "parcialmente_enviada" && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {consolidacaoSetorial.concluidos} de {consolidacaoSetorial.total} setores enviados
            </span>
          )}
        </div>
          <Button className="h-9 rounded-lg px-3 text-xs" variant="outline" onClick={() => mSalvar.mutate()} disabled={!canEdit || mSalvar.isPending}><Save className="mr-1.5 h-3.5 w-3.5" /> Salvar</Button>
          <Button className="h-9 rounded-lg px-3 text-xs" onClick={() => setEnviarAberto(true)} disabled={!canEnviar || mEnviar.isPending || !folha?.itens?.length} title={consolidacaoSetorial.todosEnviados ? "Todos os setores desta unidade já foram enviados para análise." : undefined}><Send className="mr-1.5 h-3.5 w-3.5" /> Enviar</Button>
        </div>
      </header>

      <BannerReabrirFolha
        edicaoAdministrativa={canEdit && masterEdicaoAprovada}
        visivel={!carregandoContexto && String(folhaStatus) === "aprovada" && (isMaster || perfilCodigo === "GESTOR")}
        frequenciaId={folha?.frequencia_id ?? null}
        tipo="efetivos"
      />

      {compFechada && (
        <div className="rounded-md border border-warning/40 bg-warning-soft text-warning-soft-foreground text-sm px-3 py-2">
          Competência encerrada — folha em modo somente leitura.
        </div>
      )}

      {/* Painel gerencial (UI-only) */}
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
      <section aria-label="Conferência geral da folha" className="frequency-kpi-panel">
        <KpiFolhaBar k={kpi} className="w-full flex-1" atualizando={carregandoContexto} />
        
      </section>

      <section aria-label="Filtros da folha de efetivos" className="frequency-open-filters frequency-filter-panel">
        <div className="frequency-filter-panel-heading">
          <div className="min-w-0">
            <span className="frequency-section-eyebrow">Filtros da folha</span>
            <p className="frequency-section-description">Localize profissionais e refine os resultados da competência atual.</p>
          </div>
        </div>
        <div className="frequency-filter-panel-toolbar">
          <div className="frequency-filter-search">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="busca-efetivos-grade" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, matrícula ou cargo" className="h-10 w-full rounded-lg bg-background pl-8 pr-9 text-sm" aria-label="Buscar profissional" title="Buscar por nome, matrícula ou cargo (Ctrl+K). O termo encontrado fica destacado na grade." />
            {!busca && <BuscaShortcutHint />}
            {busca.length > 0 && (
              <button type="button" className="frequency-filter-search-clear" aria-label="Limpar busca" title="Limpar busca" onClick={() => setBusca("")}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="frequency-filter-results-actions">
            <span className="frequency-filter-results" role="status" aria-live="polite">
              {filtrosAtivos} {filtrosAtivos === 1 ? "filtro ativo" : "filtros ativos"} · {carregandoContexto
                ? linhasFinais.length > 0
                  ? `atualizando… leitura anterior com ${linhasFinais.length} ${linhasFinais.length === 1 ? "profissional" : "profissionais"}`
                  : "atualizando profissionais…"
                : `${linhasFinais.length} ${linhasFinais.length === 1 ? "profissional exibido" : "profissionais exibidos"}`}
            </span>
            <Button type="button" size="sm" variant="outline" className="h-9 shrink-0 rounded-lg px-3 text-xs" onClick={limparFiltros} disabled={filtrosAtivos === 0}>Limpar filtros</Button>
          </div>
        </div>
        <div className="frequency-filter-grid grid gap-3 sm:grid-cols-2">
          <div className="frequency-filter-field min-w-0 space-y-1">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cargo</label>
            <Select value={cargoFilter} onValueChange={setCargoFilter}>
              <SelectTrigger aria-label="Filtrar por cargo" className="h-9 rounded-lg text-xs"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todos os cargos</SelectItem>{cargosOpts?.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="frequency-filter-field min-w-0 space-y-1">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Função</label>
            <Select value={funcaoFilter} onValueChange={setFuncaoFilter}>
              <SelectTrigger aria-label="Filtrar por função" className="h-9 rounded-lg text-xs"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todas as funções</SelectItem>{funcoesOpts?.map((f: any) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="frequency-filter-section">
          <div className="frequency-filter-section-label">Situação funcional</div>
          <SituacaoFilter value={situacaoFilter} onChange={setSituacaoFilter} className="gap-2" />
        </div>
      </section>

      {/* Gestão restrita ao Master: não remove o cadastro, apenas este lançamento da competência. */}

      {filtroSetorAtivo && !contagemAnterior && consultaSemSetorConcluida && profissionaisSemSetor > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <span className="font-semibold">Aviso de lotação:</span>
          <span>
            Esta unidade possui <strong>{profissionaisSemSetor}</strong>{" "}
            {profissionaisSemSetor === 1
              ? "profissional efetivo sem setor cadastrado que aparece apenas na visualização Geral."
              : "profissionais efetivos sem setor cadastrado que aparecem apenas na visualização Geral."}{" "}
            Limpe o filtro de setor para consultá-los. Nenhum dado foi perdido.
          </span>
        </div>
      )}

      {/* Gestão restrita ao Master: não remove o cadastro, apenas este lançamento da competência. */}
      {!carregandoContexto && !isGlobalView && unidadeId && me?.is_master && compSel?.status === "aberta" && ["rascunho", "com_pendencias", "rejeitada", "devolvida"].includes(String(folhaStatus)) && <ExclusoesCompetenciaDialog
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        linhas={(folha?.itens ?? []).map((item: any) => ({
          profissional: { id: item.profissional.id, nome: item.profissional.nome, matricula: item.profissional.matricula, setor: item.profissional.setor },
          linhaId: item.linha?.id ?? null,
        }))}
      />}

      {/* Grade ERP — cabeçalho fixo, colunas congeladas, digitação rápida */}
      <FrequencyGridTools atualizando={carregandoContexto} compact={compact} onCompactChange={setCompact} pendingOnly={pendingOnly} onPendingChange={setPendingOnly} pdfCompact={pdfCompacto} onPdfCompactChange={setPdfCompacto} count={linhasFinais.length} totalCount={linhasConferencia.length} issueCount={linhasApontadasCount} issuePositionLabel={linhasApontadasVisiveis.length > 0 ? `Pendência ${posicaoPendenciaAtual} de ${linhasApontadasVisiveis.length}` : "Sem pendências visíveis"} onPreviousIssue={linhasApontadasVisiveis.length ? () => navegarPendencia(-1) : undefined} onNextIssue={linhasApontadasVisiveis.length ? () => navegarPendencia(1) : undefined}
        actions={<DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" className="h-9 rounded-lg px-3 text-xs" disabled={carregandoContexto || !competenciaId || !unidadeId}><FileDown className="mr-1.5 h-3.5 w-3.5" /> Exportar</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52"><DropdownMenuLabel>Exportar folha</DropdownMenuLabel>
            <DropdownMenuItem disabled={carregandoContexto || !competenciaId || !unidadeId} onSelect={() => void handleExportarPdfOficial()}><FileDown className="mr-2 h-4 w-4" /> PDF Oficial</DropdownMenuItem>
            <DropdownMenuItem disabled={carregandoContexto || !competenciaId || !unidadeId} onSelect={() => void handleExportarExcelOficial()}><FileSpreadsheet className="mr-2 h-4 w-4" /> Planilha Excel</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      />
      <FrequencyBulkBar
        campos={[...CAMPOS_OFICIAIS, ...CAMPOS_SMS]}
        totalSelecionados={selecionadosVisiveis.length}
        totalVisiveis={rowIdsAll.length}
        podeEditar={canEdit && !isGlobalView && !!folha}
        motivoIndisponivel={motivoLoteIndisponivel}
        copiando={copiandoMesAnterior}
        rotuloMesAnterior={rotuloMesAnterior}
        onSelecionarVisiveis={() => setSelecionados(new Set(visiveisEditaveis))}
        onLimparSelecao={() => setSelecionados(new Set())}
        onAplicarLote={aplicarLote}
        onCopiarMesAnterior={() => void copiarMesAnterior()}
      />
      <CopyPreviousMonthDialog
        plano={copyPlan}
        rotuloMesAnterior={rotuloMesAnterior ?? ""}
        camposCopiados={rotulosCamposCopia}
        onCancel={() => setCopyPlan(null)}
        onChoose={escolherCopiaMesAnterior}
      />
      <FrequencyPasteReview plan={pastePlan} onCancel={() => setPastePlan(null)} onConfirm={confirmarColagem}
        rowName={id => folha?.itens?.find(it => it.profissional.id === id)?.profissional.nome ?? "Profissional"}
        fieldName={field => [...CAMPOS_OFICIAIS, ...CAMPOS_SMS].find(column => column.key === field)?.label ?? field} />
      <div key={linhasScopeKey} translate="no" className={`erp-grid frequency-grid-viewport notranslate ${carregandoContexto ? "opacity-70" : ""}`} data-density={compact ? "compact" : "normal"} tabIndex={0} aria-busy={carregandoContexto || undefined} aria-label="Grade de frequência com rolagem horizontal">
        <ErpGridProvider rowIds={rowIdsAll} colKeys={colKeysAll} onPaste={handlePaste} onQuickLaunch={canEdit && !isGlobalView ? atalhoLancamento : undefined}>
          <table>
            <caption className="sr-only">
              Folha de frequência de profissionais efetivos, com lançamentos oficiais, controles da SMS, observações e situação das linhas.
            </caption>
            <thead>
              <tr>
                <th scope="col"
                  className="erp-sticky frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  style={{ textAlign: "left", left: L.matricula, width: 85 }}
                  rowSpan={2}
                >
                  Matrícula
                </th>
                <th scope="col"
                  className="erp-sticky erp-sticky-primary frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  style={{ textAlign: "left", left: L.nome, width: 230 }}
                  rowSpan={2}
                >
                  <SelecaoVisiveisCheckbox
                    totalVisiveis={visiveisEditaveis.length}
                    totalSelecionados={visiveisEditaveis.filter((id) => selecionados.has(id)).length}
                    disabled={!canEdit || isGlobalView}
                    onToggleTodos={(selecionar) => setSelecionados(selecionar ? new Set(visiveisEditaveis) : new Set())}
                  />
                  Profissional
                </th>
                <th scope="col"
                  className={`erp-sticky frequency-grid-header-base font-bold text-xs uppercase tracking-wider ${compact ? "erp-sticky-last" : ""}`}
                  style={{ textAlign: "left", left: L.situacao, width: 110 }}
                  rowSpan={2}
                >
                  Situação
                </th>
{!compact && (<>                <th scope="col"
                  className="erp-sticky erp-sticky-last frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  style={{ textAlign: "right", left: L.proj, width: 60 }}
                  rowSpan={2}
                >
                  Proj
                </th>
                <th scope="col"
                  className="frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  style={{ textAlign: "right" }}
                  rowSpan={2}
                >
                  H.P
                </th>
                <th scope="col"
                  className="frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  style={{ textAlign: "right" }}
                  rowSpan={2}
                >
                  C.H
                </th>
                <th scope="col"
                  className="frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  style={{ textAlign: "right" }}
                  rowSpan={2}
                >
                  Jorn
                </th>
</>)}
                <th scope="colgroup"
                  className="frequency-grid-header-official font-bold text-xs uppercase tracking-wider"
                  colSpan={CAMPOS_OFICIAIS.length}
                  style={{ textAlign: "center" }}
                >
                  Lançamentos — Modelo Oficial
                </th>

                <th scope="colgroup"
                  className="frequency-grid-header-sms font-bold text-xs uppercase tracking-wider"
                  colSpan={CAMPOS_SMS.length}
                  style={{ textAlign: "center" }}
                >
                  Controles SMS
                </th>

{!compact && (<>                <th scope="col"
                  className="frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  rowSpan={2}
                  style={{ textAlign: "left", minWidth: 168 }}
                >
                  Observações
                </th>
</>)}
                <th scope="col"
                  className="frequency-grid-header-base font-bold text-xs uppercase tracking-wider"
                  rowSpan={2}
                  style={{ textAlign: "center" }}
                >
                  Status
                </th>
              </tr>
              <tr>
                {CAMPOS_OFICIAIS.map((c) => (
                  <th scope="col"
                    key={c.key}
                    className="frequency-grid-header-official-sub px-1 font-bold text-xs leading-tight w-[54px] min-w-[54px]"
                    style={{ textAlign: "right" }}
                  >
                    {c.label}
                  </th>
                ))}
                {CAMPOS_SMS.map((c) => (
                  <th scope="col"
                    key={c.key}
                    className="frequency-grid-header-sms-sub px-1 font-bold text-xs leading-tight w-[54px] min-w-[54px]"
                    style={{ textAlign: "right" }}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <ErpTbody>
              {carregandoContexto && linhasFinais.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="frequency-grid-state-cell">
                    <FrequencyGridState
                      mode="loading"
                      title={folha ? "Atualizando folha..." : "Carregando folha..."}
                      description="Buscando os lançamentos e profissionais do contexto selecionado."
                    />
                  </td>
                </tr>
              )}
              {!carregandoContexto && !isFetching && !folhaComErro && linhasFinais.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="frequency-grid-state-cell">
                    <FrequencyGridState
                      mode="empty"
                      filtered={!!unidadeId && !!competenciaId && filtrosAtivos > 0}
                      title={!unidadeId || !competenciaId
                        ? "Selecione uma competência e uma unidade"
                        : filtrosAtivos > 0
                          ? "Nenhum servidor corresponde aos filtros"
                          : "Nenhum servidor efetivo encontrado"}
                      description={!unidadeId || !competenciaId
                        ? "Escolha o contexto no cabeçalho para consultar os lançamentos da folha."
                        : filtrosAtivos > 0
                          ? "Ajuste os filtros ou limpe a seleção para voltar a ver os profissionais da folha."
                          : "Não há profissionais efetivos disponíveis nesta competência e unidade."}
                      actionLabel={filtrosAtivos > 0 ? "Limpar filtros" : undefined}
                      onAction={filtrosAtivos > 0 ? limparFiltros : undefined}
                    />
                  </td>
                </tr>
              )}
              {linhasFinais.map(({ it, conf }) => {
                const p = it.profissional;
                const l = linhas[p.id];
                if (!l) return null;
                const statusLinha = ((it.linha as any)?.status_linha ?? "pendente") as string;
                return <LinhaEfetivoRow key={`${p.id}::${(it.linha as any)?.id ?? (it as any).frequencia_id ?? folha?.frequencia_id ?? "sem-folha"}::${p.unidade_id ?? p.setor_id ?? ""}`} it={it} conf={conf} l={l}
                  ro={!canEdit || !linhaEditavel(statusLinha, (it.linha as any)?.frequencia_status, it.profissional.setor_id, !!it.linha)} isGlobalView={isGlobalView}
                  openDossie={openDossie} digitarCampoNumerico={digitarCampoNumerico}
                  confirmarCampoNumerico={confirmarCampoNumerico} updateCampo={updateCampo} compact={compact} linhasRevisadas={linhasRevisadas}
                  selecionado={selecionados.has(p.id)} onToggleSelecionado={toggleSelecionado} destaqueBusca={busca} />;
              })}
            </ErpTbody>
            <tfoot>
              <tr>
                <td className="erp-sticky" style={{ left: L.matricula, width: 85 }}></td>
                <td className="erp-sticky erp-sticky-primary" style={{ left: L.nome, width: 230 }}>
                  Totais
                </td>
                <td className={`erp-sticky ${compact ? "erp-sticky-last" : ""}`} style={{ left: L.situacao, width: 110 }}></td>
                {!compact && (
                  <>
                    <td className="erp-sticky erp-sticky-last" style={{ left: L.proj, width: 60 }}></td>
                    <td colSpan={3}></td>
                  </>
                )}
                {CAMPOS_OFICIAIS.map((c) => (
                  <td key={c.key} className="erp-group-lanc" style={{ textAlign: "right" }}>
                    {(totCampo[c.key] ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                  </td>
                ))}
                {CAMPOS_SMS.map((c) => (
                  <td key={c.key} className="erp-group-sms" style={{ textAlign: "right" }}>
                    {(totCampo[c.key] ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                  </td>
                ))}
                {!compact && <td></td>}
                <td></td>
              </tr>
            </tfoot>
          </table>
        </ErpGridProvider>
      </div>

      <section className="frequency-grid-footer-summary" aria-label="Resumo e inconsistências da folha">
        <div className="frequency-grid-footer-context">
          <span className="frequency-section-eyebrow">Resumo operacional</span>
          <p className="frequency-section-description" aria-live="polite">
            {carregandoContexto
              ? linhasFinais.length > 0
                ? `Atualizando… leitura anterior com ${linhasFinais.length} de ${linhasConferencia.length} profissionais na grade.`
                : "Atualizando profissionais da grade…"
              : `${linhasFinais.length} de ${linhasConferencia.length} profissionais na grade, considerando os filtros atuais.`}
          </p>
        </div>
        <div className="frequency-quality-row">
          <InconsistenciasPanel rows={rowsConf} onGoto={focarLinha} />
          <ResumoDiasFaltasAtt
          totais={{ dias: totCampo.dias_trabalhados ?? 0, faltas: totCampo.faltas_injustificadas ?? 0, att: totCampo.atestado ?? 0 }}
          selecionado={(() => {
            if (!selectedRowId) return null;
            const l = linhas[selectedRowId]; const p = rowsConf.find((r) => r.id === selectedRowId);
            if (!l || !p) return null;
            return { nome: p.nome ?? "—", valores: { dias: Number(l.dias_trabalhados ?? 0), faltas: Number(l.faltas_injustificadas ?? 0), att: Number(l.atestado ?? 0) } };
          })()}
          />
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        <strong>Proj</strong>, <strong>H.P</strong>, <strong>C.H</strong> e <strong>Jorn</strong>{" "}
        são somente leitura — vêm do cadastro do profissional. Os campos em amarelo (
        <em>Férias indicativo</em>, <em>Licença-Prêmio</em>) são controles internos da SMS e não
        fazem parte do modelo oficial da Prefeitura.
      </p>

      <ProfissionalEdicaoModal
        navigation={professionalNavigation}
        canViewProfile={has("profissional.visualizar")}
        prof={dossieProf}
        linha={dossieProf ? linhas[dossieProf.id] : undefined}
        open={dossieOpen}
        onOpenChange={setDossieOpen}
        onBeforeClose={async () => {
          // Folha virou somente leitura com o modal aberto: sem alteração
          // local fecha normalmente; com alteração que não pode mais ser
          // gravada, quem decide é o usuário — nunca fica preso.
          if (!canEdit) {
            if (!temAlteracoesPendentes()) return true;
            return window.confirm(
              "A folha passou para somente leitura e há alterações locais que não podem ser gravadas. Fechar o modal mesmo assim?",
            );
          }
          const saved = temAlteracoesPendentes()
            ? await autosaveRef.current.saveNow()
            : await autosaveRef.current.flush();
          if (!saved) {
            toast.error(
              lastAutosaveErrorRef.current
                ? `Não foi possível confirmar o salvamento: ${lastAutosaveErrorRef.current} O modal foi mantido aberto para proteger os lançamentos.`
                : "Não foi possível confirmar o salvamento. O modal foi mantido aberto para proteger os lançamentos.",
            );
          }
          return saved;
        }}
        historySlot={has("profissional.visualizar") && dossieProf && profissionalHistorico ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/25 px-3 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">Histórico funcional</p>
                <p className="text-xs text-muted-foreground">Consulte as últimas competências sem sair da edição atual.</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => setDossieHistoricoOpen(true)}>
                Consultar histórico
              </Button>
            </div>
            <FrequencyProfessionalDossier
              professional={profissionalHistorico}
              open={dossieHistoricoOpen}
              onOpenChange={setDossieHistoricoOpen}
              competenciaId={competenciaId}
              competenciaLabel={competenciaLabelDossie}
              currentStatuses={itemDossie ? [statusAtualHistorico] : []}
            />
          </>
        ) : null}
        canEdit={podeEditarDadosDossie}
        canEditStatus={podeEditarFluxoDossie}
        canEditSituacao={podeEditarFluxoDossie}
        onSituacaoSalva={(sit, ini, fim) => {
          setDossieProf((p) => (p ? ({ ...p, status: sit, situacao_funcional: sit, situacao_data_inicio: ini, situacao_data_fim: fim } as any) : p));
          qc.invalidateQueries({ queryKey: ["conferencia-profissionais"] });
          qc.invalidateQueries({ queryKey: ["profissionais"] });
          qc.invalidateQueries({ queryKey: ["folha-efetivos", competenciaId, unidadeId] });
        }}
        statusValue={dossieProf ? linhas[dossieProf.id]?.status_linha : undefined}
        onStatusChange={(v) => {
          if (dossieProf && podeEditarFluxoDossie && podeEditarDadosDossie) {
            updateCampo(dossieProf.id, "status_linha", v as StatusFreq);
          }
        }}
        campos={[
          ...CAMPOS_OFICIAIS.map((c) => ({
            key: c.key,
            label: c.label,
            decimals: 0,
            group: "oficial" as const,
          })),
          ...CAMPOS_SMS.map((c) => ({
            key: c.key,
            label: c.label,
            decimals: 0,
            group: "sms" as const,
          })),
        ]}
        onChangeCampo={(campo, valor) => {
          if (!dossieProf || !podeEditarDadosDossie) return;
          if (campo === "observacoes") {
            updateCampo(dossieProf.id, campo as keyof LinhaState, valor);
          } else {
            digitarCampoNumerico(dossieProf.id, campo as keyof LinhaState, valor);
          }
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
                ? ((folha?.itens as any[] | undefined)?.find(
                    (it: any) => it.profissional.id === dossieProf.id,
                  )?.linha?.id ?? null)
                : null
            }
            unidadeId={unidadeId}
            canEdit={podeEditarFluxoDossie}
            competenciaId={competenciaId}
            profissionalId={dossieProf?.id ?? null}
            folha="efetivos"
          />
        }
      />

      <EnviarFolhaDialog
        open={enviarAberto}
        onOpenChange={setEnviarAberto}
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        unidadeNome={isGlobalView ? "Todas as unidades" : unidadeSel?.nome ?? "Unidade não identificada"}
        competenciaLabel={compSel ? `${String(compSel.mes).padStart(2, "0")}/${compSel.ano}` : "Competência não identificada"}
        setorNome={
          setorFilter.length === 1 && setorFilter.length !== (setoresOpts?.length ?? 0)
            ? setoresOpts?.find((setor: any) => String(setor.id) === setorFilter[0])?.nome ?? "Setor selecionado"
            : setorFilter.length > 1 && setorFilter.length !== (setoresOpts?.length ?? 0)
              ? `${setorFilter.length} setores selecionados`
              : "Todos os setores"
        }
        setorId={setorFilter.length === 1 && setorFilter.length !== (setoresOpts?.length ?? 0) ? setorFilter[0] : null}
        folha="efetivos"
        statusLinha={folhaStatus}
         isRetificacao={emRetificacao(folhaStatus)}
        retificacaoProgresso={progressoRetificacao}
        enviando={mEnviar.isPending}
        onConfirm={() => mEnviar.mutate()}
        profissionaisSemDias={profissionaisSemDias}
        linhasConferencia={linhasConferenciaPreEnvio}
        setoresEnvio={consolidacaoSetorial.ativo && consolidacaoSetorial.temSetores ? (retificacaoLiberada ? consolidacaoSetorial.setoresEnvio.filter(s => emRetificacao(s.status)) : consolidacaoSetorial.setoresEnvio) : undefined}
      />
    </div>
  );
}
