import { parseNumeroPtBr, valorCelula } from "@/lib/numero-ptbr";
import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { AnexosEntidade } from "@/components/frequencias/anexos-entidade";
import { TrilhaDialog } from "@/components/aprovacoes/TrilhaDialog";
import { DevolucaoGuiadaFields } from "@/components/aprovacoes/DevolucaoGuiadaFields";
import { devolucaoGuiadaValida, extrairMotivosDevolucao, montarTextoDevolucao } from "@/lib/devolucao-guiada";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRetryMutation } from "@/lib/retry-mutation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { auditClient, AUDIT_ACOES } from "@/lib/audit-client";
import {
  salvarLinhasFrequencia,
  alterarStatusFrequencia,
  abrirPendenciaLinha,
  inserirLinhasAuto,
  registrarAnexoLinha,
} from "@/lib/frequencias.functions";
import { ANEXO_TAMANHO_MAX, validarArquivoAnexo } from "@/lib/anexos-linha";
import { enviarArquivoUniversal, obterUrlVisualizacao } from "@/lib/storage-universal";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/shared";
import { statusLabel } from "@/lib/status";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { frequencyStatusSuccessMessage } from "@/lib/frequency-action-feedback";
import {
  ArrowLeft,
  Loader2,
  Send,
  CheckCircle2,
  XCircle,
  Save,
  Plus,
  Trash2,
  FileDown,
  FileSpreadsheet,
  Paperclip,
  Upload,
  Copy,
  Flag,
  AlertCircle,
  History,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import {
  drawInstitutionalHeader,
  drawSignatureFooter,
  loadMunicipioInfo,
} from "@/lib/pdf-institucional";
import {
  registrarDocumentoAssinado,
  drawSignatureStamp,
  armazenarPdfAssinado,
} from "@/lib/pdf-signature";
import { useTermoAceite } from "@/components/documentos/termo-aceite-provider";
import { resolverAssinaturasDocumento, drawAssinaturasBlock } from "@/lib/pdf-assinaturas";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import { bloqueadoPorPrazo, MSG_PRAZO_ENCERRADO } from "@/lib/prazo-envio";
import { reenvioAnexosPendente, concluirReenvioAnexos } from "@/lib/reenvio-anexos.functions";
import { useMunicipioParametros } from "@/hooks/use-municipio-parametros";
import type { Database } from "@/integrations/supabase/types";
import { finalizarPdf } from "@/lib/pdf-pipeline";
import { AutosaveBadge } from "@/components/frequencias/autosave-badge";
import { useAutosaveFolha } from "@/hooks/use-autosave-folha";
import { confirmarPersistenciaAntesDoReenvio } from "@/lib/frequencia-retificacao";
import {
  lerContingencia,
  registrarAlteracoes,
  retirarConfirmadas,
  recuperarContingencia,
  type RascunhoFolha,
} from "@/lib/folha-contingencia-cache";

export const Route = createFileRoute("/_authenticated/frequencias_/$id")({
  
  component: FrequenciaDetalhe,
});

type StatusFreq = Database["public"]["Enums"]["status_frequencia"];
type StatusLinha = Database["public"]["Enums"]["status_linha_frequencia"];

type NumField =
  | "dias_trabalhados"
  | "faltas_justificadas"
  | "faltas_injustificadas"
  | "ferias"
  | "licencas"
  | "afastamentos"
  | "horas_extras"
  | "plantoes_extras"
  | "adicional_noturno"
  | "atestado"
  | "he_50"
  | "he_100"
  | "sobreaviso"
  | "incentivo"
  | "licenca_premio"
  | "ferias_terco"
  | "ferias_integral"
  | "sal_sub_h"
  | "aulas_suplementares";

const ALL_NUM_FIELDS: NumField[] = [
  "dias_trabalhados",
  "faltas_justificadas",
  "faltas_injustificadas",
  "ferias",
  "licencas",
  "afastamentos",
  "horas_extras",
  "plantoes_extras",
  "adicional_noturno",
  "atestado",
  "he_50",
  "he_100",
  "sobreaviso",
  "incentivo",
  "licenca_premio",
  "ferias_terco",
  "ferias_integral",
  "sal_sub_h",
  "aulas_suplementares",
];

type Linha = {
  id?: string;
  profissional_id: string;
  dias_trabalhados: number | string;
  faltas_justificadas: number | string;
  faltas_injustificadas: number | string;
  ferias: number | string;
  licencas: number | string;
  afastamentos: number | string;
  horas_extras: number | string;
  plantoes_extras: number | string;
  adicional_noturno: number | string;
  atestado: number | string;
  he_50: number | string;
  he_100: number | string;
  sobreaviso: number | string;
  incentivo: number | string;
  licenca_premio: number | string;
  ferias_terco: number | string;
  ferias_integral: number | string;
  sal_sub_h: number | string;
  aulas_suplementares: number | string;
  observacoes: string | null;
  status_linha: StatusLinha;
  observacao_analise: string | null;
  _dirty?: boolean;
  _new?: boolean;
};

/**
 * Cópia local de recuperação desta tela (mesmo padrão das grades
 * Efetivos/Contratados): patches por profissional + observação da folha,
 * guardados neste navegador até o servidor confirmar.
 */
type RascunhoDetalhe = RascunhoFolha & {
  observacao?: { base: string; valor: string };
};

const STATUS_LINHA_LABEL: Record<StatusLinha, string> = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
};
const STATUS_LINHA_VARIANT: Record<StatusLinha, "outline" | "secondary" | "destructive"> = {
  pendente: "outline",
  aprovada: "secondary",
  rejeitada: "destructive",
};

type Natureza = Database["public"]["Enums"]["natureza_vinculo"];
const NATUREZAS_EFETIVOS: Natureza[] = ["efetivo", "comissionado"];
const NATUREZAS_CONTRATADOS: Natureza[] = [
  "celetista",
  "temporario",
  "terceirizado",
  "estagiario",
  "residente",
  "voluntario",
];

type ColunaDef = { field: NumField; label: string; extra?: boolean };

const COLS_CONTRATADOS: ColunaDef[] = [
  { field: "faltas_injustificadas", label: "Dias Falta" },
  { field: "atestado", label: "Atestado" },
  { field: "he_50", label: "HE 50%" },
  { field: "he_100", label: "HE 100%" },
  { field: "adicional_noturno", label: "ADN" },
  { field: "plantoes_extras", label: "Plantões" },
  { field: "sobreaviso", label: "Sobreaviso" },
  { field: "incentivo", label: "Incentivo" },
];

// Efetivos — ordem oficial (modelo AGILIBlue / Prefeitura), seguida de "Campos adicionais SMS"
const COLS_EFETIVOS: ColunaDef[] = [
  { field: "faltas_injustificadas", label: "Dias Falta" },
  { field: "atestado", label: "ATT" },
  { field: "he_50", label: "HE 50%" },
  { field: "he_100", label: "HE 100%" },
  { field: "ferias_terco", label: "Férias 1/3" },
  { field: "ferias_integral", label: "Férias Integral" },
  { field: "sal_sub_h", label: "Sal./Sub.H" },
  { field: "adicional_noturno", label: "Adic. Not" },
  { field: "aulas_suplementares", label: "Aulas Suple." },
  { field: "sobreaviso", label: "Sobreaviso" },
  { field: "plantoes_extras", label: "Plantão" },
  { field: "incentivo", label: "Incentivo" },
  // Extras SMS (fora do modelo oficial)
  { field: "ferias", label: "Férias", extra: true },
  { field: "licenca_premio", label: "Licença-Prêmio", extra: true },
];

function novaLinha(profissional_id: string, novo = true, profData?: any): Linha {
  // Identificação automática de status
  let defaultValue: number | string = 0;
  const rawStatus = (profData?.situacao_funcional || profData?.status || "").toLowerCase();

  if (rawStatus === "ferias" || rawStatus === "férias") defaultValue = "Férias";
  else if (rawStatus === "licenca_premio") defaultValue = "Licença Prêmio";
  else if (rawStatus === "licenca_maternidade") defaultValue = "Licença Maternidade";
  else if (rawStatus === "licenca_saude") defaultValue = "Licença Saúde";
  else if (rawStatus === "licenca_sem_vencimento") defaultValue = "Licença sem Vencimento";
  else if (rawStatus === "licenca_estudo") defaultValue = "Licença Estudo";
  else if (rawStatus.includes("licenca") || rawStatus.includes("licença")) defaultValue = "Licença";
  else if (rawStatus === "afastado_laudo" || rawStatus === "afastado por laudo" || rawStatus === "laudo") defaultValue = "Afastado por Laudo";
  else if (rawStatus === "afastado" || rawStatus === "afastamento_inss") defaultValue = "Afastamento por INSS";
  else if (rawStatus === "atestado") defaultValue = "Atestado";
  else if (rawStatus === "falta_pad") defaultValue = "Falta informada ao RH";
  else if (rawStatus === "vacancia") defaultValue = "Vacância";
  else if (rawStatus === "cedido") defaultValue = "Cedido";

  return {
    profissional_id,
    dias_trabalhados: defaultValue,
    faltas_justificadas: defaultValue,
    faltas_injustificadas: defaultValue,
    ferias: defaultValue,
    licencas: defaultValue,
    afastamentos: defaultValue,
    horas_extras: defaultValue,
    plantoes_extras: defaultValue,
    adicional_noturno: defaultValue,
    atestado: defaultValue,
    he_50: defaultValue,
    he_100: defaultValue,
    sobreaviso: defaultValue,
    incentivo: defaultValue,
    licenca_premio: defaultValue,
    ferias_terco: defaultValue,
    ferias_integral: defaultValue,
    sal_sub_h: defaultValue,
    aulas_suplementares: defaultValue,
    observacoes: null,
    status_linha: "pendente",
    observacao_analise: null,
    _new: novo,
    _dirty: novo,
  };
}

