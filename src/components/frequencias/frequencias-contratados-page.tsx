import { useConfirmedNavigation } from "@/hooks/use-confirmed-navigation";
import { FrequencyWorkspaceNav } from "./frequency-workspace-nav";
import { FrequencyProfessionalDossier } from "./frequency-professional-dossier";
import { FrequencyGridState, FrequencyGridTools, FrequencyPasteReview, FrequencyPendingIndicator } from "./frequency-grid-tools";
import { CONTRATADOS_LAUNCH_COLUMNS, FREQUENCY_FROZEN_COLUMNS, getFrequencyGridLayout } from "./frequency-grid-columns";
import { ExclusoesCompetenciaDialog } from "./ExclusoesCompetenciaDialog";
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
import { useServerFn } from "@tanstack/react-start";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { AutosaveBadge } from "@/components/frequencias/autosave-badge";
import { useAutosaveFolha } from "@/hooks/use-autosave-folha";
import { useBlocker, useNavigate, useSearch, useRouterState } from "@tanstack/react-router";
import {
  listarFolhaContratados,
  listarConsolidadoContratados,
  salvarFolhaContratados,
  enviarFolhaContratados,
} from "@/lib/frequencias-contratados.functions";
import { ALL_UNITS, MSG_VISAO_CONSOLIDADA } from "@/lib/unidade-escopo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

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
  AlertTriangle,
  X,
} from "lucide-react";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";

import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { bloqueadoPorPrazo, emRetificacao, MSG_RETIFICACAO, MSG_PRAZO_ENCERRADO } from "@/lib/prazo-envio";
import { masterPodeEditarAprovada, statusAprovado, statusArquivado, linhaAprovadaEditavel } from "@/lib/edicao-folha-aprovada";
import type { Database } from "@/integrations/supabase/types";
import type { ItemContratado } from "@/lib/excel-folha-contratados";
import { useConferenciaProfissionais, mergeConferencia } from "@/hooks/use-conferencia";
import {
  SituacaoResumo,
  SituacaoFilter,
  ProfissionalNomeCell,
  SituacaoBadge,
  ProfissionalEdicaoModal,
  type SituacaoFilterValue,
} from "@/components/shared/gerencial";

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
import { useFrequencyRealtime } from "@/lib/realtime/frequency-realtime";
import { resolverStatusUnidadeContratados } from "@/lib/frequencia-status-unidade";

type StatusFreq = Database["public"]["Enums"]["status_frequencia"];


const STATUS_SETOR_ENVIO_CONCLUIDO = ["enviada", "em_analise", "aprovada", "aprovadas", "arquivada"] as const;
const STATUS_SETOR_ENVIO_PENDENTE = ["rascunho", "com_pendencias", "rejeitada", "devolvida"] as const;

