import { useEffect, useRef, useState } from "react";
import { useBlocker } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Paperclip, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { escopoDaSincronizacaoLinha } from "@/lib/frequencia-escopo-sincronizacao";
import { AnexosEntidade } from "@/components/frequencias/anexos-entidade";
import { AutosaveBadge } from "@/components/frequencias/autosave-badge";
import { ReviewNavigation, type ReviewNavigationProps } from "@/components/frequencias/review-navigation";
import { useConfirmedPatchQueue } from "@/hooks/use-confirmed-patch-queue";
import { useRetryMutation } from "@/lib/retry-mutation";
import { useMunicipioParametros } from "@/hooks/use-municipio-parametros";
import { salvarFolhaEfetivos } from "@/lib/frequencias-efetivos.functions";
import { salvarFolhaContratados } from "@/lib/frequencias-contratados.functions";
import { valorCelula } from "@/lib/numero-ptbr";
import { statusLinhaClass, statusLinhaLabel } from "@/lib/status-linha";
import { resumirLinhasAnalise } from "@/lib/resumo-linhas-analise";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErpGridProvider, ErpTbody } from "@/components/erp-grid";

type LinhaAnalise = {
  id: string;
  profissional_id: string;
  status_linha: Database["public"]["Enums"]["status_linha_frequencia"];
  observacao_analise: string | null;
  analisado_em: string | null;
  he_50: number | null;
  he_100: number | null;
  plantoes_extras: number | null;
  profissionais: { nome_completo: string; matricula: string | null } | null;
  analisado_por_usuario: { nome_completo: string } | null;
};

const STATUS_LINHA_LABEL: Record<LinhaAnalise["status_linha"], string> = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
};
const STATUS_LINHA_VARIANT: Record<
  LinhaAnalise["status_linha"],
  "outline" | "secondary" | "destructive"
> = {
  pendente: "outline",
  aprovada: "secondary",
  rejeitada: "destructive",
};

