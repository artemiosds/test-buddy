import { normalizeNavigationSearch } from "@/lib/navigation-shortcuts";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { PageHeader } from "@/components/shared/PageHeader";
import { FilterBar } from "@/components/shared/FilterBar";
import { KpiCard } from "@/components/shared/KpiCard";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  criarCompetencia,
  editarCompetencia,
  alterarStatusCompetencia,
  obterResumoEncerramentoCompetencia,
} from "@/lib/competencias.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/shared";
import { FormDialog } from "@/components/shared/FormDialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Lock, Unlock, Archive, Settings, ClipboardList, CheckCircle2, Clock3 } from "lucide-react";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import { unidadesQuePrecisamEnviar } from "@/lib/cobranca-folhas";
import { prazoEnvioExpirado } from "@/lib/prazo-envio";
import { resumirContagemPrazo } from "@/lib/prazo-envio-etapas";
import { FechamentoGuiado } from "@/components/competencias/FechamentoGuiado";
import type { Database } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_authenticated/competencias")({
  
  component: CompetenciasPage,
});

type StatusComp = Database["public"]["Enums"]["status_competencia"];

/**
 * Formata uma data vinda do banco (YYYY-MM-DD ou ISO) em dd/mm/aaaa sem
 * conversão de fuso. `new Date("2026-09-02")` é lido como UTC e, no fuso
 * local (UTC-3), voltava um dia (01/09/2026).
 */
function fmtData(valor?: string | null) {
  if (!valor) return "";
  const [ano, mes, dia] = valor.split("T")[0].split("-");
  if (!ano || !mes || !dia) return valor;
  return `${dia}/${mes}/${ano}`;
}

type Competencia = {
  id: string;
  ano: number;
  mes: number;
  data_inicio: string;
  data_fim: string;
  prazo_envio: string | null;
  prazo_analise: string | null;
  status: StatusComp;
  secretaria_id: string;
  descricao: string | null;
  observacoes: string | null;
};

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

function lastDay(ano: number, mes: number) {
  return new Date(ano, mes, 0).getDate();
}