type LinhaState = {
  profissional_id: string;
  updated_at?: string | null;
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
    updated_at: l.updated_at ?? null,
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

const CAMPOS_NUM = CONTRATADOS_LAUNCH_COLUMNS.map((column) => column.key);
const CAMPOS_NUM_LABELS = Object.fromEntries(
  CONTRATADOS_LAUNCH_COLUMNS.map(({ key, label }) => [key, label]),
) as Record<(typeof CAMPOS_NUM)[number], string>;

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

const FROZEN: FrozenCol[] = FREQUENCY_FROZEN_COLUMNS.contratados;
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

const LinhaContratadoRow = memo(function LinhaContratadoRow({ it, conf, l, ro, idx, lotacaoLabel, lotacaoFull, openDossie, updateCampo, digitarCampoNumerico, confirmarCampoNumerico, compact, frequenciaAprovada, linhasRevisadas, selecionado, onToggleSelecionado, destaqueBusca }: {
  it: any;
  conf: ProfConferencia;
  l: LinhaState;
  ro: boolean;
  idx: number;
  lotacaoLabel: string | undefined;
  lotacaoFull: string | undefined;
  openDossie: (prof: ProfConferencia) => void;
  updateCampo: (pid: string, campo: keyof LinhaState, valor: number | string) => void;
  digitarCampoNumerico: (pid: string, campo: keyof LinhaState, valor: number | string) => void;
  confirmarCampoNumerico: () => Promise<void>;
  compact: boolean;
  frequenciaAprovada: boolean;
  linhasRevisadas: ReadonlySet<string>;
  selecionado: boolean;
  onToggleSelecionado: (id: string) => void;
  destaqueBusca: string;
}) {
  const p = it.profissional;
                const statusLinhaOriginal = String(it.linha?.status ?? it.linha?.status_linha ?? l.status ?? "pendente");
                const folhaAprovada = frequenciaAprovada || statusAprovado((it.linha as any)?.frequencia_status);
                const statusLinha = statusAprovado(statusLinhaOriginal) || folhaAprovada ? "aprovada" : statusLinhaOriginal;
                const apontada = !folhaAprovada && !statusAprovado(statusLinhaOriginal) && linhaTemApontamento(it.linha);
                const revisada = apontada && linhasRevisadas.has(p.id);
                const motivoApontamento = apontada ? obterMotivoApontamento(it.linha) ?? "" : "";
                const situ = derivarSituacao(conf);
                const overrideSituacao = overrideSituacaoFolha(conf);
                const semConta = !p.banco && !p.agencia && !p.conta_corrente;
                const semContaConf = !conf.banco && !conf.agencia && !conf.conta_corrente;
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
                      className="erp-sticky text-center text-muted-foreground font-mono tabular-nums"
                      style={{ width: 40, left: L.num }}
                    >
                      {idx + 1}
                    </td>
                    <td
                      className="erp-sticky text-center font-mono"
                      style={{ width: 96, left: L.matricula }}
                    >
                      <TextoDestacado texto={p.matricula ?? "—"} termo={destaqueBusca} />
                    </td>
                    <td
                      className={`erp-sticky erp-sticky-primary ${compact ? "erp-sticky-last" : ""} font-medium text-slate-900`}
                      style={{ width: 240, left: L.nome }}
                    >
                      <div className="flex items-center gap-1.5">
                        <SelecaoLinhaCheckbox
                          nome={p.nome ?? "profissional"}
                          selecionado={selecionado}
                          disabled={ro}
                          onToggle={() => onToggleSelecionado(p.id)}
                        />
                        <IconeSituacao situ={situ} />
                        <div className="min-w-0 flex-1 truncate">
                          <ProfissionalNomeCell prof={conf} onOpenDossie={openDossie} showAlerts={false} destaqueBusca={destaqueBusca} />
                        </div>
                      </div>
                      <FrequencyPendingIndicator pending={!!l._dirty} />
                    </td>
{!compact && (<>                    <td
                      className="erp-sticky erp-sticky-last text-center text-muted-foreground font-mono"
                      style={{ width: 120, left: L.cpf }}
                    >
                      <TextoDestacado texto={p.cpf ?? "—"} termo={destaqueBusca} />
                    </td>
</>)}
                    {!compact && (<>                    <td
                      className="truncate text-xs leading-5 text-slate-700"
                      style={{ maxWidth: 160 }}
                      title={p.cargo ?? undefined}
                    >
                      {p.cargo ?? "—"}
                    </td>
                    {(() => {
                      const lot = { label: lotacaoLabel, full: lotacaoFull };
                      return (
                        <td
                          className="truncate text-xs leading-5 text-slate-700"
                          style={{ maxWidth: 160 }}
                          title={lot?.full ?? undefined}
                        >
                          {lot?.label ?? "—"}
                        </td>
                      );
                    })()}
</>)}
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
                              aria-label={`Situação funcional de ${p.nome ?? "profissional"}`}
                              title={overrideSituacao}
                              className="min-h-9 w-full truncate rounded border border-slate-200 bg-slate-100 px-1 text-center text-xs font-semibold text-slate-600"
                            />
                          </td>
                        );
                      }
                      return (
                        <td key={c} className="text-center font-mono">
                          <NumberCell
                            rowId={p.id}
                            colKey={c}
                            ariaLabel={`${CAMPOS_NUM_LABELS[c]} de ${p.nome ?? "profissional"}`}
                            value={(l as any)[c] ?? ""}
                            disabled={ro}
                            inputMode="decimal"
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
                            onInput={(v) => digitarCampoNumerico(p.id, c, v)}
                            onChange={async () => {
                              await confirmarCampoNumerico();
                            }}
                          />
                        </td>
                      );
                    })}
{!compact && (<>                    <td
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
                        <StatusBadge domain="frequencia" value={statusLinha || "rascunho"} />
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

export function FrequenciasContratadosPage({ contextManaged = false, showWorkspaceNav = true }: {
  contextManaged?: boolean;
  showWorkspaceNav?: boolean;
} = {}) {
  const qc = useQueryClient();
  const search = frequencyWorkspaceSearchSchema.parse(useSearch({ strict: false }));
  const navigate = useNavigate();
  const sheetPath = useRouterState({ select: state => state.location.pathname === "/frequencia/contratados" ? "/frequencia/contratados" as const : "/frequencias" as const });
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
  useBuscaShortcut("busca-contratados-grade", limparBusca);
  const [cargoFilter, setCargoFilter] = useState<string>("todos");
  const [funcaoFilter, setFuncaoFilter] = useState<string>("todos");
  const [setorFilter, setSetorFilter] = useState<string[]>(
    search.setores ?? (search.setorId ? [search.setorId] : []),
  );
  // SEM SETOR e filtro de visualizacao sobre a folha geral: nao muda a folha,
  // o salvamento nem o envio (continuam valendo para a unidade inteira).
  const [semSetorOnly, setSemSetorOnly] = useState(false);
  const [situacaoFilter, setSituacaoFilter] = useState<SituacaoFilterValue>("todas");
  const [pendFilter, setPendFilter] = useState<
    "todos" | "sem_conta" | "sem_cargo" | "sem_lotacao" | "sem_matricula" | "sem_cpf"
  >("todos");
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

  const filtroSetorAtivo =
    setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0);

  // Contagem de profissionais por setor (e sem setor) para os seletores e
  // para o aviso de lotacao: mesma tabela e mesma regra de vinculo da
  // consulta anterior, somente leitura.
  const { data: contagemProfissionais, isSuccess: consultaSemSetorConcluida, isPlaceholderData: contagemAnterior } = useQuery({
    queryKey: ["frequencias-contagem-profissionais-setor", "contratados", unidadeId],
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
        const pertence = !terceirizado && !estatutario && !comissionado;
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
  const { data: folha, isFetching, isPlaceholderData: folhaAnterior, isError: folhaComErro, refetch: recarregarFolha } = useQuery({
    queryKey: isGlobalView
      ? ["folha-contratados-consolidado", competenciaId]
      : ["folha-contratados", competenciaId, unidadeId, (setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0)) ? setorFilterValido : "all"],
    enabled: !!competenciaId && !!unidadeId && (isGlobalView || !!setoresOpts),
    queryFn: () =>
      isGlobalView
        ? carregarConsolidado({ data: { competencia_id: competenciaId } })
        : carregar({ data: { competencia_id: competenciaId, unidade_id: unidadeId, setor_id: (setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0)) ? setorFilterValido : undefined } }),
    // Troca de unidade/competência/setor: mantém a leitura anterior
    // rotulada como "atualizando" (edição pausada via canEdit) em vez
    // de zerar a grade e os contadores até a nova folha chegar.
    placeholderData: (anterior) => anterior,
  });
  const carregandoContexto =
    !folhaComErro && (folhaAnterior || (!folha && !!competenciaId));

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



  // Estado local editável
  const [linhas, setLinhas] = useState<Record<string, LinhaState>>({});
  const [linhasRevisadas, setLinhasRevisadas] = useState<Set<string>>(() => new Set());
  const [pendenciaAtualId, setPendenciaAtualId] = useState<string | null>(null);
  const idsApontadosRef = useRef<Set<string>>(new Set());
  const idsApontadosFolha = useMemo(
    () => (folha ?? []).filter((item: any) => !statusAprovado(folhaStatusUnificado) && !statusAprovado(item.linha?.frequencia_status) && !statusAprovado(item.linha?.status ?? item.linha?.status_linha ?? "pendente") && linhaTemApontamento(item.linha)).map((item: any) => item.profissional.id as string),
    [folha, folhaStatusUnificado],
  );
  idsApontadosRef.current = new Set(idsApontadosFolha);
  const progressoRetificacao = useMemo(
    () => calcularProgressoRetificacao(idsApontadosFolha, linhasRevisadas),
    [idsApontadosFolha, linhasRevisadas],
  );
  const [linhasResetNonce, setLinhasResetNonce] = useState(0);
  const linhasRef = useRef<Record<string, LinhaState>>({});
  linhasRef.current = linhas;

  const setoresDoEscopo = setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0)
    ? [...setorFilterValido].sort()
    : [];
  const linhasScopeKey = JSON.stringify([competenciaId, unidadeId, setoresDoEscopo]);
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
  const revisaoScopeKey = JSON.stringify([linhasScopeKey, null]);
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
    if (!folha || isFetching) return;
    const mesmoEscopo = lastHydratedScopeRef.current === linhasScopeKey;
    lastHydratedScopeRef.current = linhasScopeKey;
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
  }, [folha, isFetching, linhasScopeKey, linhasResetNonce]);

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
    !folhaAnterior &&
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

  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;

  const autosaveRun = useCallback(async () => {
    if (!canEditRef.current || !competenciaId || !unidadeId) return false;
    const pendentes = Object.values(linhasRef.current).filter((l) => l._dirty);
    // Nada pendente = já confirmado; não é falha de salvamento (mesmo padrão de frequencias_.$id.tsx).
    if (!pendentes.length) return true;

    const list = pendentes.map(mapLinhaPayloadContratados);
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
        const serialAtual = serializarPayloadSemVersao(mapLinhaPayloadContratados(atual));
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
    contexto: { usuarioId: me?.id ?? "", tipo: "contratados", competenciaId, unidadeId,
      setores: setorFilter.length === (setoresOpts?.length ?? 0) ? [] : setorFilter },
    enabled: canEdit,
    ready: !!folha && !folhaAnterior && !isFetching && !isGlobalView,
    checkpointEnabled: !!folha && !folhaAnterior && !isGlobalView,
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
      const next = { ...linhasRef.current, [pid]: { ...cur, [campo]: valor, _dirty: true } };
      contingencia.checkpoint(linhasRef.current, next);
      linhasRef.current = next;
      setLinhas(next);
    },
    [contingencia.checkpoint],
  );

  const updateCampo = useCallback(
    (pid: string, campo: keyof LinhaState, valor: number | string) => {
      atualizarCampoLocal(pid, campo, valor);
      if (campo === "observacoes") autosaveRef.current.schedule();
      else void autosaveRef.current.saveNow();
    },
    [atualizarCampoLocal],
  );

  const digitarCampoNumerico = useCallback(
    (pid: string, campo: keyof LinhaState, valor: number | string) => {
      atualizarCampoLocal(pid, campo, valor);
      // Reinicia o debounce de 300 ms em cada entrada, sem criar gravações paralelas.
      autosaveRef.current.schedule();
    },
    [atualizarCampoLocal],
  );

  const confirmarCampoNumerico = useCallback(async () => {
    // Ao perder o foco, confirma o snapshot já agendado na fila serial.
    await autosaveRef.current.flush();
  }, []);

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

      await confirmarPersistenciaAntesDoReenvio(
        () => temAlteracoesPendentes() || autosaveRef.current.hasPending(),
        () => autosaveRef.current.flush(),
        () => autosaveRef.current.hasPending(),
        () => autosaveRef.current.saveNow(),
      );

      const sId = (setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0))
        ? setorFilter[0]
        : undefined;
      return enviarFn({ data: { competencia_id: competenciaId, unidade_id: unidadeId, setor_id: sId } });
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
      qc.invalidateQueries({ queryKey: ["folha-contratados", competenciaId, unidadeId] });
      qc.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId, "contratados"] });
      qc.invalidateQueries({ queryKey: ["frequencias-setores-status", "contratados", competenciaId, unidadeId] });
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

  // Exportação PDF / Excel — só liberadas quando toda a folha estiver aprovada.
  
  const folhaAprovada = folhaStatusUnificado === "aprovada";
  const podeEnviar = useMemo(() => {
    if (folhaAnterior || isGlobalView || !folha?.length || prazoBloqueado || compFechada || folhaSomenteLeitura) return false;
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
  }, [folha, folhaAnterior, folhaStatusUnificado, isGlobalView, prazoBloqueado, consolidacaoSetorial, isDiretor, isMaster, perfilCodigo, compFechada, folhaSomenteLeitura, retificacaoLiberada]);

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
        compacto: pdfCompacto,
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
    return folha.filter((it: any) => {
      const p = it.profissional;
      if (cargoFilter !== "todos" && p.cargo_id !== cargoFilter) return false;
      if (funcaoFilter !== "todos" && p.funcao_id !== funcaoFilter) return false;
      if (semSetorOnly && p.setor_id) return false;
      if (setorFilter.length > 0 && setorFilter.length !== (setoresOpts?.length ?? 0) && !setorFilter.includes(p.setor_id || "")) return false;
      if (pendFilter !== "todos") {
        const semConta = !p.banco || !p.agencia || !p.conta_corrente;
        if (pendFilter === "sem_conta" && !semConta) return false;
        if (pendFilter === "sem_cargo" && p.cargo) return false;
        if (pendFilter === "sem_lotacao" && p.setor) return false;
        if (pendFilter === "sem_matricula" && p.matricula) return false;
        if (pendFilter === "sem_cpf" && p.cpf) return false;
      }
      // Busca por nome/matrícula/CPF/cargo sem diferenciar acento nem caixa.
      return buscaCorresponde(busca, p.nome, p.matricula, p.cpf, p.cargo);
    });
  }, [folha, busca, cargoFilter, funcaoFilter, setorFilter, pendFilter, semSetorOnly]);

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
    () => ((folha ?? []) as any[]).map((item: any) => ({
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

  const gridLayout = useMemo(() => getFrequencyGridLayout("contratados", compact), [compact]);
  const colKeysAll = useMemo(() => gridLayout.launch.map((column) => column.key), [gridLayout]);
  const rowIdsAll = useMemo(
    () => linhasFinais.map((x: any) => x.it.profissional.id as string),
    [linhasFinais],
  );
  // 3 (Nº/Matrícula/Nome) + CPF + Cargo + Lotação
  // + CAMPOS_NUM (Dias, Faltas, ATT, HE50, HE100, ADN, Plantões, Sobreavisos, Incentivo)
  // + Conta + Observações + Status
  const colCount = 3 + gridLayout.launch.length + gridLayout.auxiliary.length + 1;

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

  const pasteContext = JSON.stringify([competenciaId, unidadeId, [...setorFilterValido].sort()]);
  useEffect(() => {
    setPastePlan(null);
    setCopyPlan(null);
    setSelecionados(new Set());
  }, [pasteContext]);
  const pasteEditable = (id: string) => {
    const item = folha?.find(it => it.profissional.id === id);
    return !!item && !readonlyLinha(linhasRef.current[id], item.profissional.setor_id);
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
  const camposCopiaContratados = CAMPOS_COPIA_MES_ANTERIOR.contratados;
  const rotulosCamposCopia = camposCopiaContratados
    .map((key) => CONTRATADOS_LAUNCH_COLUMNS.find((c) => c.key === key)?.label ?? key)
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
      // Somente leitura direta (RLS do usuário) na mesma tabela da folha.
      const origem = new Map<string, Record<string, unknown>>();
      const colunas = ["profissional_id", ...camposCopiaContratados].join(", ");
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("frequencias_contratados")
          .select(colunas)
          .eq("competencia_id", compAnterior.id)
          .eq("unidade_id", unidadeId)
          .is("deleted_at", null)
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) throw error;
        for (const linhaAnt of (data ?? []) as any[]) {
          origem.set(linhaAnt.profissional_id, linhaAnt);
        }
        if (!data || data.length < 1000) break;
      }
      if (!origem.size) {
        toast.info(`Não há folha de contratados em ${rotuloMesAnterior} nesta unidade.`);
        return;
      }
      const plan = planCopyPreviousMonth({
        context: pasteContext,
        rowIds: rowIdsAll,
        fields: camposCopiaContratados,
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
      const item = folha?.find((it: any) => it.profissional.id === rowId);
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
      updateCampo(rowId, "dias_falta", String(normalizarParaSoma(linha.dias_falta) + 1));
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



  const PEND_OPTS: Array<{ id: typeof pendFilter; label: string }> = [
    { id: "todos", label: "Sem pendências" },
    { id: "sem_conta", label: "Sem conta bancária" },
    { id: "sem_cargo", label: "Sem cargo" },
    { id: "sem_lotacao", label: "Sem lotação" },
    { id: "sem_matricula", label: "Sem matrícula" },
    { id: "sem_cpf", label: "Sem CPF" },
  ];
  const filtrosAtivos = [busca.trim().length > 0, cargoFilter !== "todos", funcaoFilter !== "todos",
    setorFilterValido.length > 0 && setorFilterValido.length !== (setoresOpts?.length ?? 0), semSetorOnly, pendFilter !== "todos",
    situacaoFilter !== "todas", pendingOnly].filter(Boolean).length;
  const limparFiltros = () => {
    void trocarContextoComFlush(() => {
      setBusca(""); setCargoFilter("todos"); setFuncaoFilter("todos"); setSetorFilter([]); setSemSetorOnly(false);
      setPendFilter("todos"); setSituacaoFilter("todas"); setPendingOnly(false);
      void navigate({ to: sheetPath, search: { ...search, setorId: undefined, setores: undefined }, replace: true });
    });
  };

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
    unidades: { nome: (dossieProf as any).unidade_nome ?? unidadesVisiveis.find((u: any) => String(u.id) === String(dossieProf.unidade_id ?? unidadeId))?.nome ?? "Unidade não informada" },
    vinculos: { nome: dossieProf.vinculo ?? "Contratado", natureza: dossieProf.vinculo_natureza ?? null },
  } : null;
  const statusAtualHistorico = String((itemDossie?.linha as any)?.status ?? (itemDossie?.linha as any)?.status_linha ?? folhaStatusUnificado);
  const competenciaLabelDossie = compSel
    ? `${String(compSel.mes ?? "").padStart(2, "0")}/${compSel.ano ?? ""}`
    : "Competência não identificada";

  return (
    <div className="frequency-sheet space-y-2 p-1 sm:p-2 md:p-3">
      {showWorkspaceNav && <FrequencyWorkspaceNav active="contratados" competenciaId={competenciaId} unidadeId={unidadeId} setores={setorFilterValido} />}
      <BannerRecuperacaoContingencia {...contingencia} />
      {!contextManaged && <FolhaBreadcrumb current="Folha Pagamento — Contratados" />}
      {canEdit && masterEdicaoAprovada && (statusAprovado(folhaStatusUnificado) || statusSetoresRaw?.some(s => statusAprovado(s.status))) && (
        <div role="status" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          <strong>Edição administrativa — folha aprovada.</strong> Os lançamentos existentes na folha aprovada podem ser corrigidos na grade sem reabrir a folha; a aprovação original é preservada.
        </div>
      )}
      {(retificacaoLiberada || emRetificacao(folhaStatusUnificado)) && (
        <div role="status" className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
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
      <FrequencyContextBar
        tipo="contratados"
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
          <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">Frequência — Contratados</h1>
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
          <Button className="h-9 rounded-lg px-3 text-xs" onClick={() => setEnviarAberto(true)} disabled={!podeEnviar || mEnviar.isPending} title={consolidacaoSetorial.todosEnviados ? "Todos os setores desta unidade já foram enviados para análise." : undefined}><Send className="mr-1.5 h-3.5 w-3.5" /> Enviar</Button>
        </div>
      </header>

      <BannerReabrirFolha
        edicaoAdministrativa={canEdit && masterEdicaoAprovada}
        visivel={
          !carregandoContexto &&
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

      {!carregandoContexto && emRetificacao(folhaStatusUnificado) && (
        <div role="status" className="rounded-xl border border-amber-500/20 bg-amber-500/[0.055] p-4 text-sm text-amber-800 dark:text-amber-200">
          <p className="font-semibold">Folha devolvida para correção</p>
          <p className="mt-1 text-xs leading-relaxed">Esta frequência está liberada para retificação conforme as permissões e o prazo especial já existentes. Corrija os apontamentos destacados e reenvie para nova análise.</p>
        </div>
      )}
      {frequenciaId && !carregandoContexto && (
        <HistoricoRetificacao frequenciaIds={[frequenciaId]} />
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
      <section aria-label="Conferência geral da folha" className="frequency-kpi-panel">
        <KpiFolhaBar k={kpi} className="w-full flex-1" atualizando={carregandoContexto} />
        
      </section>

      <section aria-label="Filtros da folha de contratados" className="frequency-open-filters frequency-filter-panel">
        <div className="frequency-filter-panel-heading">
          <div className="min-w-0">
            <span className="frequency-section-eyebrow">Filtros da folha</span>
            <p className="frequency-section-description">Localize profissionais e refine os resultados da competência atual.</p>
          </div>
        </div>
        <div className="frequency-filter-panel-toolbar">
          <div className="frequency-filter-search">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="busca-contratados-grade" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, matrícula, CPF ou cargo" className="h-10 w-full rounded-lg bg-background pl-8 pr-9 text-sm" aria-label="Buscar profissional" title="Buscar por nome, matrícula, CPF ou cargo (Ctrl+K). O termo encontrado fica destacado na grade." />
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
        <div className="frequency-filter-section">
          <div className="frequency-filter-section-label">Pendências cadastrais</div>
          <div className="frequency-filter-pending-options" role="group" aria-label="Filtrar pendências cadastrais">
            {PEND_OPTS.map((o) => <button key={o.id} type="button" onClick={() => setPendFilter(o.id)} aria-pressed={pendFilter === o.id}
              className={cn("min-h-8 rounded-full px-3 py-1.5 text-xs ring-1 transition", pendFilter === o.id ? "bg-primary text-primary-foreground ring-primary" : "bg-background text-muted-foreground ring-border hover:bg-muted hover:text-foreground")}>{o.label}</button>)}
          </div>
        </div>
      </section>


      {filtroSetorAtivo && !contagemAnterior && consultaSemSetorConcluida && profissionaisSemSetor > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <span className="font-semibold">Aviso de lotação:</span>
          <span>
            Esta unidade possui <strong>{profissionaisSemSetor}</strong>{" "}
            {profissionaisSemSetor === 1
              ? "profissional contratado sem setor cadastrado que aparece apenas na visualização Geral."
              : "profissionais contratados sem setor cadastrado que aparecem apenas na visualização Geral."}{" "}
            Limpe o filtro de setor para consultá-los. Nenhum dado foi perdido.
          </span>
        </div>
      )}

      {!carregandoContexto && !isGlobalView && unidadeId && me?.is_master && compSel?.status === "aberta" && ["rascunho", "com_pendencias", "rejeitada", "devolvida"].includes(String(folhaStatusUnificado)) && (
        <ExclusoesCompetenciaDialog
          folha="contratados"
          competenciaId={competenciaId}
          unidadeId={unidadeId}
          linhas={(folha ?? []).map((item: any) => ({
            profissional: {
              id: item.profissional.id,
              nome: item.profissional.nome,
              matricula: item.profissional.matricula,
              setor: item.profissional.setor,
            },
            linhaId: item.linha?.id ?? null,
          }))}
        />
      )}

      <FrequencyGridTools atualizando={carregandoContexto} compact={compact} onCompactChange={setCompact} pendingOnly={pendingOnly} onPendingChange={setPendingOnly} pdfCompact={pdfCompacto} onPdfCompactChange={setPdfCompacto} count={linhasFinais.length} totalCount={linhasConferencia.length} issueCount={linhasApontadasCount} issuePositionLabel={linhasApontadasVisiveis.length > 0 ? `Pendência ${posicaoPendenciaAtual} de ${linhasApontadasVisiveis.length}` : "Sem pendências visíveis"} onPreviousIssue={linhasApontadasVisiveis.length ? () => navegarPendencia(-1) : undefined} onNextIssue={linhasApontadasVisiveis.length ? () => navegarPendencia(1) : undefined}
        actions={<DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" className="h-9 rounded-lg px-3 text-xs"><Download className="mr-1.5 h-3.5 w-3.5" /> Exportar</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64"><DropdownMenuLabel>Formatos de exportação</DropdownMenuLabel>
            <DropdownMenuItem disabled={carregandoContexto || !folhaAprovada} onSelect={() => void handleExportarPdf()}><FileDown className="mr-2 h-4 w-4" /> PDF Oficial {!folhaAprovada && <span className="ml-1 text-xs text-muted-foreground">· após aprovação</span>}</DropdownMenuItem>
            <DropdownMenuItem disabled={carregandoContexto || !folhaAprovada} onSelect={() => void handleExportarExcel()}><FileSpreadsheet className="mr-2 h-4 w-4" /> Planilha Excel {!folhaAprovada && <span className="ml-1 text-xs text-muted-foreground">· após aprovação</span>}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={carregandoContexto} onSelect={() => void handleExportarPdfModeloCer()}><FileDown className="mr-2 h-4 w-4" /> PDF Modelo Gestão-SMS</DropdownMenuItem>
            <DropdownMenuItem disabled={carregandoContexto} onSelect={() => void handleExportarExcelModeloCer()}><FileSpreadsheet className="mr-2 h-4 w-4" /> Excel Modelo Gestão-SMS</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      />
      <FrequencyBulkBar
        campos={CONTRATADOS_LAUNCH_COLUMNS}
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
        rowName={id => folha?.find(it => it.profissional.id === id)?.profissional.nome ?? "Profissional"}
        fieldName={field => ({ dias_trabalhados: "Dias", dias_falta: "Faltas", atestado: "Atestado", he_50: "HE 50%", he_100: "HE 100%", adn: "Adicional noturno", plantoes: "Plantões", sobreaviso: "Sobreaviso", incentivo: "Incentivo" } as Record<string, string>)[field] ?? field} />
      <div key={linhasScopeKey} translate="no" className={`erp-grid frequency-grid-viewport notranslate ${carregandoContexto ? "opacity-70" : ""}`} data-density={compact ? "compact" : "normal"} tabIndex={0} aria-busy={carregandoContexto || undefined} aria-label="Grade de frequência com rolagem horizontal">
        <ErpGridProvider rowIds={rowIdsAll} colKeys={colKeysAll} onPaste={handlePaste} onQuickLaunch={canEdit && !isGlobalView ? atalhoLancamento : undefined}>
          <table>
            <caption className="sr-only">
              Folha de frequência de profissionais contratados, com dados cadastrais, lançamentos, conta bancária, observações e status das linhas.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="erp-sticky frequency-grid-header-base" style={{ width: 40, textAlign: "center", left: L.num }}>
                  Nº
                </th>
                <th scope="col"
                  className="erp-sticky"
                  style={{ width: 96, textAlign: "center", left: L.matricula }}
                >
                  Matrícula
                </th>
                <th scope="col" className={`erp-sticky erp-sticky-primary ${compact ? "erp-sticky-last" : ""} frequency-grid-header-base`} style={{ width: 240, textAlign: "left", left: L.nome }}>
                  <SelecaoVisiveisCheckbox
                    totalVisiveis={visiveisEditaveis.length}
                    totalSelecionados={visiveisEditaveis.filter((id) => selecionados.has(id)).length}
                    disabled={!canEdit || isGlobalView}
                    onToggleTodos={(selecionar) => setSelecionados(selecionar ? new Set(visiveisEditaveis) : new Set())}
                  />
                  Nome
                </th>
{!compact && (<>                <th scope="col"
                  className="erp-sticky erp-sticky-last frequency-grid-header-base"
                  style={{ textAlign: "center", width: 120, left: L.cpf }}
                >
                  CPF
                </th>
</>)}
{!compact && (<>                <th scope="col" className="frequency-grid-header-base text-xs" style={{ textAlign: "left", minWidth: 120 }}>Cargo</th>
                <th scope="col" className="text-xs" style={{ textAlign: "left", minWidth: 120 }}>Lotação</th>
</>)}
                {CONTRATADOS_LAUNCH_COLUMNS.map((column) => (
                  <th scope="col" key={column.key} className="frequency-grid-header-entry px-1 text-xs leading-tight" style={{ textAlign: "center", width: 48 }}>
                    {column.header}
                  </th>
                ))}
{!compact && (<>                <th scope="col" className="frequency-grid-header-base text-xs" style={{ textAlign: "left", minWidth: 168, whiteSpace: "nowrap" }}>Conta</th>
                <th scope="col" className="frequency-grid-header-base text-xs" style={{ textAlign: "center", width: 112 }}>Observações</th>
</>)}
                <th scope="col" className="frequency-grid-header-base text-xs" style={{ textAlign: "center", width: 104 }}>Status</th>
              </tr>
            </thead>
            <ErpTbody>
              {folhaComErro && !isFetching && (
                <tr>
                  <td colSpan={colCount} className="frequency-grid-state-cell">
                    <FrequencyGridState
                      mode="error"
                      title={folha ? "Não foi possível atualizar a folha" : "Não foi possível carregar a folha"}
                      description={folha
                        ? "A última leitura disponível continua sendo exibida. Tente atualizar novamente."
                        : "A consulta da folha falhou. Verifique a conexão e tente novamente."}
                      actionLabel="Tentar novamente"
                      onAction={() => { void recarregarFolha(); }}
                    />
                  </td>
                </tr>
              )}
              {carregandoContexto && linhasFinais.length === 0 && !folhaComErro && (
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
                          ? "Nenhum profissional corresponde aos filtros"
                          : "Nenhum profissional contratado encontrado"}
                      description={!unidadeId || !competenciaId
                        ? "Escolha o contexto no cabeçalho para consultar os lançamentos da folha."
                        : filtrosAtivos > 0
                          ? "Ajuste os filtros ou limpe a seleção para voltar a ver os profissionais da folha."
                          : "Não há profissionais contratados disponíveis nesta competência e unidade."}
                      actionLabel={filtrosAtivos > 0 ? "Limpar filtros" : undefined}
                      onAction={filtrosAtivos > 0 ? limparFiltros : undefined}
                    />
                  </td>
                </tr>
              )}
              {linhasFinais.map(({ it, conf }, idx) => {
                const p = it.profissional;
                const l = linhas[p.id];
                if (!l) return null;
                const lot = lotacaoDe(conf);
                return <LinhaContratadoRow key={`${p.id}::${(it.linha as any)?.id ?? (it as any).frequencia_id ?? (it.linha as any)?.frequencia_id ?? "sem-folha"}::${p.unidade_id ?? p.setor_id ?? ""}`} it={it} conf={conf} l={l}
                  ro={readonlyLinha(l, it.profissional.setor_id)} idx={idx} lotacaoLabel={lot?.label} lotacaoFull={lot?.full}
                  openDossie={openDossie} updateCampo={updateCampo}
                  digitarCampoNumerico={digitarCampoNumerico} confirmarCampoNumerico={confirmarCampoNumerico}
                  compact={compact} frequenciaAprovada={statusAprovado(folhaStatusUnificado)} linhasRevisadas={linhasRevisadas}
                  selecionado={selecionados.has(p.id)} onToggleSelecionado={toggleSelecionado} destaqueBusca={busca} />;
              })}
            </ErpTbody>
            <tfoot>
              <tr>
                <td className="erp-sticky" style={{ width: 40, left: L.num }}></td>
                <td className="erp-sticky" style={{ width: 96, left: L.matricula }}></td>
                <td className={`erp-sticky erp-sticky-primary ${compact ? "erp-sticky-last" : ""}`} style={{ width: 240, left: L.nome }}>
                  Totais
                </td>
                {!compact && (
                  <>
                    <td className="erp-sticky erp-sticky-last" style={{ width: 120, left: L.cpf }}></td>
                    <td colSpan={2}></td>
                  </>
                )}
                {CAMPOS_NUM.map((c) => (
                  <td key={c} className="text-center font-mono">
                    {(totCampo[c] ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                  </td>
                ))}
                {!compact && (
                  <>
                    <td></td>
                    <td></td>
                  </>
                )}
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
          totais={{ dias: totCampo.dias_trabalhados ?? 0, faltas: totCampo.dias_falta ?? 0, att: totCampo.atestado ?? 0 }}
          selecionado={(() => {
            if (!selectedRowId) return null;
            const l = linhas[selectedRowId]; const p = rowsConf.find((r) => r.id === selectedRowId);
            if (!l || !p) return null;
            return { nome: p.nome ?? "—", valores: { dias: Number(l.dias_trabalhados ?? 0), faltas: Number(l.dias_falta ?? 0), att: Number(l.atestado ?? 0) } };
          })()}
          />
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        A coluna <strong>Conta</strong> (Banco / AG / CC) e <strong>CPF</strong> são somente leitura
        — são atualizados no cadastro do profissional. A coluna <strong>Dias</strong> vem zerada por
        padrão e deve ser preenchida manualmente pelo Diretor/Gestor (0 a 31).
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
        unidadeNome={isGlobalView ? "Todas as unidades" : unidadeSel?.nome ?? "Unidade não identificada"}
        competenciaLabel={compSel ? `${String(compSel.mes).padStart(2, "0")}/${compSel.ano}` : "Competência não identificada"}
        setorNome={
          setorFilter.length === 1 && setorFilter.length !== (setoresOpts?.length ?? 0)
            ? setoresOpts?.find((setor: any) => String(setor.id) === setorFilter[0])?.nome ?? "Setor selecionado"
            : setorFilter.length > 1 && setorFilter.length !== (setoresOpts?.length ?? 0)
              ? `${setorFilter.length} setores selecionados`
              : "Todos os setores"
        }
        folha="contratados"
        statusLinha={folhaStatusUnificado}
         isRetificacao={emRetificacao(folhaStatusUnificado)}
        retificacaoProgresso={progressoRetificacao}
        setorId={setorFilter.length === 1 && setorFilter.length !== (setoresOpts?.length ?? 0) ? setorFilter[0] : null}
        enviando={mEnviar.isPending}
        onConfirm={() => mEnviar.mutate()}
        profissionaisSemDias={profissionaisSemDias}
        linhasConferencia={linhasConferenciaPreEnvio}
        setoresEnvio={consolidacaoSetorial.ativo && consolidacaoSetorial.temSetores ? (retificacaoLiberada ? consolidacaoSetorial.setoresEnvio.filter(s => emRetificacao(s.status)) : consolidacaoSetorial.setoresEnvio) : undefined}
      />
    </div>
  );
}