function FrequenciaDetalhe() {
  const { id } = Route.useParams();
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const pedirTermoDoc = useTermoAceite();
  const qc = useQueryClient();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [obs, setObs] = useState("");
  // Observação da folha com alteração ainda não confirmada pelo servidor.
  const [obsPendente, setObsPendente] = useState(false);
  const obsPendenteRef = useRef(false);
  const obsBaseRef = useRef("");
  const obsCarregadaRef = useRef(false);
  const marcarObsPendente = useCallback((pendente: boolean) => {
    obsPendenteRef.current = pendente;
    setObsPendente(pendente);
  }, []);
  const [anexosOpenFor, setAnexosOpenFor] = useState<Linha | null>(null);
  const [copiarDialog, setCopiarDialog] = useState<null | {
    prevLabel: string;
    prevRows: Array<{ profissional_id: string } & Record<string, number>>;
    prevProfIds: Set<string>;
  }>(null);
  const [pendFor, setPendFor] = useState<Linha | null>(null);
  const [pendTitulo, setPendTitulo] = useState("");
  const [pendDesc, setPendDesc] = useState("");
  const [confirmacaoStatus, setConfirmacaoStatus] = useState<StatusFreq | "enviar_e_aprovar" | null>(null);
  const [motivosDevolucao, setMotivosDevolucao] = useState<string[]>([]);
  const [detalheDevolucao, setDetalheDevolucao] = useState("");
  const [trilhaAberta, setTrilhaAberta] = useState(false);
  const [enviandoEAprovando, setEnviandoEAprovando] = useState(false);
  const envioAprovacaoLock = useRef(false);
  const autoAdded = useRef(false);
  const inputsRef = useRef<(HTMLInputElement | null)[][]>([]);
  const canGerenciarPend = has("pendencia.gerenciar");

  const { data: frequencia } = useQuery({
    queryKey: ["frequencia", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencias")
        .select(
          "id, tipo, status, data_envio, data_aprovacao, observacoes, competencia_unidade_id, competencia_unidades(id, unidade_id, competencia_id, unidades(id, nome, sigla), competencias(id, ano, mes, prazo_envio))",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const statusEmRetificacao = ["devolvida", "com_pendencias"].includes(
    String(frequencia?.status ?? "").toLowerCase(),
  );
  const { data: justificativaDevolucao } = useQuery({
    queryKey: ["frequencia-ultima-justificativa-retificacao", id],
    enabled: !!frequencia && statusEmRetificacao,
    staleTime: 30_000,
    queryFn: async () => {
      const { data: historico } = await supabase
        .from("frequencia_historico")
        .select("justificativa, created_at")
        .eq("frequencia_id", id)
        .in("status_novo", ["devolvida", "com_pendencias"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const motivoAtual = String(historico?.justificativa ?? "").trim();
      if (motivoAtual) return motivoAtual;

      const { data: legado } = await supabase
        .from("frequencia_aprovacoes")
        .select("observacoes, created_at")
        .eq("frequencia_id", id)
        .in("status_novo", ["devolvida", "com_pendencias"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return String(legado?.observacoes ?? "").trim() || null;
    },
  });

  useEffect(() => {
    if (!frequencia) return;
    // Não sobrescreve observação digitada e ainda não confirmada (ex.:
    // refetch após o autosave enquanto o usuário continua digitando).
    if (obsPendenteRef.current) return;
    const valor = frequencia.observacoes ?? "";
    setObs(valor);
    obsBaseRef.current = valor;
    obsCarregadaRef.current = true;
  }, [frequencia]);

  const unidadeId = frequencia?.competencia_unidades?.unidade_id;
  const tipo = frequencia?.tipo;
  const isEfetivo = tipo === "efetivos";
  const colunas = isEfetivo ? COLS_EFETIVOS : COLS_CONTRATADOS;
  const firstExtraIdx = colunas.findIndex((c) => c.extra);
  const fmtRef = (v: number | null | undefined) => (v == null ? "—" : String(v));

  const { data: profissionais } = useQuery({
    queryKey: ["profissionais-unidade", unidadeId, tipo],
    enabled: !!unidadeId && !!tipo,
    queryFn: async () => {
      const naturezas = tipo === "efetivos" ? NATUREZAS_EFETIVOS : NATUREZAS_CONTRATADOS;
      const { data, error } = await supabase
        .from("profissionais")
        .select(
          "id, nome_completo, matricula, cpf, cargo_id, funcao_id, vinculo_id, proj, h_p, c_h, jorn, vinculos!inner(id, nome, natureza), status, situacao_funcional, setores(id, nome)",
        )
        .eq("unidade_id", unidadeId!)
        .not("status", "in", "(inativo)")
        .in("vinculos.natureza", naturezas)
        .order("nome_completo");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: rowsExistentes, isLoading: loadingRows } = useQuery({
    queryKey: ["frequencia-profissional", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_profissional")
        .select("*")
        .eq("frequencia_id", id)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!rowsExistentes) return;
    setLinhas((prev) => {
      const anteriores = new Map(prev.map((linha) => [linha.profissional_id, linha]));
      const next = rowsExistentes.map((r) => {
        const anterior = anteriores.get(r.profissional_id);
        if (anterior?._dirty) return anterior;
        return {
          id: r.id,
          profissional_id: r.profissional_id,
          dias_trabalhados: r.dias_trabalhados ?? 0,
          faltas_justificadas: r.faltas_justificadas ?? 0,
          faltas_injustificadas: r.faltas_injustificadas ?? 0,
          ferias: r.ferias ?? 0,
          licencas: r.licencas ?? 0,
          afastamentos: r.afastamentos ?? 0,
          horas_extras: r.horas_extras ?? 0,
          plantoes_extras: r.plantoes_extras ?? 0,
          adicional_noturno: r.adicional_noturno ?? 0,
          atestado: r.atestado ?? 0,
          he_50: r.he_50 ?? 0,
          he_100: r.he_100 ?? 0,
          sobreaviso: r.sobreaviso ?? 0,
          incentivo: r.incentivo ?? 0,
          licenca_premio: r.licenca_premio ?? 0,
          ferias_terco: (r as unknown as { ferias_terco?: number | string }).ferias_terco ?? 0,
          ferias_integral: (r as unknown as { ferias_integral?: number | string }).ferias_integral ?? 0,
          sal_sub_h: (r as unknown as { sal_sub_h?: number | string }).sal_sub_h ?? 0,
          aulas_suplementares: (r as unknown as { aulas_suplementares?: number | string }).aulas_suplementares ?? 0,
          observacoes: r.observacoes,
          status_linha: r.status_linha,
          observacao_analise: r.observacao_analise,
        };
      });
      linhasRef.current = next;
      return next;
    });
  }, [rowsExistentes]);

  const linhaProfIds = useMemo(
    () => Array.from(new Set((rowsExistentes ?? []).map((r) => r.profissional_id))),
    [rowsExistentes],
  );
  const { data: profissionaisLinhas } = useQuery({
    queryKey: ["profissionais-linhas", id, linhaProfIds],
    enabled: linhaProfIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select(
          "id, nome_completo, matricula, cpf, cargo_id, funcao_id, vinculo_id, proj, h_p, c_h, jorn, vinculos(id, nome, natureza), status, situacao_funcional, setores(id, nome)",
        )
        .in("id", linhaProfIds);
      if (error) throw error;
      return data ?? [];
    },
  });

  type ProfLite = {
    id: string;
    nome_completo: string;
    matricula: string | null;
    status?: string | null;
    situacao_funcional?: string | null;
    setores?: { id: string; nome: string } | null;
    cpf?: string | null;
    cargo_id?: string | null;
    funcao_id?: string | null;
    vinculo_id?: string | null;
    proj?: number | null;
    h_p?: number | null;
    c_h?: number | null;
    jorn?: number | null;
    vinculos?: { id: string; nome: string; natureza: string } | null;
  };

  const profMap = useMemo(() => {
    const m = new Map<string, ProfLite>();
    (profissionais ?? []).forEach((p) => m.set(p.id, p as unknown as ProfLite));
    (profissionaisLinhas ?? []).forEach((p) => {
      if (!m.has(p.id)) m.set(p.id, p as unknown as ProfLite);
    });
    return m;
  }, [profissionais, profissionaisLinhas]);

  const linhasEfetivosExportacao = useMemo(() => {
    if (!isEfetivo) return linhas;
    const idsProfissionais = new Set((profissionais ?? []).map((p) => p.id));
    const byProf = new Map(linhas.map((l) => [l.profissional_id, l]));
    const linhasDaUnidade = (profissionais ?? []).map(
      (p) => byProf.get(p.id) ?? novaLinha(p.id, false, p),
    );
    const linhasPersistidasForaDaLista = linhas.filter(
      (l) => !idsProfissionais.has(l.profissional_id),
    );
    return [...linhasDaUnidade, ...linhasPersistidasForaDaLista];
  }, [isEfetivo, linhas, profissionais]);

  const temDadosParaExportar = isEfetivo ? linhasEfetivosExportacao.length > 0 : linhas.length > 0;

  const prazoBloqueado = bloqueadoPorPrazo({
    prazo: (frequencia as any)?.competencia_unidades?.competencias?.prazo_envio,
    perfilCodigo: (me as any)?.perfil_codigo,
    isMaster: !!(me as any)?.is_master,
  });

  const editable = frequencia?.status === "rascunho" || frequencia?.status === "com_pendencias" || frequencia?.status === "devolvida";
  const canEditar = has("frequencia.editar") && !prazoBloqueado;

  const subtipoFolha = frequencia?.tipo === "contratados" ? "contratados" : "efetivos";
  const submissaoId = (frequencia?.competencia_unidade_id as string | null | undefined) ?? null;
  const reenvioPendenteFn = useServerFn(reenvioAnexosPendente);
  const concluirReenvioFn = useServerFn(concluirReenvioAnexos);
  const { data: reenvioPendente, refetch: refetchReenvio } = useQuery({
    queryKey: ["reenvio-anexos-pendente", submissaoId, subtipoFolha],
    enabled: !!submissaoId,
    queryFn: async () =>
      (await reenvioPendenteFn({ data: { entidade_id: submissaoId!, subtipo: subtipoFolha } }))
        .pendente,
  });

  const { data: pendCounts } = useQuery({
    queryKey: ["frequencia-pendencias-por-linha", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_pendencias")
        .select("id, status, frequencia_profissional_id")
        .eq("frequencia_id", id)
        .is("deleted_at", null)
        .in("status", ["aberta", "respondida"]);
      if (error) throw error;
      const map = new Map<string, number>();
      (data ?? []).forEach((p) => {
        if (!p.frequencia_profissional_id) return;
        map.set(p.frequencia_profissional_id, (map.get(p.frequencia_profissional_id) ?? 0) + 1);
      });
      return map;
    },
  });

  const abrirPendFn = useServerFn(abrirPendenciaLinha);
  const abrirPendMutation = useMutation({
    mutationFn: async () => {
      if (!pendFor?.id) throw new Error("Salve a linha antes de abrir pendência.");
      if (!pendTitulo.trim()) throw new Error("Informe o título da pendência.");
      await abrirPendFn({
        data: {
          frequencia_id: id,
          frequencia_profissional_id: pendFor.id,
          titulo: pendTitulo.trim(),
          descricao: pendDesc.trim(),
        },
      });
    },
    onSuccess: () => {
      toast.success("Pendência aberta");
      setPendFor(null);
      setPendTitulo("");
      setPendDesc("");
      qc.invalidateQueries({ queryKey: ["frequencia-pendencias-por-linha", id] });
      qc.invalidateQueries({ queryKey: ["frequencia", id] });
      qc.invalidateQueries({ queryKey: ["pendencias"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const naoAdicionados = (profissionais ?? []).filter(
    (p) => !linhas.some((l) => l.profissional_id === p.id),
  );

  const autoInsertFn = useServerFn(inserirLinhasAuto);
  const autoInsertMutation = useMutation({
    mutationFn: async (pids: string[]) => {
      await autoInsertFn({ data: { frequencia_id: id, profissional_ids: pids } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["frequencia-profissional", id] });
    },
  });

  useEffect(() => {
    if (autoAdded.current) return;
    if (!editable || !canEditar) return;
    if (!profissionais || !rowsExistentes) return;
    const faltantes = profissionais
      .filter((p) => !rowsExistentes.some((r) => r.profissional_id === p.id))
      .map((p) => p.id);
    if (faltantes.length > 0) {
      autoAdded.current = true;
      autoInsertMutation.mutate(faltantes);
    } else {
      autoAdded.current = true;
    }
  }, [profissionais, rowsExistentes, editable, canEditar]);

  // ── Cópia local de recuperação (padrão das grades Efetivos/Contratados) ──
  // Chave própria por usuário + folha: não colide com o rascunho das grades.
  const chaveRascunho = me?.id
    ? `hsm:folha-detalhe-contingencia:v1:${JSON.stringify([me.id, id])}`
    : "";
  const [rascunho, setRascunho] = useState<RascunhoDetalhe | null>(null);
  const rascunhoAvisado = useRef(false);
  const podeEditarDetalhe = !!editable && !!canEditar;
  const rascunhoPronto = !!rowsExistentes && !loadingRows;

  const gravarRascunho = useCallback(
    (d: RascunhoDetalhe) => {
      try {
        const temConteudo = Object.keys(d.linhas).length > 0 || !!d.observacao;
        if (temConteudo) window.localStorage.setItem(d.chave, JSON.stringify(d));
        else window.localStorage.removeItem(d.chave);
        setRascunho(temConteudo ? d : null);
      } catch {
        if (!rascunhoAvisado.current) {
          rascunhoAvisado.current = true;
          toast.warning(
            "A cópia de recuperação neste navegador está indisponível. O salvamento normal continua ativo.",
          );
        }
      }
    },
    [],
  );

  useEffect(() => {
    setRascunho(null);
    if (!chaveRascunho) return;
    try {
      setRascunho(lerContingencia(window.localStorage, chaveRascunho) as RascunhoDetalhe | null);
    } catch {
      /* Storage pode estar bloqueado. */
    }
    const atualizar = (event: StorageEvent) => {
      if (event.key === chaveRascunho) {
        setRascunho(lerContingencia(window.localStorage, chaveRascunho) as RascunhoDetalhe | null);
      }
    };
    window.addEventListener("storage", atualizar);
    return () => window.removeEventListener("storage", atualizar);
  }, [chaveRascunho]);

  const linhasComoRecord = useCallback(
    (lista: Linha[]) => Object.fromEntries(lista.map((l) => [l.profissional_id, l] as const)),
    [],
  );

  /**
   * Registra na cópia local, de forma síncrona, o que foi digitado — antes
   * de qualquer salvamento. Fechar/recarregar a aba não perde a digitação:
   * ao voltar, o banner oferece Restaurar/Descartar.
   */
  const checkpointRascunho = useCallback(
    (antes: Linha[], depois: Linha[], obsDigitada?: string) => {
      if (!chaveRascunho || !podeEditarDetalhe || !rascunhoPronto) return;
      try {
        const existente = lerContingencia(
          window.localStorage,
          chaveRascunho,
        ) as RascunhoDetalhe | null;
        const proximo: RascunhoDetalhe = registrarAlteracoes(
          chaveRascunho,
          linhasComoRecord(antes),
          linhasComoRecord(depois),
          existente,
        );
        if (existente?.observacao) proximo.observacao = existente.observacao;
        if (obsDigitada !== undefined) {
          const base = existente?.observacao?.base ?? obsBaseRef.current;
          if (obsDigitada === base) delete proximo.observacao;
          else proximo.observacao = { base, valor: obsDigitada };
        }
        gravarRascunho(proximo);
      } catch {
        if (!rascunhoAvisado.current) {
          rascunhoAvisado.current = true;
          toast.warning("Não foi possível criar a cópia local; o salvamento normal continua ativo.");
        }
      }
    },
    [chaveRascunho, podeEditarDetalhe, rascunhoPronto, linhasComoRecord, gravarRascunho],
  );

  const removerLinhaDoRascunho = useCallback(
    (profissionalId: string) => {
      if (!chaveRascunho) return;
      try {
        const existente = lerContingencia(
          window.localStorage,
          chaveRascunho,
        ) as RascunhoDetalhe | null;
        if (!existente?.linhas[profissionalId]) return;
        const linhasRestantes = { ...existente.linhas };
        delete linhasRestantes[profissionalId];
        gravarRascunho({ ...existente, atualizadoEm: Date.now(), linhas: linhasRestantes });
      } catch {
        /* Cópia local indisponível: salvamento normal segue ativo. */
      }
    },
    [chaveRascunho, gravarRascunho],
  );

  // Retira da cópia local somente o que o servidor já confirmou.
  useEffect(() => {
    if (!rascunhoPronto || !rascunho || rascunho.chave !== chaveRascunho) return;
    const confirmado: RascunhoDetalhe = retirarConfirmadas(rascunho, linhasComoRecord(linhas));
    if (rascunho.observacao) confirmado.observacao = rascunho.observacao;
    if (
      confirmado.observacao &&
      obsCarregadaRef.current &&
      !obsPendenteRef.current &&
      obs === confirmado.observacao.valor
    ) {
      delete confirmado.observacao;
    }
    if (
      Object.keys(confirmado.linhas).length !== Object.keys(rascunho.linhas).length ||
      !!confirmado.observacao !== !!rascunho.observacao
    ) {
      gravarRascunho(confirmado);
    }
  }, [linhas, obs, rascunho, rascunhoPronto, chaveRascunho, linhasComoRecord, gravarRascunho]);

  const restaurarRascunho = useCallback(() => {
    if (!podeEditarDetalhe || !rascunhoPronto || !chaveRascunho) return;
    let d: RascunhoDetalhe | null = null;
    try {
      d = lerContingencia(window.localStorage, chaveRascunho) as RascunhoDetalhe | null;
    } catch {
      return;
    }
    if (!d) return;
    const atuais = linhasRef.current;
    const result = recuperarContingencia(
      d,
      linhasComoRecord(atuais),
      (profissionalId) => {
        const linha = atuais.find((l) => l.profissional_id === profissionalId);
        return !!linha && linha.status_linha === "pendente";
      },
    );
    let recuperadas = result.recuperadas;
    let ignoradas = result.ignoradas;
    if (result.recuperadas) {
      const next = atuais.map((l) => result.linhas[l.profissional_id] ?? l);
      linhasRef.current = next;
      setLinhas(next);
    }
    if (d.observacao) {
      if (!obsPendenteRef.current && obsRef.current === d.observacao.base) {
        setObs(d.observacao.valor);
        obsRef.current = d.observacao.valor;
        marcarObsPendente(d.observacao.valor !== d.observacao.base);
        recuperadas++;
      } else if (obsRef.current === d.observacao.valor) {
        // Já está na tela/servidor: nada a recuperar.
      } else {
        ignoradas++;
      }
    }
    if (recuperadas) {
      // Mantém os patches na cópia local até o autosave confirmar.
      autosaveRef.current.schedule();
      toast.success(`${recuperadas} alteração(ões) recuperada(s) para salvamento.`);
    }
    if (ignoradas) {
      toast.warning(
        `${ignoradas} alteração(ões) não recuperada(s): dados alterados ou edição bloqueada. A cópia foi preservada.`,
      );
    }
  }, [podeEditarDetalhe, rascunhoPronto, chaveRascunho, linhasComoRecord, marcarObsPendente]);

  const descartarRascunho = useCallback(() => {
    if (
      !chaveRascunho ||
      !window.confirm(
        "Descartar somente a cópia de recuperação deste navegador? Os dados da folha não serão apagados.",
      )
    ) {
      return;
    }
    gravarRascunho({ versao: 1, chave: chaveRascunho, atualizadoEm: Date.now(), linhas: {} });
  }, [chaveRascunho, gravarRascunho]);

  // O que está digitado na tela já aparece; só oferece recuperação do que
  // não está pendente na tela (ex.: após fechar/recarregar a aba).
  const rascunhoRecuperavel =
    rascunho && rascunho.chave === chaveRascunho
      ? Object.keys(rascunho.linhas).filter(
          (profissionalId) =>
            !linhas.find((l) => l.profissional_id === profissionalId)?._dirty,
        ).length +
        (rascunho.observacao && !obsPendente && obs !== rascunho.observacao.valor ? 1 : 0)
      : 0;
  const podeRestaurarRascunho = podeEditarDetalhe && rascunhoPronto;

  const addProfissional = (pid: string) => {
    if (linhas.some((l) => l.profissional_id === pid)) {
      toast.error("Profissional já está nesta frequência — linha duplicada não foi adicionada.");
      return;
    }
    const antes = linhasRef.current;
    const next = [...antes, { ...novaLinha(pid, true, profMap.get(pid)), _dirty: true }];
    checkpointRascunho(antes, next);
    linhasRef.current = next;
    setLinhas(next);
    autosaveRef.current.schedule();
  };

  const addTodos = () => {
    const antes = linhasRef.current;
    const next = [
      ...antes,
      ...naoAdicionados.map((p) => ({ ...novaLinha(p.id, true, p), _dirty: true })),
    ];
    checkpointRascunho(antes, next);
    linhasRef.current = next;
    setLinhas(next);
    autosaveRef.current.schedule();
  };

  const updateLinha = (idx: number, patch: Partial<Linha>) => {
    const antes = linhasRef.current;
    const next = antes.map((l, i) => (i === idx ? { ...l, ...patch, _dirty: true } : l));
    checkpointRascunho(antes, next);
    linhasRef.current = next;
    setLinhas(next);
    autosaveRef.current.schedule();
  };

  const removeLinha = (idx: number) => {
    const removida = linhasRef.current[idx];
    // Linha já gravada não é excluída só da tela: voltaria ao recarregar.
    // A remoção definitiva é a exclusão administrativa, com confirmação.
    if (removida?.id && !removida._new) {
      toast.warning(
        "Esta linha já está salva no banco e não é excluída por aqui. Use a exclusão administrativa para removê-la.",
      );
      return;
    }
    const next = linhasRef.current.filter((_, i) => i !== idx);
    linhasRef.current = next;
    setLinhas(next);
    if (removida) removerLinhaDoRascunho(removida.profissional_id);
  };

  const planilhaVazia =
    linhas.length > 0 && linhas.every((l) => ALL_NUM_FIELDS.every((f) => !l[f] || Number(l[f]) === 0));

  const abrirCopiarPrevia = async () => {
    if (!frequencia || !comp || !cu?.unidade_id) return;
    const prevMes = comp.mes === 1 ? 12 : comp.mes - 1;
    const prevAno = comp.mes === 1 ? comp.ano - 1 : comp.ano;
    const prevLabel = `${String(prevMes).padStart(2, "0")}/${prevAno}`;
    try {
      const { data: prevComp, error: e1 } = await supabase
        .from("competencias")
        .select("id")
        .eq("mes", prevMes)
        .eq("ano", prevAno)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      if (e1) throw e1;
      if (!prevComp) {
        toast.error(`Não há competência anterior (${prevLabel}) cadastrada.`);
        return;
      }

      const { data: prevCU, error: e2 } = await supabase
        .from("competencia_unidades")
        .select("id")
        .eq("competencia_id", prevComp.id)
        .eq("unidade_id", cu.unidade_id)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      if (e2) throw e2;
      if (!prevCU) {
        toast.error(`Unidade não teve competência ${prevLabel}.`);
        return;
      }

      const { data: prevFreq, error: e3 } = await supabase
        .from("frequencias")
        .select("id")
        .eq("competencia_unidade_id", prevCU.id)
        .eq("tipo", frequencia.tipo)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      if (e3) throw e3;
      if (!prevFreq) {
        toast.error(`Não há folha ${frequencia.tipo} na competência ${prevLabel}.`);
        return;
      }

      const { data: prevRowsRaw, error: e4 } = await supabase
        .from("frequencia_profissional")
        .select(
          "profissional_id, dias_trabalhados, faltas_justificadas, faltas_injustificadas, ferias, licencas, afastamentos, horas_extras, plantoes_extras, adicional_noturno, atestado, he_50, he_100, sobreaviso, incentivo, licenca_premio, ferias_terco, ferias_integral, sal_sub_h, aulas_suplementares",
        )
        .eq("frequencia_id", prevFreq.id)
        .is("deleted_at", null);
      if (e4) throw e4;

      const prevRows = (prevRowsRaw ?? []).map(
        (r) => r as unknown as Record<string, number> & { profissional_id: string },
      );
      const prevProfIds = new Set(prevRows.map((r) => r.profissional_id));
      setCopiarDialog({ prevLabel, prevRows, prevProfIds });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const confirmarCopiar = () => {
    if (!copiarDialog) return;
    const mapa = new Map<string, { profissional_id: string } & Record<string, number>>();
    copiarDialog.prevRows.forEach((r) => mapa.set(r.profissional_id, r));
    const antesCopiar = linhasRef.current;
    const proximos = antesCopiar.map((l) => {
      const eZero = ALL_NUM_FIELDS.every((f) => Number(l[f]) === 0);
      if (!eZero) return l;
      const src = mapa.get(l.profissional_id);
      if (!src) return l;
      const patch: Partial<Linha> = {};
      for (const f of ALL_NUM_FIELDS) patch[f] = Number(src[f]) || 0;
      return {
        ...l,
        ...patch,
        status_linha: "pendente" as StatusLinha,
        observacao_analise: null,
        _dirty: true,
      };
    });
    const idsAtuais = new Set(proximos.map((l) => l.profissional_id));
    const faltantes = [...copiarDialog.prevProfIds].filter(
      (pid) => !idsAtuais.has(pid) && (profissionais ?? []).some((p) => p.id === pid),
    );
    for (const pid of faltantes) proximos.push(novaLinha(pid, true, profMap.get(pid)));
    checkpointRascunho(antesCopiar, proximos);
    linhasRef.current = proximos;
    setLinhas(proximos);
    setCopiarDialog(null);
    toast.success(`Valores de ${copiarDialog.prevLabel} copiados. Confira e clique em Salvar.`);
  };

  const isRowEditable = (l: Linha) => !!editable && !!canEditar && l.status_linha === "pendente";

  const findNextEditableRow = (fromIdx: number, dir: 1 | -1) => {
    for (let i = fromIdx + dir; i >= 0 && i < linhas.length; i += dir) {
      if (isRowEditable(linhas[i])) return i;
    }
    return -1;
  };

  const focusCell = (r: number, c: number) => {
    const el = inputsRef.current[r]?.[c];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (c < colunas.length - 1) {
        focusCell(r, c + 1);
      } else {
        const nr = findNextEditableRow(r, 1);
        if (nr >= 0) focusCell(nr, 0);
      }
    } else if (e.key === "Tab") {
      if (!e.shiftKey && c === colunas.length - 1) {
        const nr = findNextEditableRow(r, 1);
        if (nr >= 0) {
          e.preventDefault();
          focusCell(nr, 0);
        }
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      const nr = findNextEditableRow(r, -1);
      if (nr >= 0) {
        const field = colunas[c].field;
        updateLinha(r, { [field]: Number(linhas[nr][field]) || 0 } as Partial<Linha>);
      }
    }
  };

  const handleCellPaste = (e: React.ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = e.clipboardData.getData("text");
    if (!text.includes("\t") && !text.includes("\n")) return;
    e.preventDefault();
    const rows = text
      .replace(/\r\n?/g, "\n")
      .replace(/\n$/, "")
      .split("\n")
      .map((line) => line.split("\t"));
    const errors: string[] = [];
    rows.forEach((cells, dr) =>
      cells.forEach((raw, dc) => {
        const v = raw.trim().replace(",", ".");
        if (v === "") return;
        if (!Number.isFinite(Number(v)))
          errors.push(`L${r + dr + 1}·C${colunas[c + dc]?.label ?? c + dc + 1}`);
      }),
    );
    if (errors.length) {
      toast.error(
        `Valores inválidos em: ${errors.slice(0, 5).join(", ")}${errors.length > 5 ? "..." : ""}`,
      );
      return;
    }
    const antesColar = linhasRef.current;
    const next = antesColar.map((l, idx) => {
      const dr = idx - r;
      if (dr < 0 || dr >= rows.length) return l;
      if (!isRowEditable(l)) return l;
      const cells = rows[dr];
      const patch: Partial<Linha> = {};
      cells.forEach((raw, dc) => {
        const targetCol = c + dc;
        if (targetCol >= colunas.length) return;
        const v = raw.trim().replace(",", ".");
        if (v === "") return;
        patch[colunas[targetCol].field] = Number(v);
      });
      return { ...l, ...patch, _dirty: true };
    });
    checkpointRascunho(antesColar, next);
    linhasRef.current = next;
    setLinhas(next);
    void autosaveRef.current.saveNow();
    toast.success(`${rows.length} linha(s) coladas.`);
  };

  const salvarFn = useServerFn(salvarLinhasFrequencia);
  const linhasRef = useRef<Linha[]>([]);
  linhasRef.current = linhas;
  const obsRef = useRef(obs);
  obsRef.current = obs;

  const autosaveRun = useCallback(async () => {
    const current = linhasRef.current;
    const dirty = current.filter((linha) => linha._dirty);
    const obsSnapshot = obsRef.current;
    const obsEstavaPendente = obsPendenteRef.current;
    // Nada pendente = já confirmado; não é falha de salvamento.
    if (!dirty.length && !obsEstavaPendente) return true;
    const snapshot = new Map(dirty.map((linha) => [linha.profissional_id, JSON.stringify(linha)]));
    const result = await salvarFn({
      data: {
        frequencia_id: id,
        observacoes: obsSnapshot,
        linhas: current.map((linha) => ({
          ...linha,
          id: linha.id ?? null,
          _new: !!linha._new,
          _dirty: !!linha._dirty,
          observacoes: linha.observacoes ?? null,
        })),
      },
    });
    if (!result?.ok || result.processadas !== dirty.length) return false;
    // Só limpa o pendente do que continua igual ao snapshot enviado; o que
    // foi digitado durante a resposta permanece pendente para a próxima rodada.
    const next = linhasRef.current.map((linha) =>
      snapshot.get(linha.profissional_id) === JSON.stringify(linha)
        ? { ...linha, _dirty: false, _new: false }
        : linha,
    );
    linhasRef.current = next;
    setLinhas(next);
    // Só marca a observação como salva se nada foi digitado durante a resposta.
    if (obsEstavaPendente && obsRef.current === obsSnapshot) {
      obsBaseRef.current = obsSnapshot;
      marcarObsPendente(false);
    }
    void qc.invalidateQueries({ queryKey: ["frequencia", id] });
    return true;
  }, [id, qc, salvarFn, marcarObsPendente]);

  const autosave = useAutosaveFolha({
    enabled: !!editable && !!canEditar,
    run: autosaveRun,
    delay: 900,
    onError: (error) =>
      toast.error(
        error instanceof Error
          ? `Falha no autosalvamento: ${error.message}`
          : "Falha no autosalvamento. As alterações continuam pendentes.",
      ),
  });
  const autosaveRef = useRef(autosave);
  autosaveRef.current = autosave;

  const temAlteracoesPendentes = useCallback(
    () =>
      linhasRef.current.some((linha) => !!linha._dirty) ||
      obsPendenteRef.current ||
      autosaveRef.current.hasPending(),
    [],
  );

  // Mesma proteção das grades: navegar tenta persistir antes de sair; se não
  // confirmar, pergunta ao usuário. Fechar/recarregar a aba mostra o aviso
  // nativo enquanto houver alteração pendente (a cópia local é a rede).
  useBlocker({
    shouldBlockFn: async () => {
      if (!temAlteracoesPendentes()) return false;
      const ok = await autosaveRef.current.saveNow();
      if (ok && !temAlteracoesPendentes()) return false;
      return !window.confirm(
        "Não foi possível confirmar o salvamento das alterações. Deseja sair mesmo assim?",
      );
    },
    enableBeforeUnload: () => temAlteracoesPendentes(),
  });

  useEffect(
    () => () => {
      if (temAlteracoesPendentes()) void autosaveRef.current.flush();
    },
    [temAlteracoesPendentes],
  );

  const salvarMutation = useMutation({
    mutationFn: async () => {
      if (!temAlteracoesPendentes()) return;
      // O botão Salvar usa a MESMA fila serial e a mesma proteção por
      // snapshot do autosave (padrão das grades): não há duas escritas
      // concorrentes e o que for digitado durante a resposta nunca é
      // marcado como salvo sem ter sido enviado — fica pendente e a fila
      // processa a rodada seguinte.
      const ok = await autosaveRef.current.saveNow();
      if (!ok) {
        throw new Error(
          "Não foi possível confirmar o salvamento. As alterações continuam pendentes nesta tela.",
        );
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["frequencia-profissional", id] });
      qc.invalidateQueries({ queryKey: ["frequencia", id] });
      if (temAlteracoesPendentes()) {
        autosaveRef.current.schedule();
        toast.success(
          "Frequência salva. Alterações feitas durante o salvamento serão enviadas em seguida.",
        );
      } else {
        toast.success("Frequência salva");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const alterarStatusFn = useServerFn(alterarStatusFrequencia);
  const invalidarCachesTramitacao = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["frequencia"] }),
      qc.invalidateQueries({ queryKey: ["frequencias"] }),
      qc.invalidateQueries({ queryKey: ["competencia-unidades-freq"] }),
      qc.invalidateQueries({ queryKey: ["linhas-retificacao-efetivos"] }),
      qc.invalidateQueries({ queryKey: ["linhas-retificacao-contratados"] }),
      qc.invalidateQueries({ queryKey: ["aprovacoes-list"] }),
      qc.invalidateQueries({ queryKey: ["frequencia-aprovacoes", id] }),
      qc.invalidateQueries({ queryKey: ["frequencia-historico-retificacao"] }),
      qc.invalidateQueries({ queryKey: ["frequencia-ultima-justificativa-retificacao", id] }),
      qc.invalidateQueries({ queryKey: ["frequencia-justificativas-retificacao"] }),
    ]);
  };
  const statusMutation = useRetryMutation({
    retry: { operation: "frequencia.alterar_status" },
    mutationFn: async ({ status, observacoes }: { status: StatusFreq; observacoes?: string | null }) => {
      if (status === "enviada") {
        await confirmarPersistenciaAntesDoReenvio(
          () => temAlteracoesPendentes(),
          () => autosaveRef.current.saveNow(),
          () => autosaveRef.current.hasPending(),
        );
      }
      await alterarStatusFn({ data: { frequencia_id: id, status, observacoes: observacoes ?? null } });
    },
    onSuccess: async (_result, { status }) => {
      await invalidarCachesTramitacao();
      toast.success(frequencyStatusSuccessMessage(status));
      setConfirmacaoStatus(null);
      setMotivosDevolucao([]);
      setDetalheDevolucao("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canEnviar = has("frequencia.enviar");
  const canAprovar = has("frequencia.aprovar");
  const canRejeitar = has("frequencia.rejeitar");
  const acaoStatusEmProcessamento = statusMutation.isPending || enviandoEAprovando;

  const confirmarAcaoStatus = async () => {
    const acao = confirmacaoStatus;
    if (!acao || acaoStatusEmProcessamento) return;
    if (acao === "enviar_e_aprovar") {
      if (envioAprovacaoLock.current) return;
      envioAprovacaoLock.current = true;
      setEnviandoEAprovando(true);
      try {
        await confirmarPersistenciaAntesDoReenvio(
          () => temAlteracoesPendentes(),
          () => autosaveRef.current.saveNow(),
          () => autosaveRef.current.hasPending(),
        );
        await alterarStatusFn({ data: { frequencia_id: id, status: "enviada" } });
        await alterarStatusFn({ data: { frequencia_id: id, status: "aprovada" } });
        await invalidarCachesTramitacao();
        toast.success("Folha enviada e aprovada com sucesso");
        setConfirmacaoStatus(null);
      } catch (e) {
        toast.error((e as Error).message ?? "Falha ao enviar e aprovar");
      } finally {
        envioAprovacaoLock.current = false;
        setEnviandoEAprovando(false);
      }
      return;
    }
    statusMutation.mutate({
      status: acao,
      observacoes:
        acao === "com_pendencias"
          ? montarTextoDevolucao(motivosDevolucao, detalheDevolucao)
          : null,
    });
  };

  const cu = frequencia?.competencia_unidades;
  const comp = cu?.competencias;

  const { data: parametros } = useMunicipioParametros();

  const { data: feriadosMes = [] } = useQuery({
    queryKey: ["feriados-mes", comp?.ano, comp?.mes],
    enabled: !!comp,
    queryFn: async () => {
      if (!comp) return [] as { data: string }[];
      const ini = `${comp.ano}-${String(comp.mes).padStart(2, "0")}-01`;
      const last = new Date(comp.ano, comp.mes, 0).getDate();
      const fim = `${comp.ano}-${String(comp.mes).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
      const { data, error } = await supabase
        .from("calendario_institucional")
        .select("data, tipo")
        .is("deleted_at", null)
        .in("tipo", ["feriado_nacional", "feriado_estadual", "feriado_municipal"])
        .gte("data", ini)
        .lte("data", fim);
      if (error) return [];
      return (data ?? []) as { data: string }[];
    },
  });

  const diasUteis = useMemo(() => {
    if (!comp) return null;
    const last = new Date(comp.ano, comp.mes, 0).getDate();
    const feriadosSet = new Set(feriadosMes.map((f) => f.data));
    let total = 0;
    for (let d = 1; d <= last; d++) {
      const dt = new Date(comp.ano, comp.mes - 1, d);
      const dow = dt.getDay();
      if (dow === 0 || dow === 6) continue;
      const iso = `${comp.ano}-${String(comp.mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (feriadosSet.has(iso)) continue;
      total++;
    }
    return total;
  }, [comp, feriadosMes]);

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const prazoEnvio = comp?.prazo_envio ? new Date(comp.prazo_envio + "T00:00:00") : null;
  const foraDoPrazo = !!prazoEnvio && hoje > prazoEnvio;
  const permitirForaPrazo = parametros?.permitir_envio_fora_prazo === true;
  const envioBloqueado = prazoBloqueado || (foraDoPrazo && !permitirForaPrazo);

  const exportarPDF = async () => {
    if (!frequencia) return;
    if (isEfetivo && comp) {
      try {
        const unidade = cu?.unidades?.nome ?? "UNIDADE";
        const grupos: Record<string, { codigo_setor: string; nome_setor: string; itens: any[] }> = {
          GERAL: { codigo_setor: "1", nome_setor: "GERAL", itens: [] },
        };
        
        for (const l of linhasEfetivosExportacao) {
          const p = profMap.get(l.profissional_id);
          const setor = p?.setores?.nome || "GERAL";
          if (!grupos[setor]) {
            grupos[setor] = { 
              codigo_setor: String(Object.keys(grupos).length + 1), 
              nome_setor: setor, 
              itens: [] 
            };
          }
        }

        for (const l of linhasEfetivosExportacao) {
          const p = profMap.get(l.profissional_id);
          const setor = p?.setores?.nome || "GERAL";
          grupos[setor].itens.push({
            profissional: {
              id: l.profissional_id,
              matricula: p?.matricula ?? null,
              nome: p?.nome_completo ?? l.profissional_id,
              cargo: p?.vinculos?.nome ?? null,
              setor: p?.setores?.nome || "GERAL",
              proj: p?.proj ?? null,
              h_p: p?.h_p ?? null,
              c_h: p?.c_h ?? null,
              jorn: p?.jorn ?? null,
            },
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
        const { gerarFolhaEfetivosOficial } = await import("@/lib/pdf-folha-efetivos-oficial");
        const unidadesExport = [
          {
            codigo_unidade: "1.18.XXX",
            nome_unidade: unidade,
            grupos: Object.values(grupos).sort((a, b) => a.nome_setor.localeCompare(b.nome_setor)),
          },
        ];

        await gerarFolhaEfetivosOficial({
          competencia: { mes: comp.mes, ano: comp.ano },
          unidades: unidadesExport,
          emitidoPor: me?.nome_completo ?? me?.email ?? "SISTEMA",
          unidadeId: cu?.unidade_id ?? null,
          secretariaId: me?.secretaria_id ?? null,
          frequenciaId: frequencia.id,
        });

      } catch (e: any) {
        toast.error(e?.message ?? "Falha ao gerar PDF Oficial.");
      }
      return;
    }
    const unidadeNome0 = cu?.unidades?.nome ?? "—";
    const compLabel0 = comp ? `${String(comp.mes).padStart(2, "0")}/${comp.ano}` : "—";
    const ok = await pedirTermoDoc({
      nome: me?.nome_completo,
      cargo: me?.perfil_nome,
      unidade: unidadeNome0,
      documento: `Folha de Frequência ${frequencia.tipo.toUpperCase()} — ${unidadeNome0} — ${compLabel0}`,
    });
    if (!ok) return;
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const unidade = cu?.unidades?.nome ?? "—";
    const compLabel = comp ? `${String(comp.mes).padStart(2, "0")}/${comp.ano}` : "—";

    const info = await loadMunicipioInfo();
    const startY = drawInstitutionalHeader(
      doc,
      info,
      `Folha de Frequência — ${frequencia.tipo.toUpperCase()}`,
    );
    doc.setFontSize(10);
    doc.text(`Unidade: ${unidade}`, 14, startY + 4);
    doc.text(`Competência: ${compLabel}`, 14, startY + 10);
    doc.text(`Status: ${statusLabel("frequencia", frequencia.status)}`, 14, startY + 16);

    autoTable(doc, {
      startY: startY + 22,
      styles: { fontSize: 8, cellPadding: 1.5 },
      headStyles: { fillColor: [30, 41, 59] },
      head: [["#", "Profissional", ...colunas.map((c) => c.label), "Análise"]],
      body: linhas.map((l, i) => {
        const p = profMap.get(l.profissional_id);
        return [
          String(i + 1),
          p?.nome_completo ?? l.profissional_id,
          ...colunas.map((c) => l[c.field]),
          STATUS_LINHA_LABEL[l.status_linha],
        ];
      }),
    });

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60;
    doc.setFontSize(9);
    if (obs) {
      doc.text("Observações:", 14, finalY + 8);
      doc.text(doc.splitTextToSize(obs, 260), 14, finalY + 13);
    }

    const assinDoc = await resolverAssinaturasDocumento("frequencia", {
      unidadeId: cu?.unidade_id ?? null,
      frequenciaId: frequencia.id,
    });
    if (assinDoc.some((a) => a.tipo_assinatura !== "logo")) {
      drawAssinaturasBlock(doc, assinDoc, {
        startY: doc.internal.pageSize.getHeight() - 60,
      });
    } else {
      drawSignatureFooter(doc, doc.internal.pageSize.getHeight() - 60);
    }

    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 14, pageHeight - 8);

    let _sigFreq: Awaited<ReturnType<typeof registrarDocumentoAssinado>> | null = null;
    try {
      const sig = await registrarDocumentoAssinado({
        tipo: "frequencia",
        referencia_id: frequencia.id,
        descricao: `Folha de Frequência ${frequencia.tipo.toUpperCase()} — ${unidade} — ${compLabel}`,
        dados: {
          frequencia_id: frequencia.id,
          unidade,
          competencia: compLabel,
          tipo: frequencia.tipo,
          total_linhas: linhas.length,
        },
        termoAceite: true,
      });
      drawSignatureStamp(doc, sig);
      _sigFreq = sig;
    } catch (err) {
      logger.error("frequencia.signature_failed", { error: err });
    }
    if (_sigFreq) {
      try {
        await armazenarPdfAssinado(_sigFreq, doc.output("blob"));
      } catch {
        /* best effort */
      }
    }

    await finalizarPdf(doc, {
      filename: `frequencia-${unidade}-${compLabel.replace("/", "-")}.pdf`,
      tipo: "frequencia",
      assinaturas: assinDoc,
    });
    void auditClient.action(AUDIT_ACOES.EXPORT_PDF, {
      tabela: "frequencias",
      registro_id: frequencia.id,
      contexto: { tipo: "frequencia", unidade, competencia: compLabel },
    });
  };

  const exportarExcelEfetivos = async () => {
    if (!isEfetivo || !comp) return;
    try {
      const unidadeNome = cu?.unidades?.nome ?? "UNIDADE";
      const { gerarExcelFolhaEfetivos } = await import("@/lib/excel-folha-efetivos");
      await gerarExcelFolhaEfetivos({
        competencia: { mes: comp.mes, ano: comp.ano },
        unidadeNome,
        itens: linhasEfetivosExportacao.map((l) => {
          const p = profMap.get(l.profissional_id);
          return {
            profissional: {
              matricula: p?.matricula ?? null,
              nome: p?.nome_completo ?? l.profissional_id,
              cpf: p?.cpf ?? null,
              cargo: p?.vinculos?.nome ?? null,
              setor: "GERAL",
            },
            linha: l,
          };
        }),
      });
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao gerar Excel.");
    }
  };

  if (!frequencia) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando...</div>;
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-muted/25 p-3 shadow-sm sm:p-4">
        <Button asChild variant="ghost" size="sm" className="h-9 rounded-lg px-2">
          <Link to="/frequencias">
            <ArrowLeft className="mr-1 h-4 w-4" />
            Voltar para Gestão de Frequências
          </Link>
        </Button>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">Folha de frequência · {(frequencia.tipo ?? "").toUpperCase()}</p>
            <h1 className="break-words text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {cu?.unidades?.nome} — <span className="capitalize">{frequencia.tipo}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-lg bg-muted/60 px-2.5 py-1.5">Competência {comp ? `${String(comp.mes).padStart(2, "0")}/${comp.ano}` : "—"}</span>
              <span className="rounded-lg bg-muted/60 px-2.5 py-1.5">{linhas.length} profissional(is)</span>
              {diasUteis !== null && <span className="rounded-lg bg-muted/60 px-2.5 py-1.5">Dias úteis: {diasUteis}</span>}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge domain="frequencia" value={frequencia.status} />
              <Button
                size="sm"
                variant="outline"
                className="h-9 rounded-lg"
                onClick={() => setTrilhaAberta(true)}
              >
                <History className="mr-1.5 h-4 w-4" />
                Histórico de tramitação
              </Button>
            </div>
            {(frequencia.data_envio || frequencia.data_aprovacao) && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {frequencia.data_envio && (
                  <span>Enviada em {new Date(frequencia.data_envio).toLocaleString("pt-BR")}</span>
                )}
                {frequencia.data_aprovacao && (
                  <span>Aprovada em {new Date(frequencia.data_aprovacao).toLocaleString("pt-BR")}</span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {prazoBloqueado && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <span>{MSG_PRAZO_ENCERRADO}</span>
        </div>
      )}
      {statusEmRetificacao && (
        <div role="alert" className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-sm text-amber-900 dark:text-amber-200">
          <p className="font-semibold">Folha devolvida para correção</p>
          {justificativaDevolucao && extrairMotivosDevolucao(justificativaDevolucao).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {extrairMotivosDevolucao(justificativaDevolucao).map((motivo) => (
                <span key={motivo} className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold">
                  {motivo}
                </span>
              ))}
            </div>
          )}
          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed">
            {justificativaDevolucao
              ? <>O que corrigir, registrado pelo RH: <span className="font-medium">{justificativaDevolucao}</span></>
              : "Não há justificativa textual disponível no histórico desta devolução."}
          </p>
        </div>
      )}

      {rascunhoRecuperavel > 0 && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-warning/40 bg-warning-soft p-4 text-warning-soft-foreground shadow-sm sm:flex-row sm:items-start"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-warning/30 bg-background/70">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            <p className="font-semibold">Alterações recuperáveis neste navegador</p>
            <p className="text-xs leading-relaxed">
              {rascunhoRecuperavel}{" "}
              {rascunhoRecuperavel === 1
                ? "alteração possui"
                : "alterações possuem"}{" "}
              uma cópia local (linhas e/ou observação) ainda não confirmada pelo
              servidor. A recuperação preserva os dados já salvos e respeita as
              permissões atuais.
            </p>
            {!podeRestaurarRascunho && (
              <p className="text-xs font-medium">
                A recuperação está indisponível enquanto esta folha não puder ser editada.
              </p>
            )}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-10 rounded-xl px-4"
              disabled={!podeRestaurarRascunho}
              onClick={restaurarRascunho}
            >
              <RotateCcw className="h-4 w-4" />
              Restaurar
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-10 rounded-xl border-destructive/30 px-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={descartarRascunho}
            >
              <Trash2 className="h-4 w-4" />
              Descartar cópia
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4">
        <AutosaveBadge status={autosave.status} onRetry={autosave.retry} />
        {canEditar && editable && (
          <Button className="h-10 rounded-lg"
            size="sm"
            onClick={() => salvarMutation.mutate()}
            disabled={salvarMutation.isPending}
          >
            <Save className="mr-1 h-4 w-4" />
            Salvar
          </Button>
        )}
        {canEnviar && ["rascunho", "devolvida", "com_pendencias"].includes(String(frequencia.status).toLowerCase()) && (
          <div className="flex flex-col">
            <Button className="h-10 rounded-lg"
              size="sm"
              variant="default"
              disabled={envioBloqueado || acaoStatusEmProcessamento}
              title={envioBloqueado ? "Envio bloqueado: prazo da competência expirado" : undefined}
              onClick={() => setConfirmacaoStatus("enviada")}
            >
              {statusMutation.isPending && statusMutation.variables?.status === "enviada" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
              {statusEmRetificacao ? "Reenviar para análise" : "Enviar para análise"}
            </Button>
            {envioBloqueado && (
              <span className="mt-1 text-xs text-destructive">
                Prazo de envio expirou em {prazoEnvio?.toLocaleDateString("pt-BR")}. Solicite à SMS
                liberar "envio fora do prazo" na Configuração.
              </span>
            )}
            {foraDoPrazo && permitirForaPrazo && (
              <span className="mt-1 text-xs text-warning-soft-foreground">
                Envio fora do prazo — será registrado em auditoria.
              </span>
            )}
          </div>
        )}
        {canEnviar && canAprovar && frequencia.status === "rascunho" && (
          <Button className="h-10 rounded-lg"
            size="sm"
            variant="default"
            disabled={envioBloqueado || acaoStatusEmProcessamento}
            title={
              envioBloqueado
                ? "Envio bloqueado: prazo da competência expirado"
                : "Envia e aprova em uma única etapa (perfil com autoridade plena)"
            }
            onClick={() => setConfirmacaoStatus("enviar_e_aprovar")}
          >
            {enviandoEAprovando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
            Enviar e aprovar
          </Button>
        )}
        {canAprovar && (frequencia.status === "enviada" || frequencia.status === "em_analise") && (
          <Button className="h-10 rounded-lg" size="sm" variant="default" disabled={acaoStatusEmProcessamento}
            onClick={() => setConfirmacaoStatus("aprovada")}>
            {statusMutation.isPending && statusMutation.variables?.status === "aprovada" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
            Aprovar
          </Button>
        )}
        {canRejeitar && (frequencia.status === "enviada" || frequencia.status === "em_analise") && (
          <Button className="h-10 rounded-lg"
            size="sm"
            variant="destructive"
            disabled={acaoStatusEmProcessamento}
            onClick={() => setConfirmacaoStatus("com_pendencias")}
          >
            {statusMutation.isPending && statusMutation.variables?.status === "com_pendencias" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <XCircle className="mr-1 h-4 w-4" />}
            Retornar com pendências
          </Button>
        )}

        <Button className="h-10 rounded-lg" size="sm" variant="outline" onClick={exportarPDF} disabled={!temDadosParaExportar}>
          <FileDown className="mr-1 h-4 w-4" />
          {isEfetivo ? "PDF Oficial" : "Exportar PDF"}
        </Button>
        {isEfetivo && (
          <Button className="h-10 rounded-lg"
            size="sm"
            variant="outline"
            onClick={exportarExcelEfetivos}
            disabled={!linhasEfetivosExportacao.length}
          >
            <FileSpreadsheet className="mr-1 h-4 w-4" />
            Exportar Excel
          </Button>
        )}
        {editable && canEditar && planilhaVazia && (
          <Button className="h-10 rounded-lg" size="sm" variant="outline" onClick={abrirCopiarPrevia}>
            <Copy className="mr-1 h-4 w-4" />
            Copiar mês anterior
          </Button>
        )}
      </div>

      {editable && canEditar && naoAdicionados.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
          <span className="text-sm text-muted-foreground">
            {naoAdicionados.length} profissional(is) ainda não incluídos.
          </span>
          <Button size="sm" variant="outline" onClick={addTodos}>
            <Plus className="mr-1 h-4 w-4" />
            Adicionar todos
          </Button>
        </div>
      )}

      {frequencia?.competencia_unidade_id && (
        <div className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4">
          {reenvioPendente && (
            <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
              A gestão solicitou o reenvio de documentos desta folha. Envie os arquivos abaixo — a
              edição dos dados permanece bloqueada.
            </div>
          )}
          <AnexosEntidade
            entidadeId={frequencia.competencia_unidade_id as string}
            tipoEntidade="frequencia_submissao"
            subtipo={frequencia.tipo === "contratados" ? "contratados" : "efetivos"}
            unidadeId={unidadeId ?? null}
            canEdit={(editable && canEditar) || (!!reenvioPendente && has("documento.upload"))}
            onUploaded={() => {
              if (!reenvioPendente || !submissaoId) return;
              void concluirReenvioFn({
                data: { entidade_id: submissaoId, subtipo: subtipoFolha },
              }).then(() => refetchReenvio());
            }}
            mostrarLixeira={false}
            titulo="Documentos de justificativa da folha"
          />
        </div>
      )}

      <Dialog open={!!confirmacaoStatus} onOpenChange={(open) => {
        if (!open && !acaoStatusEmProcessamento) setConfirmacaoStatus(null);
      }}>
        <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {confirmacaoStatus === "enviar_e_aprovar" ? "Confirmar envio e aprovação"
                : confirmacaoStatus === "enviada" ? (statusEmRetificacao ? "Confirmar reenvio para análise" : "Confirmar envio para análise")
                  : confirmacaoStatus === "aprovada" ? "Confirmar aprovação institucional"
                    : "Confirmar devolução com pendências"}
            </DialogTitle>
            <DialogDescription>Confira os dados abaixo antes de confirmar a ação. Nenhuma alteração será feita até a confirmação.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-muted/30 p-4 text-sm">
            <div className="col-span-2 min-w-0">
              <p className="text-xs text-muted-foreground">Unidade</p>
              <p className="truncate font-semibold" title={cu?.unidades?.nome ?? ""}>{cu?.unidades?.nome ?? "Unidade não identificada"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Competência</p>
              <p className="font-semibold tabular-nums">{comp ? `${String(comp.mes).padStart(2, "0")}/${comp.ano}` : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Tipo da folha</p>
              <p className="font-semibold capitalize">{tipo ?? "—"}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-muted-foreground">Profissionais afetados</p>
              <p className="font-semibold tabular-nums">{linhas.length.toLocaleString("pt-BR")}</p>
            </div>
          </div>
          {confirmacaoStatus === "com_pendencias" && (
            <>
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">A folha será devolvida à unidade para correção, mantendo o registro da decisão na trilha existente.</p>
              <DevolucaoGuiadaFields
                motivos={motivosDevolucao}
                onMotivos={setMotivosDevolucao}
                detalhe={detalheDevolucao}
                onDetalhe={setDetalheDevolucao}
                disabled={acaoStatusEmProcessamento}
              />
            </>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmacaoStatus(null)} disabled={acaoStatusEmProcessamento}>Cancelar</Button>
            <Button variant={confirmacaoStatus === "com_pendencias" ? "destructive" : "default"}
              onClick={() => void confirmarAcaoStatus()}
              disabled={acaoStatusEmProcessamento || !confirmacaoStatus || (confirmacaoStatus === "enviar_e_aprovar" && envioBloqueado) || (confirmacaoStatus === "com_pendencias" && !devolucaoGuiadaValida(motivosDevolucao, detalheDevolucao))}>
              {acaoStatusEmProcessamento ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
              {acaoStatusEmProcessamento ? "Processando..." : confirmacaoStatus === "enviar_e_aprovar" ? "Confirmar envio e aprovação" : confirmacaoStatus === "enviada" ? (statusEmRetificacao ? "Confirmar reenvio" : "Confirmar envio") : confirmacaoStatus === "aprovada" ? "Confirmar aprovação" : "Confirmar devolução"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TrilhaDialog
        freqId={trilhaAberta ? id : null}
        open={trilhaAberta}
        onClose={() => setTrilhaAberta(false)}
      />

      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card shadow-sm custom-scrollbar">
        <div className="flex items-center gap-2 border-b border-border/60 bg-muted/25 px-3 py-2 text-[11px] text-muted-foreground md:hidden">
          Deslize a tabela horizontalmente para consultar todos os campos e ações.
        </div>
        {loadingRows ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Carregando...</div>
        ) : !linhas.length ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Nenhum profissional adicionado à planilha.
          </div>
        ) : (
          <table aria-label="Lançamentos individuais da folha de frequência" className="w-full min-w-[980px] text-sm">
            <thead className="sticky top-0 z-10 border-b bg-muted/95 backdrop-blur-sm">
              <tr className="text-left">
                <th className="p-2">Profissional</th>
                {isEfetivo && (
                  <>
                    <th className="p-2 whitespace-nowrap bg-muted/30">Proj</th>
                    <th className="p-2 whitespace-nowrap bg-muted/30">H.P</th>
                    <th className="p-2 whitespace-nowrap bg-muted/30">C.H</th>
                    <th className="p-2 whitespace-nowrap bg-muted/30">Jorn</th>
                  </>
                )}
                {colunas.map((c, i) => (
                  <th
                    key={c.field}
                    className={`p-2 whitespace-nowrap ${i === firstExtraIdx ? "border-l-2 border-dashed border-muted-foreground/30" : ""}`}
                    title={c.extra ? "Campo adicional SMS (fora do modelo oficial)" : undefined}
                  >
                    {c.label}
                    {c.extra && <span className="ml-1 text-[10px] text-muted-foreground">SMS</span>}
                  </th>
                ))}
                <th className="p-2">Análise</th>
                <th className="p-2 text-center">Anexos</th>
                <th className="p-2 text-center">Pend.</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, idx) => {
                const p = profMap.get(l.profissional_id);
                return (
                  <tr key={l.id ?? `new-${idx}`} className="border-b border-border/60 transition-colors odd:bg-background even:bg-muted/[0.16] hover:bg-primary/[0.035] last:border-0">
                    <td className="p-2">
                      <div className="font-medium">
                        {p?.nome_completo ?? "Profissional indisponível"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Mat. {p?.matricula ?? "—"}
                        {p?.setores?.nome ? ` · Setor: ${p.setores.nome}` : ""}
                        {p?.vinculos?.nome ? ` · ${p.vinculos.nome}` : ""}
                      </div>
                    </td>
                    {isEfetivo && (
                      <>
                        <td className="p-2 bg-muted/20 text-right font-mono text-xs">
                          {fmtRef(p?.proj)}
                        </td>
                        <td className="p-2 bg-muted/20 text-right font-mono text-xs">
                          {fmtRef(p?.h_p)}
                        </td>
                        <td className="p-2 bg-muted/20 text-right font-mono text-xs">
                          {fmtRef(p?.c_h)}
                        </td>
                        <td className="p-2 bg-muted/20 text-right font-mono text-xs">
                          {fmtRef(p?.jorn)}
                        </td>
                      </>
                    )}
                    {colunas.map((c, cIdx) => (
                      <td
                        key={c.field}
                        className={`p-1 ${cIdx === firstExtraIdx ? "border-l-2 border-dashed border-muted-foreground/30" : ""}`}
                      >
                        <Input
                          type="text"
                          inputMode="text"
                          className="h-8 w-20"
                          disabled={!editable || !canEditar || l.status_linha !== "pendente"}
                          value={l[c.field]}
                          ref={(el) => {
                            if (!inputsRef.current[idx]) inputsRef.current[idx] = [];
                            inputsRef.current[idx][cIdx] = el;
                          }}
                          onKeyDown={(e) => handleCellKeyDown(e, idx, cIdx)}
                          onPaste={(e) => handleCellPaste(e, idx, cIdx)}
                          onChange={(e) => {
                            const val = e.target.value;
                            const numericVal = val.trim().replace(",", ".");
                            const parsed = numericVal === "" ? 0 : Number(numericVal);
                            
                            updateLinha(idx, {
                              [c.field]: isNaN(parsed) || numericVal === "" ? val : parsed,
                            } as any);
                          }}
                          onBlur={() => autosave.flush()}
                        />
                      </td>
                    ))}
                    <td className="p-2">
                      <Badge variant={STATUS_LINHA_VARIANT[l.status_linha]}>
                        {STATUS_LINHA_LABEL[l.status_linha]}
                      </Badge>
                      {l.observacao_analise && (
                        <div
                          className="mt-1 max-w-[180px] truncate text-xs text-muted-foreground"
                          title={l.observacao_analise}
                        >
                          {l.observacao_analise}
                        </div>
                      )}
                    </td>
                    <td className="p-2 text-center">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={!l.id}
                        title={l.id ? "Gerenciar anexos" : "Salve a linha antes de anexar"}
                        aria-label={l.id ? "Gerenciar anexos" : "Salve a linha antes de anexar"}
                        onClick={() => setAnexosOpenFor(l)}
                      >
                        <Paperclip className="h-4 w-4" />
                      </Button>
                    </td>
                    <td className="p-2 text-center">
                      {(() => {
                        const n = l.id ? (pendCounts?.get(l.id) ?? 0) : 0;
                        if (canGerenciarPend) {
                          return (
                            <Button
                              size="icon"
                              variant={n > 0 ? "destructive" : "ghost"}
                              disabled={!l.id}
                              title={
                                l.id
                                  ? n > 0
                                    ? `${n} pendência(s) — abrir nova`
                                    : "Abrir pendência para esta linha"
                                  : "Salve a linha antes de abrir pendência"
                              }
                              aria-label={
                                l.id
                                  ? n > 0
                                    ? `${n} pendência(s) — abrir nova`
                                    : "Abrir pendência para esta linha"
                                  : "Salve a linha antes de abrir pendência"
                              }
                              onClick={() => {
                                setPendFor(l);
                                setPendTitulo("");
                                setPendDesc("");
                              }}
                            >
                              {n > 0 ? (
                                <AlertCircle className="h-4 w-4" />
                              ) : (
                                <Flag className="h-4 w-4" />
                              )}
                            </Button>
                          );
                        }
                        return n > 0 ? (
                          <Badge variant="destructive">{n}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        );
                      })()}
                    </td>
                    <td className="p-2 text-right">
                      {editable && canEditar && l.status_linha === "pendente" && (
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={!l._new}
                          title={
                            l._new
                              ? "Remover linha ainda não salva"
                              : "Linha já salva não é apagada ao salvar. Para retirar, use a exclusão administrativa (Master)."
                          }
                          aria-label={
                            l._new
                              ? "Remover linha ainda não salva"
                              : "Linha já salva: exclusão somente pela exclusão administrativa (Master)"
                          }
                          onClick={() => removeLinha(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {editable && canEditar && naoAdicionados.length > 0 && (
        <div className="rounded-lg border bg-card p-3">
          <div className="mb-2 text-sm font-medium">Adicionar profissional</div>
          <div className="flex flex-wrap gap-2">
            {naoAdicionados.map((p) => (
              <Button key={p.id} size="sm" variant="outline" onClick={() => addProfissional(p.id)}>
                <Plus className="mr-1 h-3 w-3" />
                {p.nome_completo}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-lg border bg-card p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label className="block text-sm font-medium">Observações</label>
          {obsPendente && (
            <span
              role="status"
              className="rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-soft-foreground"
            >
              Alteração pendente de salvamento
            </span>
          )}
        </div>
        <Textarea
          rows={3}
          value={obs}
          onChange={(e) => {
            const valor = e.target.value;
            setObs(valor);
            obsRef.current = valor;
            marcarObsPendente(valor !== obsBaseRef.current);
            checkpointRascunho(linhasRef.current, linhasRef.current, valor);
            autosave.schedule();
          }}
          onBlur={() => autosave.flush()}
          disabled={!editable || !canEditar}
        />
      </div>

      <AnexosDialog
        linha={anexosOpenFor}
        onClose={() => setAnexosOpenFor(null)}
        canEdit={!!editable && !!canEditar && anexosOpenFor?.status_linha === "pendente"}
        unidadeId={unidadeId}
        profNome={
          anexosOpenFor ? (profMap.get(anexosOpenFor.profissional_id)?.nome_completo ?? "") : ""
        }
        userId={me?.id}
      />
      <Dialog open={!!copiarDialog} onOpenChange={(o) => !o && setCopiarDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copiar competência anterior</DialogTitle>
            <DialogDescription>
              Serão copiados os valores de <strong>{copiarDialog?.prevLabel}</strong> para as linhas
              ainda zeradas desta folha ({copiarDialog?.prevRows.length ?? 0} profissional(is) na
              competência anterior). Linhas já com valores não serão sobrescritas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCopiarDialog(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmarCopiar}>Copiar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendFor}
        onOpenChange={(o) => {
          if (!o) {
            setPendFor(null);
            setPendTitulo("");
            setPendDesc("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Abrir pendência da linha</DialogTitle>
            <DialogDescription>
              {pendFor
                ? (profMap.get(pendFor.profissional_id)?.nome_completo ?? "Profissional")
                : ""}
              {pendFor?.id ? "" : " · salve a planilha antes"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-sm font-medium">Título</label>
              <Input
                value={pendTitulo}
                onChange={(e) => setPendTitulo(e.target.value)}
                placeholder="Ex.: Faltas divergentes do ponto"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Descrição</label>
              <Textarea
                rows={4}
                value={pendDesc}
                onChange={(e) => setPendDesc(e.target.value)}
                placeholder="Detalhe o que a unidade deve corrigir..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendFor(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => abrirPendMutation.mutate()}
              disabled={abrirPendMutation.isPending}
            >
              Abrir pendência
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- Anexos por linha ----------------

type Categoria = { id: string; nome: string };

type DocRow = {
  id: string;
  nome: string;
  storage_path: string;
  mime_type: string | null;
  tamanho_bytes: number | null;
  categoria_id: string | null;
  created_at: string;
};

function AnexosDialog({
  linha,
  onClose,
  canEdit,
  unidadeId,
  profNome,
  userId,
}: {
  linha: Linha | null;
  onClose: () => void;
  canEdit: boolean;
  unidadeId?: string;
  profNome: string;
  userId?: string;
}) {
  const qc = useQueryClient();
  const [categoriaId, setCategoriaId] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const linhaId = linha?.id;

  const { data: categorias } = useQuery({
    queryKey: ["doc-categorias"],
    queryFn: async (): Promise<Categoria[]> => {
      const { data, error } = await supabase
        .from("documento_categorias")
        .select("id, nome")
        .eq("ativa", true)
        .is("deleted_at", null)
        .order("ordem", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: anexos, refetch } = useQuery({
    queryKey: ["anexos-linha", linhaId],
    enabled: !!linhaId,
    queryFn: async (): Promise<DocRow[]> => {
      const { data, error } = await supabase
        .from("documentos")
        .select("id, nome, storage_path, mime_type, tamanho_bytes, categoria_id, created_at")
        .eq("tipo_entidade", "frequencia")
        .eq("metadata->>frequencia_profissional_id", linhaId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const registrarAnexoFn = useServerFn(registrarAnexoLinha);

  const handleUpload = async (file: File) => {
    if (!linhaId) return;
    const check = validarArquivoAnexo(file);
    if (!check.ok) {
      toast.error(check.erro);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const path = `frequencia_profissional/${linhaId}/${crypto.randomUUID()}.${file.name.split(".").pop() ?? "bin"}`;
      const { storage_path } = await enviarArquivoUniversal({
        file,
        caminho: path,
        mime: check.mime,
        limiteBytes: ANEXO_TAMANHO_MAX,
      });
      await registrarAnexoFn({
        data: {
          entidade_id: linhaId,
          tipo_entidade: "frequencia" as const,
          unidade_id: unidadeId ?? null,
          categoria_id: categoriaId || null,
          nome: file.name,
          storage_path,
          mime_type: check.mime,
          tamanho_bytes: file.size,
        },
      });

      toast.success("Anexo enviado");
      refetch();
      qc.invalidateQueries({ queryKey: ["anexos-linha", linhaId] });
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const removerAnexo = async (doc: DocRow) => {
    try {
      const { error } = await supabase
        .from("documentos")
        .update({ deleted_at: new Date().toISOString(), deleted_by: userId })
        .eq("id", doc.id);
      if (error) throw error;
      toast.success("Anexo removido da lista (arquivo mantido no arquivo permanente)");
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const baixar = async (doc: DocRow) => {
    const url = await obterUrlVisualizacao(doc.storage_path, { expiraEm: 60 });
    if (!url) {
      toast.error("Não foi possível abrir o documento.");
      return;
    }
    window.open(url, "_blank");
  };

  return (
    <Dialog
      open={!!linha}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Anexos — {profNome}</DialogTitle>
        </DialogHeader>
        
        <div className="py-2">
          <AnexosEntidade
            entidadeId={linhaId}
            tipoEntidade="frequencia"
            unidadeId={unidadeId}
            canEdit={canEdit}
            mostrarLixeira={true}
            titulo="Documentos Comprobatórios"
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