export function LinhasAnaliseDialog({
  freqId,
  navigation,
  onClose,
  meId,
  me,
  canAprovar,
  canRejeitar,
  isMaster,
}: {
  freqId: string | null;
  navigation?: ReviewNavigationProps;
  onClose: () => void;
  meId: string | undefined;
  me: any;
  canAprovar: boolean;
  canRejeitar: boolean;
  isMaster: boolean;
}) {
  const qc = useQueryClient();
  const [obsMap, setObsMap] = useState<Record<string, string>>({});
  const [soExcecoes, setSoExcecoes] = useState(false);
  const [lineSearch, setLineSearch] = useState("");
  const [lineStatus, setLineStatus] = useState("todos");
  const [reviewMoving, setReviewMoving] = useState(false);
  const [editMap, setEditMap] = useState<Record<string, any>>({});
  const [anexosLinha, setAnexosLinha] = useState<{ id: string; nome: string } | null>(null);
  const { data: parametros } = useMunicipioParametros();
  const salvarEfetivosFn = useServerFn(salvarFolhaEfetivos);
  const salvarContratadosFn = useServerFn(salvarFolhaContratados);
  const editMapRef = useRef(editMap);
  editMapRef.current = editMap;
  const versoesLinhaRef = useRef<Record<string, string | null>>({});
  const patches = useConfirmedPatchQueue<{ pid: string; campo: string; valor: string | number }>({
    enabled: !!freqId, delay: 800,
    save: value => persistirUpdate(value.pid, value.campo, value.valor),
    onError: error => toast.error(error instanceof Error ? error.message : "Não foi possível salvar os lançamentos. A fila foi preservada."),
  });
  const flushUpdates = patches.flush;
  const parseInputValue = (val: string | number | null | undefined) => valorCelula(val);

  const persistirUpdate = async (pid: string, campo: string, valor: string | number) => {
    if (!freqBase) throw new Error("Aguarde o carregamento da folha antes de salvar.");
    const cu = freqBase.competencia_unidades as any;
    const originalLinha = (linhas ?? []).find(l => l.profissional_id === pid);
    if (!originalLinha) throw new Error("A linha não está disponível na folha atual.");

    const currentEdit = editMapRef.current[pid] || {};
    // O merge deve priorizar o que está no editMap (incluindo zeros), 
    // mas o persistirUpdate recebe o 'valor' mais recente do evento que disparou o debounce.
    const payloadBase = {
      ...originalLinha,
      ...currentEdit,
      [campo]: valor
    };

    try {
      if (freqBase.tipo === "efetivos") {
        const confirmation = await salvarEfetivosFn({
          data: {
            competencia_id: cu.competencia_id,
            unidade_id: cu.unidade_id,
            setor_id: freqBase.setor_id ?? undefined,
            linhas: [{
              profissional_id: pid,
              updated_at: versoesLinhaRef.current[pid] ?? (payloadBase as any).updated_at ?? null,
              dias_trabalhados: parseInputValue(payloadBase.dias_trabalhados),
              faltas_injustificadas: parseInputValue(payloadBase.faltas_injustificadas),
              atestado: parseInputValue(payloadBase.atestado),
              he_50: parseInputValue(payloadBase.he_50),
              he_100: parseInputValue(payloadBase.he_100),
              ferias_terco: parseInputValue(payloadBase.ferias_terco),
              ferias_integral: parseInputValue(payloadBase.ferias_integral),
              sal_sub_h: parseInputValue(payloadBase.sal_sub_h),
              adicional_noturno: parseInputValue(payloadBase.adicional_noturno),
              aulas_suplementares: parseInputValue(payloadBase.aulas_suplementares),
              sobreaviso: parseInputValue(payloadBase.sobreaviso),
              plantoes_extras: parseInputValue(payloadBase.plantoes_extras),
              incentivo: parseInputValue(payloadBase.incentivo),
              ferias: parseInputValue(payloadBase.ferias),
              licenca_premio: parseInputValue(payloadBase.licenca_premio),
              status_linha: payloadBase.status_linha,
              observacoes: payloadBase.observacoes
            }]
          }
        });
        if (!confirmation?.ok || confirmation.processadas !== 1) throw new Error("O servidor não confirmou o lançamento.");
        const versao = confirmation.versoes?.find((item: any) => item.profissional_id === pid)?.updated_at;
        if (!versao) throw new Error("O servidor não retornou a nova versão do lançamento. Recarregue a análise.");
        versoesLinhaRef.current[pid] = versao;
      } else {
        const confirmation = await salvarContratadosFn({
          data: {
            competencia_id: cu.competencia_id,
            unidade_id: cu.unidade_id,
            setor_id: freqBase.setor_id ?? undefined,
            linhas: [{
              profissional_id: pid,
              updated_at: versoesLinhaRef.current[pid] ?? (payloadBase as any).updated_at ?? null,
              dias_trabalhados: parseInputValue(payloadBase.dias_trabalhados),
              dias_falta: parseInputValue(payloadBase.faltas_injustificadas ?? (payloadBase as any).dias_falta),
              atestado: parseInputValue(payloadBase.atestado),
              he_50: parseInputValue(payloadBase.he_50),
              he_100: parseInputValue(payloadBase.he_100),
              adn: parseInputValue((payloadBase as any).adn ?? payloadBase.adicional_noturno),
              plantoes: parseInputValue((payloadBase as any).plantoes ?? payloadBase.plantoes_extras),
              sobreaviso: parseInputValue(payloadBase.sobreaviso),
              incentivo: parseInputValue(payloadBase.incentivo),
              status: (payloadBase as any).status || payloadBase.status_linha,
              observacoes: payloadBase.observacoes
            }]
          }
        });
        if (!confirmation?.ok || confirmation.processadas !== 1) throw new Error("O servidor não confirmou o lançamento.");
        const versao = confirmation.versoes?.find((item: any) => item.profissional_id === pid)?.updated_at;
        if (!versao) throw new Error("O servidor não retornou a nova versão do lançamento. Recarregue a análise.");
        versoesLinhaRef.current[pid] = versao;
      }
      
      // Invalida caches para refletir os dados salvos e manter a consistência
      qc.invalidateQueries({ queryKey: ['frequencias'] });
      qc.invalidateQueries({ queryKey: ['frequencia_profissional'] });
      qc.invalidateQueries({ queryKey: ['frequencias_contratados'] });
      qc.invalidateQueries({ queryKey: ["frequencia-linhas-analise", freqId] });

    } catch (err) {
      console.error("Erro ao persistir alteração:", err);
      throw err;
    }
  };



  const { data: freqBase } = useQuery({
    queryKey: ["frequencia-base", freqId],
    enabled: !!freqId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencias")
        .select(`
          id, tipo, setor_id, 
          competencia_unidade_id, 
          competencia_unidades(unidade_id, competencia_id)
        `)
        .eq("id", freqId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: linhas, isLoading } = useQuery({
    queryKey: ["frequencia-linhas-analise", freqId, freqBase?.tipo, freqBase?.setor_id],
    enabled: !!freqId && !!freqBase,
    queryFn: async () => {
      if (freqBase?.tipo === "contratados") {
        const cu = freqBase.competencia_unidades as any;
        const { data, error } = await supabase
          .from("frequencias_contratados")
          .select(`
            id:profissional_id, row_id:id, profissional_id, status:status, observacoes, updated_at,
            dias_trabalhados, dias_falta, atestado, he_50, he_100, adn, 
            plantoes, sobreaviso, incentivo, 
            profissionais:profissional_id!inner(nome_completo, matricula, setor_id, status)
          `)
          .eq("competencia_id", cu.competencia_id)
          .eq("unidade_id", cu.unidade_id)
          .is("deleted_at", null);
        
        if (error) throw error;
        
        let rows = data ?? [];
        
        // Filtra por setor se a frequência for vinculada a um setor específico
        if (freqBase.setor_id) {
          rows = rows.filter((d: any) => d.profissionais?.setor_id === freqBase.setor_id);
        }

        return rows.map(d => ({
          ...d,
          id: d.profissional_id,
          anexo_id: (d as any).row_id ?? d.profissional_id,
          status_linha: (d.status === "aprovada" || d.status === "rejeitada") ? d.status : "pendente",
          observacao_analise: d.observacoes,
          analisado_em: null,
          analisado_por_usuario: null,
          plantoes_extras: d.plantoes,
          ferias: 0,
          licencas: 0,
          faltas_injustificadas: d.dias_falta
        })) as any[];
      }

      let freqIds = [freqId!];
      if (!freqBase?.setor_id) {
        const { data: irmas, error: irmasErr } = await supabase
          .from("frequencias")
          .select("id")
          .eq("competencia_unidade_id", freqBase!.competencia_unidade_id)
          .eq("tipo", "efetivos")
          .is("deleted_at", null);
        if (irmasErr) throw irmasErr;
        freqIds = (irmas ?? []).map((x) => x.id);
      }

      const { data, error } = await supabase
        .from("frequencia_profissional")
        .select(`
          id, profissional_id, status_linha, observacao_analise, analisado_em, 
          dias_trabalhados, faltas_injustificadas, atestado, ferias, licencas, 
          ferias_terco, ferias_integral, adicional_noturno, he_50, he_100, 
          plantoes_extras, sobreaviso, incentivo, sal_sub_h, aulas_suplementares, 
          updated_at,
          profissionais:profissional_id(nome_completo, matricula, setor_id, status), 
          analisado_por_usuario:analisado_por(nome_completo)
        `)
        .in("frequencia_id", freqIds)
        .is("deleted_at", null)
        .order("updated_at", { ascending: true });
      
      if (error) throw error;
      
      const rows = (data ?? []) as unknown as (LinhaAnalise & {
        profissional_id: string;
        updated_at?: string | null;
        profissionais: { setor_id: string | null };
      })[];

      // Em visão consolidada pode existir histórico em mais de uma folha física.
      // Mantém somente o lançamento válido mais recente por profissional.
      const porProfissional = new Map<string, typeof rows[number]>();
      for (const row of rows) porProfissional.set(row.profissional_id, row);
      return [...porProfissional.values()];
    },
  });

  useEffect(() => {
    for (const linha of linhas ?? []) {
      const versao = (linha as any).updated_at as string | null | undefined;
      if (!versao) continue;
      const atual = versoesLinhaRef.current[linha.profissional_id];
      if (!atual || new Date(versao).getTime() >= new Date(atual).getTime()) {
        versoesLinhaRef.current[linha.profissional_id] = versao;
      }
    }
  }, [linhas]);

  // Contagem de anexos por linha (entidade_id = id da linha de folha).
  const linhaIdsKey = (linhas ?? []).map((l: any) => l.anexo_id ?? l.id).sort().join(",");
  const { data: anexosPorLinha } = useQuery({
    queryKey: ["frequencia-linhas-anexos-count", linhaIdsKey],
    enabled: !!linhaIdsKey,
    queryFn: async () => {
      const ids = linhaIdsKey.split(",").filter(Boolean);
      const map = new Map<string, number>();
      if (!ids.length) return map;
      const { data, error } = await supabase
        .from("documentos")
        .select("entidade_id, metadata")
        .eq("tipo_entidade", "frequencia")
        .is("deleted_at", null)
        .in("entidade_id", ids);
      if (error) throw error;
      for (const d of data ?? []) {
        const k = d.entidade_id as string;
        map.set(k, (map.get(k) ?? 0) + 1);
      }
      // Fallback legado: anexos gravados com metadata->>frequencia_profissional_id.
      const { data: legado, error: err2 } = await supabase
        .from("documentos")
        .select("entidade_id, metadata")
        .eq("tipo_entidade", "frequencia")
        .is("deleted_at", null)
        .in("metadata->>frequencia_profissional_id", ids);
      if (err2) throw err2;
      for (const d of legado ?? []) {
        const k = (d as any).metadata?.frequencia_profissional_id as string | undefined;
        if (k && d.entidade_id !== k) map.set(k, (map.get(k) ?? 0) + 1);
      }
      return map;
    },
  });

  // Busca a competência (ano/mes) desta frequência para calcular a anterior.
  const { data: compAtual } = useQuery({
    queryKey: ["frequencia-competencia", freqId],
    enabled: !!freqId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencias")
        .select(
          "competencia_unidades:competencia_unidade_id(competencias:competencia_id(id, ano, mes))",
        )
        .eq("id", freqId!)
        .maybeSingle();
      if (error) throw error;
      const c = data?.competencia_unidades?.competencias;
      return c ? { id: c.id, ano: c.ano, mes: c.mes } : null;
    },
  });

  // Busca soma HE (50+100) por profissional na competência anterior.
  const { data: prevHeMap } = useQuery({
    queryKey: ["freq-he-prev", compAtual?.ano, compAtual?.mes],
    enabled: !!compAtual && !!linhas?.length,
    queryFn: async () => {
      const prevAno = compAtual!.mes === 1 ? compAtual!.ano - 1 : compAtual!.ano;
      const prevMes = compAtual!.mes === 1 ? 12 : compAtual!.mes - 1;
      const { data: compPrev, error: cErr } = await supabase
        .from("competencias")
        .select("id")
        .eq("ano", prevAno)
        .eq("mes", prevMes)
        .is("deleted_at", null)
        .maybeSingle();
      if (cErr) throw cErr;
      if (!compPrev) return new Map<string, number>();

      const profIds = Array.from(
        new Set((linhas ?? []).map((l) => l.profissional_id).filter(Boolean)),
      );
      if (!profIds.length) return new Map<string, number>();

      const { data, error } = await supabase
        .from("frequencia_profissional")
        .select(
          "profissional_id, he_50, he_100, frequencias!inner(competencia_unidades!inner(competencia_id))",
        )
        .in("profissional_id", profIds)
        .eq("frequencias.competencia_unidades.competencia_id", compPrev.id)
        .is("deleted_at", null);
      if (error) throw error;
      const map = new Map<string, number>();
      for (const r of (data ?? []) as unknown as {
        profissional_id: string;
        he_50: number | null;
        he_100: number | null;
      }[]) {
        const total = Number(r.he_50 ?? 0) + Number(r.he_100 ?? 0);
        map.set(r.profissional_id, (map.get(r.profissional_id) ?? 0) + total);
      }
      return map;
    },
  });
  
  // Handlers para edição direta
  const handleUpdateLinha = (pid: string, campo: string, valor: string | number) => {
    const next = { ...editMapRef.current, [pid]: { ...(editMapRef.current[pid] || {}), [campo]: valor } };
    editMapRef.current = next;
    setEditMap(next);
    patches.enqueue(`${pid}-${campo}`, { pid, campo, valor });
  };


  const mut = useRetryMutation({
    retry: { operation: "frequencia_linha.aprovar_rejeitar" },
    mutationFn: async ({
      id,
      status,
      obs,
    }: {
      id: string;
      status: "aprovada" | "rejeitada";
      obs: string;
    }) => {
      if (!(await flushUpdates())) throw new Error("Há lançamentos sem confirmação. A decisão não foi registrada.");
      if (status === "rejeitada" && !obs.trim()) {
        throw new Error("Informe a observação para rejeitar a linha.");
      }

      if (freqBase?.tipo === "contratados") {
        const cu = freqBase.competencia_unidades as any;
        const { error } = await supabase
          .from("frequencias_contratados")
          .update({
            status: status,
            observacoes: obs.trim() || null,
            aprovada_por: status === "aprovada" ? meId : null,
            aprovada_em: status === "aprovada" ? new Date().toISOString() : null,
            updated_by: meId,
          })
          .eq("competencia_id", cu.competencia_id)
          .eq("unidade_id", cu.unidade_id)
          .eq("profissional_id", id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("frequencia_profissional")
          .update({
            status_linha: status,
            observacao_analise: obs.trim() || null,
            analisado_por: meId,
            analisado_em: new Date().toISOString(),
            updated_by: meId,
          })
          .eq("id", id);
        if (error) throw error;
      }

      // Avisa a unidade (sino + e-mail) quando o lançamento é rejeitado.
      if (status === "rejeitada" && freqId) {
        try {
          const { notificarRejeicaoLinha } = await import("@/lib/notificar-rejeicao.functions");
          const alvo = (linhas ?? []).find((l: any) => l.id === id) as any;
          await notificarRejeicaoLinha({
            data: {
              frequencia_id: freqId,
              status: "rejeitada",
              profissional_nome: alvo?.profissionais?.nome_completo ?? null,
              justificativa: obs.trim() || null,
            },
          });
        } catch {
          // O aviso não pode impedir a rejeição.
        }
      }
    },
    onSuccess: async (_data, variables) => {
      setObsMap(previous => previous[variables.id] === variables.obs ? { ...previous, [variables.id]: "" } : previous);
      toast.success("Linha atualizada");
      qc.invalidateQueries({ queryKey: ["frequencia-linhas-analise", freqId] });
      qc.invalidateQueries({ queryKey: ["frequencia-profissional", freqId] });
      
      // Sincroniza metadados da folha após alterar uma linha
      if (freqBase) {
        const cu = freqBase.competencia_unidades as any;
        const { orquestrarSincronizacao } = await import("@/lib/frequencia-sincronizacao.functions");
        await orquestrarSincronizacao({
          data: escopoDaSincronizacaoLinha({
            tipo: freqBase.tipo as "efetivos" | "contratados" | "mensal",
            competencia_id: cu.competencia_id,
            unidade_id: cu.unidade_id,
            setor_id: freqBase.setor_id,
          })
        });
        qc.invalidateQueries({ queryKey: ["aprovacoes-list"] });
      }
      qc.invalidateQueries({ queryKey: ["central-comando"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const excedeLimite = (l: LinhaAnalise) => {
    const l50 = parametros?.limite_he_50;
    const l100 = parametros?.limite_he_100;
    const lp = parametros?.limite_plantoes;
    return (
      (l50 != null && Number(l.he_50 ?? 0) > l50) ||
      (l100 != null && Number(l.he_100 ?? 0) > l100) ||
      (lp != null && Number(l.plantoes_extras ?? 0) > lp)
    );
  };

  // Variação HE >= +50% vs mês anterior. Retorna { variou, pct, prev }.
  const variacaoHe = (l: LinhaAnalise & { profissional_id: string }) => {
    const prev = prevHeMap?.get(l.profissional_id);
    if (prev == null || prev <= 0) return { variou: false, pct: 0, prev: null as number | null };
    const atual = Number(l.he_50 ?? 0) + Number(l.he_100 ?? 0);
    const pct = ((atual - prev) / prev) * 100;
    return { variou: pct >= 50, pct, prev };
  };

  const motivosExcecao = (l: LinhaAnalise & { profissional_id: string }) => {
    const motivos: string[] = [];
    if (excedeLimite(l)) motivos.push("Limite configurado excedido");
    const v = variacaoHe(l);
    if (v.variou) motivos.push(`HE +${v.pct.toFixed(0)}% vs. mês anterior`);
    return motivos;
  };

  const isExcecao = (l: LinhaAnalise & { profissional_id: string }) => motivosExcecao(l).length > 0;

  const linhasArr = (linhas ?? []) as (LinhaAnalise & { profissional_id: string })[];
  const resumoLinhas = resumirLinhasAnalise(linhasArr.map(l => ({
    status_linha: l.status_linha ?? (l as any).status,
    excecao: isExcecao(l),
  })));
  const totalExcecoes = resumoLinhas.excecoes;
  const totalLimitesExcedidos = linhasArr.filter(excedeLimite).length;
  const temAlcadasConfiguradas =
    parametros?.limite_he_50 != null ||
    parametros?.limite_he_100 != null ||
    parametros?.limite_plantoes != null;
  const linhasVisiveis = linhasArr.filter(l => (!soExcecoes || isExcecao(l))
    && (!lineSearch.trim() || `${l.profissionais?.nome_completo ?? ""} ${l.profissionais?.matricula ?? ""}`.toLocaleLowerCase("pt-BR").includes(lineSearch.trim().toLocaleLowerCase("pt-BR")))
    && (lineStatus === "todos" || (lineStatus === "pendentes" ? !["aprovada", "rejeitada"].includes(String(l.status_linha ?? (l as any).status)) : String(l.status_linha ?? (l as any).status) === lineStatus)));

  const prepareLeave = async () => {
    if (mut.isPending) return false;
    if (!(await flushUpdates())) return false;
    return !Object.values(obsMap).some(value => value.trim()) || window.confirm("Há justificativas ainda não utilizadas em uma decisão. Continuar sem essas justificativas?");
  };
  const requestClose = async () => { if (!reviewMoving && await prepareLeave()) onClose(); };
  useBlocker({ shouldBlockFn: async () => !!freqId && !(await prepareLeave()),
    enableBeforeUnload: () => !!freqId && (patches.hasPending() || Object.values(obsMap).some(value => value.trim())) });

  return (
    <Dialog
      open={!!freqId}
      onOpenChange={(o) => {
        if (!o) void requestClose();
      }}
    >
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-[1400px] overflow-y-auto rounded-2xl border-border/70 p-3 shadow-2xl sm:w-[calc(100%-2rem)] sm:p-6">
        <DialogHeader>
          <div className="flex items-center justify-between gap-4">
            <div>
              <DialogTitle>Análise detalhada por profissional</DialogTitle>
              <DialogDescription>
                Revise os lançamentos e tome decisões individuais. Status e auditoria são registrados automaticamente.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <div className="space-y-2.5 rounded-xl border border-border/70 bg-muted/30 p-2.5 sm:space-y-3 sm:p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Input
              aria-label="Buscar profissional na análise"
              placeholder="Nome ou matrícula..."
              value={lineSearch}
              onChange={event => setLineSearch(event.target.value)}
              className="h-10 w-full bg-background sm:h-9 sm:max-w-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {linhasVisiveis.length} de {linhasArr.length} profissionais
              </span>
              <AutosaveBadge status={patches.status} onRetry={patches.retry} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Filtros rápidos de situação dos profissionais">
            <span className="mr-1 text-xs font-medium text-muted-foreground">Situação:</span>
            <Button
              type="button"
              size="sm"
              variant={lineStatus === "todos" && !soExcecoes ? "secondary" : "outline"}
              aria-pressed={lineStatus === "todos" && !soExcecoes}
              onClick={() => { setLineStatus("todos"); setSoExcecoes(false); }}
            >
              Todas ({resumoLinhas.total})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={lineStatus === "pendentes" && !soExcecoes ? "secondary" : "outline"}
              aria-pressed={lineStatus === "pendentes" && !soExcecoes}
              onClick={() => { setLineStatus("pendentes"); setSoExcecoes(false); }}
            >
              Pendentes ({resumoLinhas.pendentes})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={lineStatus === "aprovada" && !soExcecoes ? "secondary" : "outline"}
              aria-pressed={lineStatus === "aprovada" && !soExcecoes}
              onClick={() => { setLineStatus("aprovada"); setSoExcecoes(false); }}
            >
              Aprovadas ({resumoLinhas.aprovadas})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={lineStatus === "rejeitada" && !soExcecoes ? "secondary" : "outline"}
              aria-pressed={lineStatus === "rejeitada" && !soExcecoes}
              onClick={() => { setLineStatus("rejeitada"); setSoExcecoes(false); }}
            >
              Rejeitadas ({resumoLinhas.rejeitadas})
            </Button>
            {(temAlcadasConfiguradas || totalExcecoes > 0) && (
              <Button
                type="button"
                size="sm"
                variant={soExcecoes ? "secondary" : "outline"}
                aria-pressed={soExcecoes}
                onClick={() => { setLineStatus("todos"); setSoExcecoes(value => !value); }}
              >
                Exceções ({resumoLinhas.excecoes})
              </Button>
            )}
          </div>
        </div>
        {navigation && <ReviewNavigation navigation={{ ...navigation, move: async direction => { if (await prepareLeave()) await navigation.move(direction); } }}
          disabled={mut.isPending} onBusyChange={setReviewMoving} nextLabel="Próxima folha" />}
        {(temAlcadasConfiguradas || totalExcecoes > 0) && (
          <section
            aria-label="Como interpretar os destaques da conferência"
            className="space-y-1.5 rounded-xl border border-amber-500/20 bg-amber-500/[0.045] px-3 py-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-foreground">Sinalização da conferência</p>
              <span className="font-medium tabular-nums text-muted-foreground">
                {totalExcecoes} lançamento(s) sinalizado(s)
              </span>
            </div>
            <p className="text-muted-foreground">
              O destaque amarelo identifica limite configurado excedido ou aumento de horas extras de pelo menos 50% em relação ao mês anterior.
            </p>
            {temAlcadasConfiguradas && (
              <p className="text-muted-foreground">
                Limites atuais:
                {parametros?.limite_he_50 != null && <> HE 50% ≤ {parametros.limite_he_50}</>}
                {parametros?.limite_he_100 != null && <> · HE 100% ≤ {parametros.limite_he_100}</>}
                {parametros?.limite_plantoes != null && <> · Plantões ≤ {parametros.limite_plantoes}</>}
                . A variação mensal é um alerta informativo; o bloqueio continua vinculado ao limite fixo.
              </p>
            )}
            {!isMaster && me?.perfil_codigo !== "GESTOR" && totalLimitesExcedidos > 0 && (
              <p className="font-medium text-destructive">
                {totalLimitesExcedidos} lançamento(s) ultrapassam limite fixo e permanecem sujeitos à alçada de MASTER ou GESTOR.
              </p>
            )}
          </section>
        )}
        {isLoading ? (
          <div className="p-4 text-sm text-muted-foreground">Carregando...</div>
        ) : !linhasVisiveis.length ? (
          <div className="p-4 text-sm text-muted-foreground">Nenhuma linha para exibir.</div>
        ) : (
          <div className="max-h-[70vh] overflow-auto rounded-lg border custom-scrollbar">
            <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-md border border-dashed border-border/80 bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground lg:hidden">
              <span className="font-semibold text-foreground">Dica para telas menores:</span>
              <span>deslize a tabela horizontalmente para acessar todos os campos. O nome do profissional permanece fixo à esquerda.</span>
            </div>
            <ErpGridProvider
              rowIds={linhasVisiveis.map(l => l.profissional_id)}
              colKeys={[
                "dias_trabalhados", "faltas_injustificadas", "atestado",
                "he_50", "he_100", "ferias_terco", "ferias_integral",
                "adicional_noturno", "plantoes_extras", "sobreaviso",
                "incentivo", "sal_sub_h", "aulas_suplementares",
                "adn", "plantoes"
              ]}
              onPaste={(rid, ck, matrix) => {
                // Implementação simples de paste para suporte rápido
                matrix.forEach((row, rIdx) => {
                  row.forEach((val, cIdx) => {
                    // Aqui poderíamos iterar as colunas, mas para aprovações o foco é edição pontual
                  });
                });
              }}
            >
            <div
              className="overflow-x-auto overscroll-x-contain touch-pan-x custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              role="region"
              aria-label="Tabela de lançamentos por profissional. Use a rolagem horizontal para acessar todos os campos."
              tabIndex={0}
            >
              <table aria-label="Análise de frequência por profissional" className="w-full text-xs border-collapse table-fixed min-w-[1000px]">
                <thead className="sticky top-0 border-b bg-muted/90 backdrop-blur-sm z-10">
                  <tr className="text-left text-[10px] uppercase tracking-wider">
                    <th title="Identificação do profissional e sua matrícula" className="p-2 border-r bg-muted/95 sticky left-0 z-20 w-[260px] min-w-[220px]">Profissional / Matrícula</th>
                    <th title="Situação atual da análise individual" className="p-2 border-r text-center bg-muted/95 w-[100px]">Status</th>
                    <th title="Dias trabalhados" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">DIAS</th>
                    <th title="Faltas injustificadas" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">FALTAS</th>
                    <th title="Dias ou lançamentos de atestado" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">ATT</th>
                    <th title="Horas extras com adicional de 50%" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-amber-500/10">50%</th>
                    <th title="Horas extras com adicional de 100%" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-amber-600/10">100%</th>
                    {freqBase?.tipo === "efetivos" && (
                      <>
                        <th title="Adicional de férias de um terço" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-blue-500/10">1/3</th>
                        <th title="Férias integrais" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-blue-600/10">INT.</th>
                        <th title="Adicional noturno" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">NOT.</th>
                        <th title="Plantões" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">PLAT.</th>
                        <th title="Sobreaviso" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">SOB.</th>
                        <th title="Incentivo" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">INC.</th>
                        <th title="Substituição salarial por hora" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">SUB.</th>
                        <th title="Aulas suplementares" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">AUL.</th>
                      </>
                    )}
                    {freqBase?.tipo === "contratados" && (
                      <>
                        <th title="Adicional noturno" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">ADN</th>
                        <th title="Plantões" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">PLAT.</th>
                        <th title="Sobreaviso" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">SOB.</th>
                        <th title="Incentivo" className="p-2 border-r text-center w-[50px] min-w-[48px] bg-muted/95">INC.</th>
                      </>
                    )}
                    <th title="Observação ou motivo da decisão" className="p-2 border-r text-left min-w-[180px] bg-muted/95">OBS</th>
                    <th title="Ações para aprovar ou rejeitar a linha" className="p-2 text-center w-[112px] min-w-[112px] lg:w-[90px] lg:min-w-[85px] bg-muted/95">DECISÃO</th>
                  </tr>
                </thead>
              <ErpTbody>
                {linhasVisiveis.map((l) => {
                  const excede = excedeLimite(l);
                  const motivos = motivosExcecao(l);
                  const excecao = motivos.length > 0;
                  // Bloqueio permanece só quando ultrapassa limite fixo (variação é apenas sinal).
                  const bloqueado = excede && !isMaster && !(me?.perfil_codigo === 'GESTOR');
                  return (
                    <tr
                      key={l.id}
                      aria-label={`${l.profissionais?.nome_completo ?? "Profissional"} · ${statusLinhaLabel(l.status_linha)}${excecao ? " · requer conferência" : ""}`}
                      className={`border-b last:border-0 items-center transition-colors ${excecao ? "bg-amber-500/[0.055] hover:bg-amber-500/[0.10]" : "hover:bg-muted/30"}`}
                    >
                      <td className={`p-3 border-r sticky left-0 z-10 w-[260px] min-w-[220px] align-middle ${excecao ? "border-l-2 border-l-amber-500 bg-amber-500/[0.10]" : "bg-background/95"}`}>
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="min-w-0 flex-1 truncate font-semibold text-sm" title={l.profissionais?.nome_completo ?? ""}>{l.profissionais?.nome_completo ?? "—"}</div>
                          {excecao && (
                            <Badge variant="outline" className="shrink-0 border-amber-500/40 bg-amber-500/10 px-1.5 py-0 text-[9px] font-semibold text-amber-800 dark:text-amber-200">
                              Conferir
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] text-muted-foreground flex-wrap">
                          <span className="bg-muted px-1 rounded font-mono">Mat. {l.profissionais?.matricula ?? "—"}</span>
                          {(() => {
                            const anexoId = (l as any).anexo_id ?? l.id;
                            const qtd = anexosPorLinha?.get(anexoId) ?? 0;
                            return (
                              <button
                                type="button"
                                title={qtd ? `Ver ${qtd} anexo(s) do profissional` : "Anexos do profissional (nenhum)"}
                                onClick={() => setAnexosLinha({ id: anexoId, nome: l.profissionais?.nome_completo ?? "Profissional" })}
                                className={`inline-flex items-center gap-0.5 rounded px-1 border transition-colors ${qtd ? "border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100" : "border-border text-muted-foreground hover:bg-accent"}`}
                              >
                                <Paperclip className="h-2.5 w-2.5" />
                                {qtd > 0 && <span className="font-semibold">{qtd}</span>}
                              </button>
                            );
                          })()}
                          {(l as any).profissionais?.status && (l as any).profissionais.status !== "ativo" && (
                            <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-amber-500/50 text-amber-700 dark:text-amber-400 uppercase">
                              {String((l as any).profissionais.status).replace(/_/g, " ")}
                            </Badge>
                          )}
                          {l.analisado_em && (
                            <span className="italic flex items-center gap-1">
                              · <CheckCircle2 className="h-2.5 w-2.5 text-green-600" /> 
                              {new Date(l.analisado_em).toLocaleDateString("pt-BR")}
                              {l.analisado_por_usuario?.nome_completo && ` (${l.analisado_por_usuario.nome_completo})`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 border-r text-center align-middle w-[100px]">
                        <div className="flex flex-col items-center gap-1">
                          <Badge variant="outline" className={`text-[10px] px-1.5 py-0 h-5 uppercase tracking-wide ${statusLinhaClass(l.status_linha)}`}>
                            {statusLinhaLabel(l.status_linha)}
                          </Badge>
                          {excecao && (
                            <div className="flex max-w-[150px] flex-wrap justify-center gap-1" title={motivos.join(" · ")}>
                              {motivos.map((motivo) => (
                                <Badge
                                  key={motivo}
                                  variant="outline"
                                  className="h-auto whitespace-normal border-amber-500/35 bg-amber-500/[0.08] px-1.5 py-0.5 text-[9px] font-medium leading-tight text-amber-800 dark:text-amber-200"
                                >
                                  {motivo}
                                </Badge>
                              ))}
                              {bloqueado && (
                                <span className="w-full text-center text-[9px] font-semibold text-destructive">
                                  Restrição de alçada
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                        <input
                          disabled={mut.isPending || reviewMoving}
                          type="text"
                          value={editMap[l.profissional_id]?.dias_trabalhados ?? (l as any).dias_trabalhados ?? ""}
                          onChange={(e) => handleUpdateLinha(l.profissional_id, "dias_trabalhados", e.target.value)}
                          className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                        />
                      </td>
                      <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                        <input
                          disabled={mut.isPending || reviewMoving}
                          type="text"
                          value={editMap[l.profissional_id]?.faltas_injustificadas ?? (l as any).faltas_injustificadas ?? (l as any).dias_falta ?? ""}
                          onChange={(e) => handleUpdateLinha(l.profissional_id, "faltas_injustificadas", e.target.value)}
                          className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                        />
                      </td>
                      <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                        <input
                          disabled={mut.isPending || reviewMoving}
                          type="text"
                          value={editMap[l.profissional_id]?.atestado ?? (l as any).atestado ?? ""}
                          onChange={(e) => handleUpdateLinha(l.profissional_id, "atestado", e.target.value)}
                          className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                        />
                      </td>
                      <td className="p-2 border-r text-center bg-amber-500/5 align-middle w-[50px] min-w-[48px]">
                        <input
                          disabled={mut.isPending || reviewMoving}
                          type="text"
                          value={editMap[l.profissional_id]?.he_50 ?? l.he_50 ?? ""}
                          onChange={(e) => handleUpdateLinha(l.profissional_id, "he_50", e.target.value)}
                          className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                        />
                      </td>
                      <td className="p-2 border-r text-center bg-amber-600/5 align-middle w-[50px] min-w-[48px]">
                        <input
                          disabled={mut.isPending || reviewMoving}
                          type="text"
                          value={editMap[l.profissional_id]?.he_100 ?? l.he_100 ?? ""}

                          onChange={(e) => handleUpdateLinha(l.profissional_id, "he_100", e.target.value)}
                          className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                        />
                      </td>
                      {freqBase?.tipo === "efetivos" && (
                        <>
                          <td className="p-2 border-r text-center bg-blue-500/5 align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.ferias_terco ?? (l as any).ferias_terco ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "ferias_terco", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center bg-blue-600/5 align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.ferias_integral ?? (l as any).ferias_integral ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "ferias_integral", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.adicional_noturno ?? (l as any).adicional_noturno ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "adicional_noturno", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.plantoes_extras ?? l.plantoes_extras ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "plantoes_extras", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.sobreaviso ?? (l as any).sobreaviso ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "sobreaviso", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.incentivo ?? (l as any).incentivo ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "incentivo", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.sal_sub_h ?? (l as any).sal_sub_h ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "sal_sub_h", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.aulas_suplementares ?? (l as any).aulas_suplementares ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "aulas_suplementares", e.target.value)}

                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                        </>
                      )}
                      {freqBase?.tipo === "contratados" && (
                        <>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.adn ?? (l as any).adn ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "adn", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.plantoes ?? (l as any).plantoes ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "plantoes", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.sobreaviso ?? (l as any).sobreaviso ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "sobreaviso", e.target.value)}
                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                          <td className="p-2 border-r text-center align-middle w-[50px] min-w-[48px]">
                            <input
                          disabled={mut.isPending || reviewMoving}
                              type="text"
                              value={editMap[l.profissional_id]?.incentivo ?? (l as any).incentivo ?? ""}
                              onChange={(e) => handleUpdateLinha(l.profissional_id, "incentivo", e.target.value)}

                              className="w-11 h-10 lg:h-7 text-center text-xs font-medium text-foreground bg-background hover:bg-muted/30 focus:bg-background border border-border focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded transition-colors outline-none"
                            />
                          </td>
                        </>
                      )}
                      <td className="p-3 border-r align-middle flex-1 min-w-[180px]">
                        <Input
                          disabled={mut.isPending || reviewMoving}
                          placeholder="Motivo da decisão..."
                          defaultValue={l.observacao_analise ?? ""}
                          onChange={(e) => setObsMap((m) => ({ ...m, [l.id]: e.target.value }))}
                          className="h-10 text-[11px] w-full lg:h-7"
                        />
                      </td>
                      <td className="p-3 align-middle w-[112px] min-w-[112px] lg:w-[90px] lg:min-w-[85px]">
                        <div className="flex justify-center gap-1.5">
                          {canAprovar && (
                            <Button
                              size="sm"
                              variant={l.status_linha === "aprovada" ? "secondary" : "default"}
                              className="h-9 w-9 p-0 lg:h-7 lg:w-7"
                              disabled={mut.isPending || reviewMoving || bloqueado}
                              title={bloqueado ? "Exceção: só MASTER ou GESTOR aprova." : "Aprovar linha"}
                              onClick={() =>
                                mut.mutate({
                                  id: l.id,
                                  status: "aprovada",
                                  obs: obsMap[l.id] ?? l.observacao_analise ?? "",
                                })
                              }
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </Button>
                          )}
                          {canRejeitar && (
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-9 w-9 p-0 lg:h-7 lg:w-7"
                              disabled={mut.isPending || reviewMoving}
                              title="Rejeitar linha"
                              onClick={() =>
                                mut.mutate({
                                  id: l.id,
                                  status: "rejeitada",
                                  obs: obsMap[l.id] ?? l.observacao_analise ?? "",
                                })
                              }
                            >
                              <XCircle className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </ErpTbody>
            </table>
          </div>
            </ErpGridProvider>
          </div>
        )}

        {/* Anexos da linha (profissional) — mesma fonte dos anexos do modal da folha. */}
        <Dialog open={!!anexosLinha} onOpenChange={(o) => !o && setAnexosLinha(null)}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[620px] overflow-y-auto rounded-2xl border-border/70 p-4 shadow-2xl sm:p-6">
            <DialogHeader className="space-y-2 border-b border-border/60 pb-4 pr-7"><DialogTitle className="text-base font-semibold tracking-tight sm:text-lg">Anexos — {anexosLinha?.nome}</DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">Documentos de comprovação anexados a este profissional na folha (atestado, laudo, portaria…).
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 py-2">
              <AnexosEntidade
                entidadeId={anexosLinha?.id ?? null}
                tipoEntidade="frequencia"
                unidadeId={(freqBase?.competencia_unidades as any)?.unidade_id ?? undefined}
                canEdit={false}
                mensagemSemEntidade="Nenhum anexo vinculado a este profissional."
              />
            </div>
            <DialogFooter className="border-t border-border/60 pt-3"><Button variant="outline" className="h-10 rounded-lg" onClick={() => setAnexosLinha(null)}>Fechar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

export default LinhasAnaliseDialog;