function CompetenciasPage() {
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState<Competencia | null>(null);
  const [reabrirTarget, setReabrirTarget] = useState<Competencia | null>(null);
  const [motivoReabertura, setMotivoReabertura] = useState("");
  const [encerrarTarget, setEncerrarTarget] = useState<Competencia | null>(null);
  const [motivoEncerramento, setMotivoEncerramento] = useState("");
  const [resumoEncerramento, setResumoEncerramento] = useState<{
    total: number;
    por_status: Record<string, number>;
    pendencias: Array<{ id: string; tipo: string; status: string; unidade: string; setor: string }>;
  } | null>(null);

  const { data: secretarias } = useQuery({
    queryKey: ["secretarias-ativas"],
    queryFn: async () => {
      const { data } = await supabase
        .from("secretarias")
        .select("id, nome, sigla")
        .eq("status", "ativa")
        .order("nome");
      return data ?? [];
    },
  });

  const { data: competencias, isLoading, isError, refetch } = useQuery({
    queryKey: ["competencias"],
    queryFn: async (): Promise<Competencia[]> => {
      const { data, error } = await supabase
        .from("competencias")
        .select(
          "id, ano, mes, data_inicio, data_fim, prazo_envio, prazo_analise, status, secretaria_id, descricao, observacoes",
        )
        .is("deleted_at", null)
        .order("ano", { ascending: false })
        .order("mes", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  type ProgressoEntregas = {
    total: number;
    entregues: number;
    pendentes: number;
    pct: number;
    prazoVencido: boolean;
  };

  const {
    data: progressoEntregas,
    isError: progressoError,
    refetch: refetchProgresso,
  } = useQuery({
    queryKey: ["competencias-progresso-entregas", (competencias ?? []).slice(0, 12).map((c) => c.id).join(",")],
    enabled: !!competencias?.length,
    staleTime: 60_000,
    queryFn: async (): Promise<Record<string, ProgressoEntregas>> => {
      const ids = (competencias ?? []).slice(0, 12).map((c) => c.id);
      if (!ids.length) return {};
      const vinculos = await fetchAllPages(async (from, to) => {
        const { data, error } = await supabase
          .from("competencia_unidades")
          .select("id, competencia_id, unidade_id")
          .in("competencia_id", ids)
          .is("deleted_at", null)
          .neq("status", "arquivada")
          .order("id", { ascending: true })
          .range(from, to);
        return { data: data ?? [], error };
      });

      const porCompetencia = new Map<string, { unidades: Set<string>; cuParaUnidade: Map<string, string> }>();
      for (const vinculo of vinculos ?? []) {
        if (!porCompetencia.has(vinculo.competencia_id)) {
          porCompetencia.set(vinculo.competencia_id, { unidades: new Set(), cuParaUnidade: new Map() });
        }
        const grupo = porCompetencia.get(vinculo.competencia_id)!;
        grupo.unidades.add(vinculo.unidade_id);
        grupo.cuParaUnidade.set(vinculo.id, vinculo.unidade_id);
      }

      const cuIds = (vinculos ?? []).map((v) => v.id);
      const folhas: Array<{ competencia_unidade_id: string; status: string }> = [];
      for (let i = 0; i < cuIds.length; i += 100) {
        const lote = cuIds.slice(i, i + 100);
        const data = await fetchAllPages(async (from, to) => {
          const { data: page, error } = await supabase
            .from("frequencias")
            .select("id, competencia_unidade_id, status")
            .in("competencia_unidade_id", lote)
            .is("deleted_at", null)
            .order("id", { ascending: true })
            .range(from, to);
          return { data: page ?? [], error };
        });
        folhas.push(...data.map((f) => ({
          competencia_unidade_id: f.competencia_unidade_id ?? "",
          status: String(f.status ?? "rascunho"),
        })));
      }

      const resultado: Record<string, ProgressoEntregas> = {};
      const alvo = new Set(ids);
      for (const competencia of competencias ?? []) {
        if (!alvo.has(competencia.id)) continue;
        const grupo = porCompetencia.get(competencia.id);
        if (!grupo) {
          resultado[competencia.id] = { total: 0, entregues: 0, pendentes: 0, pct: 0, prazoVencido: false };
          continue;
        }
        const folhasDaCompetencia = folhas
          .filter((f) => grupo.cuParaUnidade.has(f.competencia_unidade_id))
          .map((f) => ({
            unidadeId: grupo.cuParaUnidade.get(f.competencia_unidade_id)!,
            status: f.status,
          }));
        const pendentes = unidadesQuePrecisamEnviar(grupo.unidades, folhasDaCompetencia).size;
        const total = grupo.unidades.size;
        const entregues = Math.max(0, total - pendentes);
        const emAberto = competencia.status === "aberta" || competencia.status === "em_processamento";
        resultado[competencia.id] = {
          total,
          entregues,
          pendentes,
          pct: total ? Math.round((entregues / total) * 100) : 0,
          prazoVencido: emAberto && pendentes > 0 && prazoEnvioExpirado(competencia.prazo_envio),
        };
      }
      return resultado;
    },
  });

  const criarFn = useServerFn(criarCompetencia);
  const editarFn = useServerFn(editarCompetencia);
  const statusFn = useServerFn(alterarStatusCompetencia);
  const resumoEncerramentoFn = useServerFn(obterResumoEncerramentoCompetencia);

  const saveMutation = useMutation({
    mutationFn: async (payload: Partial<Competencia>) => {
      if (editing) {
        await editarFn({
          data: {
            id: editing.id,
            ano: payload.ano,
            mes: payload.mes,
            data_inicio: payload.data_inicio,
            data_fim: payload.data_fim,
            secretaria_id: payload.secretaria_id,
            descricao: payload.descricao ?? null,
            observacoes: payload.observacoes ?? null,
            prazo_envio: payload.prazo_envio ?? null,
            prazo_analise: payload.prazo_analise ?? null,
          },
        });
        return null;
      } else {
        return await criarFn({
          data: {
            ano: payload.ano!,
            mes: payload.mes!,
            data_inicio: payload.data_inicio!,
            data_fim: payload.data_fim!,
            prazo_envio: payload.prazo_envio || null,
            prazo_analise: payload.prazo_analise || null,
            secretaria_id: payload.secretaria_id!,
            descricao: payload.descricao || null,
            observacoes: payload.observacoes || null,
          },
        });
      }
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["competencias"] });
      qc.invalidateQueries({ queryKey: ["competencia-ativa"] });
      setOpenForm(false);
      setEditing(null);
      const n = res?.notificacoes;
      if (n && (n.emails_falhos !== 0 || n.erro)) {
        toast.warning("Competência criada, mas houve falha no envio de notificações", {
          description: n.erro ?? `${n.emails_falhos} e-mail(s) não puderam ser enviados.`,
        });
      } else if (n) {
        toast.success(`Competência salva — ${n.emails} e-mail(s) enviado(s) para ${n.usuarios} usuário(s)`);
      } else {
        toast.success("Competência salva");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
      motivo,
      forcar,
    }: {
      id: string;
      status: StatusComp;
      motivo?: string;
      forcar?: boolean;
    }) => {
      await statusFn({ data: { id, status, motivo, forcar } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["competencias"] });
      qc.invalidateQueries({ queryKey: ["competencia-ativa"] });
      setReabrirTarget(null);
      setMotivoReabertura("");
      setEncerrarTarget(null);
      setMotivoEncerramento("");
      setResumoEncerramento(null);
      toast.success("Status atualizado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resumoEncerramentoMutation = useMutation({
    mutationFn: async (competencia: Competencia) => {
      const resumo = await resumoEncerramentoFn({ data: { id: competencia.id } });
      return { competencia, resumo };
    },
    onSuccess: ({ competencia, resumo }) => {
      setEncerrarTarget(competencia);
      setResumoEncerramento(resumo);
      setMotivoEncerramento("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canCriar = has("competencia.criar");
  const canEditar = has("competencia.editar");
  // O RLS da tabela competências exige competencia.editar em qualquer UPDATE.
  const canEncerrar = has("competencia.encerrar") && canEditar;
  const canArquivar = has("competencia.arquivar") && canEditar;
  const canReabrir = has("competencia.reabrir") && canEditar;

  const visiveis = (competencias ?? []).filter(c => (filtroStatus === "todos" || c.status === filtroStatus)
    && normalizeNavigationSearch(`${MESES[c.mes - 1]} ${c.mes}/${c.ano} ${c.descricao ?? ""}`).includes(normalizeNavigationSearch(busca)));

  const destaque = visiveis.find(c => c.status === "aberta" || c.status === "em_processamento") ?? visiveis[0];
  const progressoDestaque = destaque ? progressoEntregas?.[destaque.id] : undefined;
  const prazoDestaque = destaque ? resumirContagemPrazo(destaque.prazo_envio, agora) : null;
  const prazoAnaliseDestaque = destaque ? resumirContagemPrazo(destaque.prazo_analise, agora) : null;
  const destaqueEmAberto = destaque?.status === "aberta" || destaque?.status === "em_processamento";
  const buscaAprovacoes = (competenciaId: string) => ({
    competencia: competenciaId,
    status: "pendentes",
    unidade: "todas",
    tipo: "todos",
    q: "",
    de: "",
    ate: "",
    pagina: 1,
    visao: "tabela",
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dia a dia · Calendário da folha"
        title="Meses da folha (competências)"
        description="Gerencie os períodos mensais, acompanhe entregas e acesse as folhas da competência selecionada."
        actions={canCriar ? (
          <Dialog
            open={openForm}
            onOpenChange={(o) => {
              setOpenForm(o);
              if (!o) setEditing(null);
            }}
          >
            <DialogTrigger asChild>
              <Button className="h-10 w-full rounded-xl sm:w-auto">
                <Plus className="mr-2 h-4 w-4" />
                Nova competência
              </Button>
            </DialogTrigger>
            <CompetenciaForm
              editing={editing}
              secretarias={secretarias ?? []}
              onSubmit={(v) => saveMutation.mutate(v)}
              saving={saveMutation.isPending}
            />
          </Dialog>
        ) : undefined}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ["aberta", "Abertas", "Competências em andamento"],
          ["encerrada", "Encerradas", "Períodos finalizados"],
          ["arquivada", "Arquivadas", "Períodos arquivados"],
        ] as const).map(([status, label, hint]) => (
          <KpiCard
            key={status}
            label={label}
            value={isLoading || isError ? "—" : (competencias ?? []).filter(c => c.status === status).length}
            hint={hint}
            loading={isLoading}
            onClick={() => setFiltroStatus(filtroStatus === status ? "todos" : status)}
            pressed={filtroStatus === status}
            className={filtroStatus === status ? "border-primary/40 ring-2 ring-primary/15" : undefined}
          />
        ))}
      </div>
      <FilterBar
        actions={
          <>
            <span className="text-xs tabular-nums text-muted-foreground">
              {visiveis.length} de {competencias?.length ?? 0} competências
            </span>
            <Button variant="outline" size="sm" className="h-10 rounded-lg"
              disabled={!busca && filtroStatus === "todos"}
              onClick={() => { setBusca(""); setFiltroStatus("todos"); }}>
              Limpar filtros
            </Button>
          </>
        }
      >
        <FilterBar.Field label="Pesquisar competência">
          <Input className="h-10 rounded-xl bg-background" aria-label="Buscar competência" placeholder="Mês, ano ou descrição…" value={busca} onChange={event => setBusca(event.target.value)} />
        </FilterBar.Field>
        <FilterBar.Field label="Situação">
          <select className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            aria-label="Status da competência" value={filtroStatus} onChange={event => setFiltroStatus(event.target.value)}>
            <option value="todos">Todos os status</option><option value="aberta">Abertas</option><option value="em_processamento">Em processamento</option><option value="encerrada">Encerradas</option><option value="arquivada">Arquivadas</option>
          </select>
        </FilterBar.Field>
      </FilterBar>
      {destaque && (
        <section aria-labelledby="progresso-entregas" className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="progresso-entregas" className="text-lg font-semibold tracking-tight">
                Progresso das entregas
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {MESES[destaque.mes - 1]}/{destaque.ano}
                {` · ${destaque.status === "aberta" ? "Aberta" : destaque.status === "em_processamento" ? "Em processamento" : destaque.status === "arquivada" ? "Arquivada" : "Encerrada"}`}
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {([
                  ["Prazo de envio", destaque.prazo_envio, prazoDestaque],
                  ["Prazo de análise", destaque.prazo_analise, prazoAnaliseDestaque],
                ] as const).map(([rotulo, prazo, resumo]) => (
                  <div key={rotulo}
                    role={destaqueEmAberto && resumo?.faixa === "vencido" ? "alert" : "status"}
                    aria-live="polite"
                    className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                      destaqueEmAberto && resumo && (resumo.faixa === "vencido" || resumo.faixa === "critico")
                        ? "border-destructive/30 bg-destructive/5 text-destructive"
                        : destaqueEmAberto && resumo?.faixa === "atencao"
                          ? "border-warning/30 bg-warning/10 text-warning-soft-foreground"
                          : "border-primary/20 bg-primary/5 text-foreground"
                    }`}>
                    <Clock3 className="h-4 w-4 shrink-0" />
                    <span className="font-medium">{rotulo}:</span>
                    <strong className="tabular-nums">{prazo ? fmtData(prazo) : "não definido"}</strong>
                    {destaqueEmAberto && prazo && resumo && (
                      <span className="tabular-nums">{resumo.texto}</span>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Corte às 23h59 (horário de Brasília) nos dois prazos.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {has("frequencia.visualizar") && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/frequencias" search={{ competenciaId: destaque.id }}>
                    <ClipboardList className="mr-2 h-4 w-4" />
                    Folhas de frequência
                  </Link>
                </Button>
              )}
              {has("frequencia.aprovar") && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/aprovacoes" search={buscaAprovacoes(destaque.id)}>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Aprovar folhas
                  </Link>
                </Button>
              )}
            </div>
          </div>
          {progressoDestaque && progressoDestaque.total > 0 ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <span className="text-2xl font-semibold tabular-nums">
                  {progressoDestaque.entregues} de {progressoDestaque.total} unidades
                </span>
                <span className="text-sm font-semibold tabular-nums text-primary">
                  {progressoDestaque.pct}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Unidades com envio concluído"
                aria-valuemin={0}
                aria-valuemax={progressoDestaque.total}
                aria-valuenow={progressoDestaque.entregues}
                className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progressoDestaque.pct}%` }} />
              </div>
              <p className={`mt-2 text-xs ${progressoDestaque.prazoVencido ? "text-destructive" : "text-muted-foreground"}`}>
                {progressoDestaque.pendentes > 0
                  ? `${progressoDestaque.pendentes} unidade(s) ainda precisam concluir o envio${progressoDestaque.prazoVencido ? " — prazo vencido" : ""}.`
                  : "Todas as unidades do escopo concluíram o envio."}
              </p>
            </div>
          ) : progressoError ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-destructive">
              <span>Não foi possível calcular o progresso das entregas.</span>
              <Button size="sm" variant="outline" onClick={() => void refetchProgresso()}>
                Tentar novamente
              </Button>
            </div>
          ) : progressoEntregas ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Progresso indisponível para esta competência. Use as Folhas de frequência para conferir as entregas.
            </p>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Calculando o progresso das entregas...</p>
          )}
        </section>
      )}

      {destaque && (
        <FechamentoGuiado
          competencia={destaque}
          canEncerrar={canEncerrar}
          encerrando={resumoEncerramentoMutation.isPending}
          onEncerrar={() => resumoEncerramentoMutation.mutate(destaque)}
        />
      )}

      <QueryFeedback error={isError} onRetry={refetch} label="as competências" />
      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card shadow-sm">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Carregando...</div>
        ) : isError ? null : !visiveis.length ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Nenhuma competência encontrada para os filtros.
          </div>
        ) : (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="sticky top-0 z-10 border-b border-border/70 bg-muted/95 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="text-left">
                <th className="p-3">Competência</th>
                <th className="p-3">Período</th>
                <th className="p-3">Prazos</th>
                <th className="p-3">Status</th>
                <th className="p-3">Entregas</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => (
                <tr key={c.id} className="border-b border-border/60 transition-colors odd:bg-background even:bg-muted/20 hover:bg-primary/[0.035] last:border-0">
                  <td className="p-3 font-medium">
                    {MESES[c.mes - 1]}/{c.ano}
                  </td>
                  <td className="p-3 text-muted-foreground">
                    {fmtData(c.data_inicio)} — {fmtData(c.data_fim)}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {c.prazo_envio && (
                      <div>
                        Envio: {fmtData(c.prazo_envio)}
                        {(c.status === "aberta" || c.status === "em_processamento") && (() => {
                          const prazo = resumirContagemPrazo(c.prazo_envio, agora);
                          const cor = prazo.faixa === "vencido" || prazo.faixa === "critico" ? "text-destructive" : prazo.faixa === "atencao" ? "text-warning-soft-foreground" : "text-muted-foreground";
                          return <div className={`mt-1 font-medium tabular-nums ${cor}`}>{prazo.texto}</div>;
                        })()}
                      </div>
                    )}
                    {c.prazo_analise && (
                      <div className="mt-1">
                        Análise: {fmtData(c.prazo_analise)}
                        {(c.status === "aberta" || c.status === "em_processamento") && (() => {
                          const prazo = resumirContagemPrazo(c.prazo_analise, agora);
                          const cor = prazo.faixa === "vencido" || prazo.faixa === "critico" ? "text-destructive" : prazo.faixa === "atencao" ? "text-warning-soft-foreground" : "text-muted-foreground";
                          return <div className={`mt-1 font-medium tabular-nums ${cor}`}>{prazo.texto}</div>;
                        })()}
                      </div>
                    )}
                    {!c.prazo_envio && !c.prazo_analise && <span>Prazos não definidos</span>}
                  </td>
                  <td className="p-3">
                    <StatusBadge domain="competencia" value={c.status} />
                  </td>
                  <td className="p-3">
                    {progressoEntregas?.[c.id] && progressoEntregas[c.id].total > 0 ? (() => {
                      const p = progressoEntregas[c.id];
                      return (
                        <div className="min-w-[120px]">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="tabular-nums">{p.entregues}/{p.total}</span>
                            <span className="font-semibold tabular-nums">{p.pct}%</span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${p.pct}%` }} />
                          </div>
                          <p className={`mt-1 text-[11px] ${p.prazoVencido ? "text-destructive" : "text-muted-foreground"}`}>
                            {p.pendentes > 0 ? `${p.pendentes} pendente(s)` : "Concluído"}
                            {p.prazoVencido ? " · prazo vencido" : ""}
                          </p>
                        </div>
                      );
                    })() : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      {has("frequencia.visualizar") && (
                        <Button asChild size="sm" variant="ghost" title="Abrir as folhas de frequência deste mês">
                          <Link to="/frequencias" search={{ competenciaId: c.id }}>
                            <ClipboardList aria-hidden="true" className="h-4 w-4" /><span className="sr-only">Abrir frequências</span>
                          </Link>
                        </Button>
                      )}
                      {has("frequencia.aprovar") && (
                        <Button asChild size="sm" variant="ghost" title="Aprovar as folhas deste mês">
                          <Link to="/aprovacoes" search={buscaAprovacoes(c.id)}>
                            <CheckCircle2 aria-hidden="true" className="h-4 w-4" /><span className="sr-only">Abrir aprovações</span>
                          </Link>
                        </Button>
                      )}
                      <Button asChild size="sm" variant="ghost">
                        <Link to="/competencias/$id" params={{ id: c.id }}>
                          <Settings aria-hidden="true" className="h-4 w-4" /><span className="sr-only">Gerenciar competência</span>
                        </Link>
                      </Button>
                      {canEditar && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditing(c);
                            setOpenForm(true);
                          }}
                        >
                          Editar
                        </Button>
                      )}
                      {canEncerrar && (c.status === "aberta" || c.status === "em_processamento") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => resumoEncerramentoMutation.mutate(c)}
                          disabled={resumoEncerramentoMutation.isPending}
                        >
                          <Lock className="mr-1 h-4 w-4" />
                          Encerrar
                        </Button>
                      )}
                      {canReabrir && (c.status === "encerrada" || c.status === "arquivada") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setReabrirTarget(c);
                            setMotivoReabertura("");
                          }}
                        >
                          <Unlock className="mr-1 h-4 w-4" />
                          {c.status === "arquivada" ? "Restaurar" : "Reabrir"}
                        </Button>
                      )}
                      {canArquivar && c.status === "encerrada" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => statusMutation.mutate({ id: c.id, status: "arquivada" })}
                        >
                          <Archive className="mr-1 h-4 w-4" />
                          Arquivar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <FormDialog
        open={!!encerrarTarget}
        onOpenChange={(o) => {
          if (!o) {
            setEncerrarTarget(null);
            setMotivoEncerramento("");
            setResumoEncerramento(null);
          }
        }}
        title={`Encerrar competência ${encerrarTarget ? `${MESES[encerrarTarget.mes - 1]}/${encerrarTarget.ano}` : ""}`}
        submitLabel={
          (resumoEncerramento?.total ?? 0) > 0
            ? "Encerrar mesmo com pendências"
            : "Confirmar encerramento"
        }
        submitDisabled={
          (resumoEncerramento?.total ?? 0) > 0 && motivoEncerramento.trim().length < 3
        }
        loading={statusMutation.isPending}
        onSubmit={() =>
          encerrarTarget &&
          statusMutation.mutate({
            id: encerrarTarget.id,
            status: "encerrada",
            motivo: motivoEncerramento.trim() || undefined,
            forcar: (resumoEncerramento?.total ?? 0) > 0,
          })
        }
      >
        <div className="space-y-3">
          {(resumoEncerramento?.total ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">
              Não há folhas pendentes. A competência será encerrada e ficará somente leitura.
            </p>
          ) : (
            <>
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p className="font-medium">
                  Existem {resumoEncerramento?.total} folha(s) ainda não finalizadas.
                </p>
                <p className="mt-1 text-muted-foreground">
                  O encerramento fechará o período para edição, mas não transformará essas folhas em aprovadas.
                  Elas manterão o status atual para análise e auditoria.
                </p>
              </div>
              <div className="max-h-44 space-y-1 overflow-auto rounded-md border p-2 text-xs">
                {resumoEncerramento?.pendencias.slice(0, 20).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 border-b py-1 last:border-0">
                    <span className="min-w-0 truncate">
                      {p.unidade} · {p.setor} · {p.tipo}
                    </span>
                    <StatusBadge domain="frequencia" value={p.status as any} />
                  </div>
                ))}
                {(resumoEncerramento?.total ?? 0) > 20 && (
                  <p className="pt-1 text-muted-foreground">
                    + {(resumoEncerramento?.total ?? 0) - 20} outra(s) folha(s).
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>
                  Justificativa do encerramento <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  rows={3}
                  value={motivoEncerramento}
                  onChange={(e) => setMotivoEncerramento(e.target.value)}
                  placeholder="Informe por que a competência será encerrada mesmo com folhas pendentes."
                />
              </div>
            </>
          )}
        </div>
      </FormDialog>

      <FormDialog
        open={!!reabrirTarget}
        onOpenChange={(o) => {
          if (!o) {
            setReabrirTarget(null);
            setMotivoReabertura("");
          }
        }}
        title={`${reabrirTarget?.status === "arquivada" ? "Restaurar" : "Reabrir"} competência ${reabrirTarget ? `${MESES[reabrirTarget.mes - 1]}/${reabrirTarget.ano}` : ""}`}
        submitLabel={reabrirTarget?.status === "arquivada" ? "Confirmar restauração" : "Confirmar reabertura"}
        submitDisabled={!motivoReabertura.trim()}
        loading={statusMutation.isPending}
        onSubmit={() =>
          reabrirTarget &&
          statusMutation.mutate({
            id: reabrirTarget.id,
            status: "aberta",
            motivo: motivoReabertura.trim(),
          })
        }
      >
        <div className="space-y-2">
          <Label>
            {reabrirTarget?.status === "arquivada" ? "Motivo da restauração" : "Motivo da reabertura"}{" "}
            <span className="text-destructive">*</span>
          </Label>
          <Textarea
            rows={4}
            value={motivoReabertura}
            onChange={(e) => setMotivoReabertura(e.target.value)}
            placeholder={reabrirTarget?.status === "arquivada"
              ? "Informe o motivo da restauração da competência (obrigatório, ficará no registro de auditoria)."
              : "Descreva o motivo da reabertura (obrigatório, ficará no registro de auditoria)."}
          />
        </div>
      </FormDialog>
    </div>
  );
}

function CompetenciaForm({
  editing,
  secretarias,
  onSubmit,
  saving,
}: {
  editing: Competencia | null;
  secretarias: Array<{ id: string; nome: string; sigla: string | null }>;
  onSubmit: (v: Partial<Competencia>) => void;
  saving: boolean;
}) {
  const now = useMemo(() => new Date(), []);
  const [ano, setAno] = useState(editing?.ano ?? now.getFullYear());
  const [mes, setMes] = useState(editing?.mes ?? now.getMonth() + 1);
  const [secretariaId, setSecretariaId] = useState(editing?.secretaria_id ?? "");
  const [dataInicio, setDataInicio] = useState(editing?.data_inicio ?? "");
  const [dataFim, setDataFim] = useState(editing?.data_fim ?? "");
  const [prazoEnvio, setPrazoEnvio] = useState(editing?.prazo_envio ?? "");
  const [prazoAnalise, setPrazoAnalise] = useState(editing?.prazo_analise ?? "");
  const [descricao, setDescricao] = useState(editing?.descricao ?? "");
  const [observacoes, setObservacoes] = useState(editing?.observacoes ?? "");

  // Popula o formulário sempre que a competência em edição mudar ou o modal abrir/fechar.
  useEffect(() => {
    if (editing) {
      setAno(editing.ano);
      setMes(editing.mes);
      setSecretariaId(editing.secretaria_id ?? "");
      setDataInicio(editing.data_inicio?.split("T")[0] ?? "");
      setDataFim(editing.data_fim?.split("T")[0] ?? "");
      setPrazoEnvio(editing.prazo_envio?.split("T")[0] ?? "");
      setPrazoAnalise(editing.prazo_analise?.split("T")[0] ?? "");
      setDescricao(editing.descricao ?? "");
      setObservacoes(editing.observacoes ?? "");
    } else {
      const fallbackMes = now.getMonth() + 1;
      const fallbackAno = now.getFullYear();
      setAno(fallbackAno);
      setMes(fallbackMes);
      setSecretariaId("");
      setDataInicio(`${fallbackAno}-${String(fallbackMes).padStart(2, "0")}-01`);
      setDataFim(
        `${fallbackAno}-${String(fallbackMes).padStart(2, "0")}-${String(lastDay(fallbackAno, fallbackMes)).padStart(2, "0")}`,
      );
      setPrazoEnvio("");
      setPrazoAnalise("");
      setDescricao("");
      setObservacoes("");
    }
  }, [editing, now]);

  // Recalcula o período automaticamente ao alterar mês/ano no modo criação.
  useEffect(() => {
    if (editing) return;
    setDataInicio(`${ano}-${String(mes).padStart(2, "0")}-01`);
    setDataFim(
      `${ano}-${String(mes).padStart(2, "0")}-${String(lastDay(ano, mes)).padStart(2, "0")}`,
    );
  }, [ano, mes, editing]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretariaId) {
      toast.error("Selecione a secretaria");
      return;
    }
    if (!dataInicio || !dataFim) {
      toast.error("Informe o período da competência");
      return;
    }
    onSubmit({
      ano,
      mes,
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_envio: prazoEnvio || null,
      prazo_analise: prazoAnalise || null,
      secretaria_id: secretariaId,
      descricao: descricao || null,
      observacoes: observacoes || null,
    });
  };

  return (
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>{editing ? "Editar competência" : "Nova competência"}</DialogTitle>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-4">
          <div>
            <Label>Mês</Label>
            <Select
              value={String(mes)}
              onValueChange={(v) => setMes(Number(v))}
              disabled={!!editing && editing.status !== "aberta"}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MESES.map((m, i) => (
                  <SelectItem key={i} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Ano</Label>
            <Input
              type="number"
              value={ano}
              onChange={(e) => setAno(Number(e.target.value))}
              disabled={!!editing && editing.status !== "aberta"}
            />
          </div>
          <div>
            <Label>Secretaria</Label>
            <Select
              value={secretariaId}
              onValueChange={setSecretariaId}
              disabled={!!editing && editing.status !== "aberta"}
            >
              <SelectTrigger>
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {secretarias.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.sigla || s.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Data início</Label>
            <Input
              type="date"
              value={dataInicio ?? ""}
              onChange={(e) => setDataInicio(e.target.value)}
            />
          </div>
          <div>
            <Label>Data fim</Label>
            <Input type="date" value={dataFim ?? ""} onChange={(e) => setDataFim(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Prazo de envio</Label>
            <Input
              type="date"
              value={prazoEnvio ?? ""}
              onChange={(e) => setPrazoEnvio(e.target.value)}
            />
          </div>
          <div>
            <Label>Prazo de análise</Label>
            <Input
              type="date"
              value={prazoAnalise ?? ""}
              onChange={(e) => setPrazoAnalise(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label>Descrição</Label>
          <Input value={descricao ?? ""} onChange={(e) => setDescricao(e.target.value)} />
        </div>
        <div>
          <Label>Observações</Label>
          <Textarea
            value={observacoes ?? ""}
            onChange={(e) => setObservacoes(e.target.value)}
            rows={3}
          />
        </div>
        <DialogFooter>
          <Button type="submit" disabled={saving}>
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
