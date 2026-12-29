import { Input } from "@/components/ui/input";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { normalizeNavigationSearch } from "@/lib/navigation-shortcuts";
import { resumirContagemPrazo } from "@/lib/prazo-envio-etapas";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  vincularUnidadesCompetencia,
  desvincularUnidadeCompetencia,
} from "@/lib/competencias.functions";
import { Button } from "@/components/ui/button";
import { KpiCard } from "@/components/shared/KpiCard";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import type { Database } from "@/integrations/supabase/types";
import { useState, useMemo } from "react";

export const Route = createFileRoute("/_authenticated/competencias/$id")({ 
  component: DetalhePage,
});

type StatusCU = Database["public"]["Enums"]["status_competencia_unidade"];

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

const CU_LABEL: Record<StatusCU, string> = {
  nao_iniciada: "Não iniciada",
  em_elaboracao: "Em elaboração",
  enviada: "Enviada",
  em_analise: "Em análise",
  com_pendencias: "Com pendências",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
  arquivada: "Arquivada",
};

const CU_VARIANT: Record<StatusCU, "default" | "secondary" | "outline" | "destructive"> = {
  nao_iniciada: "outline",
  em_elaboracao: "secondary",
  enviada: "default",
  em_analise: "secondary",
  com_pendencias: "destructive",
  aprovada: "default",
  rejeitada: "destructive",
  arquivada: "outline",
};

function DetalhePage() {
  const { id } = Route.useParams();
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("todos");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data: competencia, isLoading: compLoading, isError: compError, refetch: retryComp } = useQuery({
    queryKey: ["competencia", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("competencias")
        .select("id, ano, mes, status, secretaria_id, data_inicio, data_fim, prazo_envio, prazo_analise")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: unidades, isError: unidadesError, refetch: retryUnidades } = useQuery({
    queryKey: ["unidades-secretaria", competencia?.secretaria_id],
    enabled: !!competencia?.secretaria_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unidades")
        .select("id, nome, sigla, cnes")
        .eq("secretaria_id", competencia!.secretaria_id)
        .eq("status", "ativa")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: vinculadas, isLoading: linksLoading, isError: linksError, refetch: retryLinks } = useQuery({
    queryKey: ["competencia-unidades", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("competencia_unidades")
        .select("id, unidade_id, status, data_envio, data_aprovacao, observacoes, unidades(nome, sigla, cnes)")
        .eq("competencia_id", id)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const vinculadaMap = useMemo(() => {
    const m = new Map<string, NonNullable<typeof vinculadas>[number]>();
    (vinculadas ?? []).forEach((v) => m.set(v.unidade_id, v));
    return m;
  }, [vinculadas]);

  const naoVinculadas = (unidades ?? []).filter((u) => !vinculadaMap.has(u.id));

  const vincularFn = useServerFn(vincularUnidadesCompetencia);
  const desvincularFn = useServerFn(desvincularUnidadeCompetencia);

  const vincularMutation = useMutation({
    mutationFn: async (unidadeIds: string[]) =>
      vincularFn({ data: { competencia_id: id, unidade_ids: unidadeIds } }),
    onSuccess: (resultado) => {
      qc.invalidateQueries({ queryKey: ["competencia-unidades", id] });
      setSelected(new Set());
      const mensagens: string[] = [];
      if (resultado.novas > 0) mensagens.push(`${resultado.novas} nova(s)`);
      if (resultado.restauradas > 0) mensagens.push(`${resultado.restauradas} restaurada(s)`);
      if (resultado.jaVinculadas > 0) mensagens.push(`${resultado.jaVinculadas} já vinculada(s)`);
      toast.success(mensagens.length ? mensagens.join(" · ") : "Nenhuma alteração necessária");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const desvincularMutation = useMutation({
    mutationFn: async (cuId: string) => {
      await desvincularFn({ data: { id: cuId } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["competencia-unidades", id] });
      toast.success("Unidade desvinculada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // A remoção lógica do vínculo exige editar; a inclusão exige editar + criar,
  // em conformidade com as políticas RLS atuais da tabela.
  const canGerenciar = has("competencia.editar");
  const canVincular = canGerenciar && has("competencia.criar");

  if (compLoading || compError) return <QueryFeedback loading={compLoading} error={compError} onRetry={retryComp} label="a competência" />;
  if (!competencia) return <p role="status" className="p-6 text-sm text-muted-foreground">Competência não encontrada ou sem acesso.</p>;


  const unidadesMap = new Map((unidades ?? []).map(unidade => [unidade.id, unidade]));
  const unidadeDe = (v: NonNullable<typeof vinculadas>[number]) => v.unidades ?? unidadesMap.get(v.unidade_id);
  const visiveis = (vinculadas ?? []).filter(v => (statusFiltro === "todos"
      || (statusFiltro === "enviadas_em_analise" ? (v.status === "enviada" || v.status === "em_analise") : v.status === statusFiltro))
    && normalizeNavigationSearch(`${unidadeDe(v)?.nome ?? ""} ${unidadeDe(v)?.sigla ?? ""} ${unidadeDe(v)?.cnes ?? ""}`).includes(normalizeNavigationSearch(busca)));
  const encerrada = competencia.status !== "aberta";
  const totalUnidadesVinculadas = vinculadas?.length ?? 0;
  const totalEnvios = (vinculadas ?? []).filter(v => v.status === "enviada" || v.status === "em_analise").length;
  const totalAprovadas = (vinculadas ?? []).filter(v => v.status === "aprovada").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm">
            <Link to="/competencias">
              <ArrowLeft className="mr-1 h-4 w-4" />
              Voltar
            </Link>
          </Button>
          <h1 className="mt-2 text-2xl font-semibold">
            Competência {MESES[competencia.mes - 1]}/{competencia.ano}
          </h1>
          <p className="text-sm text-muted-foreground">Gestão de unidades vinculadas.</p>
          <div className="mt-3 grid max-w-xl gap-2 sm:grid-cols-2">
            {([
              ["Prazo de envio", competencia.prazo_envio],
              ["Prazo de análise", competencia.prazo_analise],
            ] as const).map(([rotulo, prazo]) => {
              const resumo = prazo ? resumirContagemPrazo(prazo) : null;
              const emAberto = competencia.status === "aberta" || competencia.status === "em_processamento";
              return (
                <div key={rotulo} className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                  emAberto && resumo && (resumo.faixa === "vencido" || resumo.faixa === "critico")
                    ? "border-destructive/30 bg-destructive/5 text-destructive"
                    : emAberto && resumo?.faixa === "atencao"
                      ? "border-warning/30 bg-warning/10 text-warning-soft-foreground"
                      : "border-primary/20 bg-primary/5 text-foreground"
                }`}>
                  <span className="font-medium">{rotulo}:</span>
                  <strong className="tabular-nums">
                    {prazo ? new Date(`${prazo.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "não definido"}
                  </strong>
                  {emAberto && resumo && <span className="tabular-nums">{resumo.texto}</span>}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Corte às 23h59 (horário de Brasília) nos dois prazos.</p>
        </div>
        <Badge variant={competencia.status === "aberta" ? "default" : "outline"}>
          {{ aberta: "Aberta", em_processamento: "Em processamento", encerrada: "Encerrada", arquivada: "Arquivada" }[competencia.status] ?? competencia.status}
        </Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Unidades vinculadas" value={linksLoading || linksError ? "—" : totalUnidadesVinculadas} loading={linksLoading} iconTone="info" hint="Toque para ver todas" onClick={() => setStatusFiltro("todos")} pressed={statusFiltro === "todos"} />
        <KpiCard label="Enviadas / em análise" value={linksLoading || linksError ? "—" : totalEnvios} loading={linksLoading} iconTone="primary" hint="Toque para filtrar" onClick={() => setStatusFiltro(statusFiltro === "enviadas_em_analise" ? "todos" : "enviadas_em_analise")} pressed={statusFiltro === "enviadas_em_analise"} />
        <KpiCard label="Aprovadas" value={linksLoading || linksError ? "—" : totalAprovadas} loading={linksLoading} tone="success" iconTone="success" hint="Toque para filtrar" onClick={() => setStatusFiltro(statusFiltro === "aprovada" ? "todos" : "aprovada")} pressed={statusFiltro === "aprovada"} />
      </div>
      <p className="text-xs text-muted-foreground">Resumo dos vínculos das unidades nesta competência. O status da unidade não substitui a conferência de cada folha e setor.</p>
      <div className="flex flex-wrap gap-2">
        {has("frequencia.visualizar") && <Button asChild variant="outline" size="sm"><Link to="/frequencias" search={{ competenciaId: id, aba: "geral" }}>Consultar folhas desta competência</Link></Button>}
        {has("frequencia.aprovar") && <Button asChild variant="outline" size="sm"><Link to="/aprovacoes" search={{ competencia: id, status: "pendentes", unidade: "todas", tipo: "todos", q: "", de: "", ate: "", pagina: 1, visao: "tabela" }}>Analisar envios</Link></Button>}
      </div>
      <section className="overflow-x-auto rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b p-3">
          <h2 className="font-medium">Unidades vinculadas ({linksLoading || linksError ? "—" : (vinculadas?.length ?? 0)})</h2>
        </div>
        <div className="flex flex-wrap gap-3 p-3">
          <Input aria-label="Buscar unidade vinculada" placeholder="Unidade, sigla ou CNES…" className="max-w-sm" value={busca} onChange={event => setBusca(event.target.value)} />
          <select aria-label="Filtrar status da unidade" className="h-9 rounded-md border bg-background px-2 text-sm" value={statusFiltro} onChange={event => setStatusFiltro(event.target.value)}><option value="todos">Todos os status</option><option value="enviadas_em_analise">Enviadas / em análise</option>{Object.entries(CU_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <span className="self-center text-xs text-muted-foreground">{visiveis.length} vínculos exibidos</span>
        </div>
        <QueryFeedback loading={linksLoading} error={linksError} onRetry={retryLinks} label="as unidades vinculadas" />
        {linksLoading || linksError ? null : !visiveis.length ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            Nenhuma unidade encontrada para os filtros.
          </div>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr className="text-left">
                <th className="p-3">Unidade</th>
                <th className="p-3">Status</th>
                <th className="p-3">Envio</th>
                <th className="p-3">Aprovação</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((v) => {
                const u = unidadeDe(v);
                return (
                  <tr key={v.id} className="border-b last:border-0">
                    <td className="p-3">
                      <div className="font-medium">{u?.nome ?? v.unidade_id}</div>
                      <div className="text-xs text-muted-foreground">
                        {u?.sigla} · CNES {u?.cnes ?? "—"}
                      </div>
                    </td>
                    <td className="p-3">
                      <Badge variant={CU_VARIANT[v.status]}>{CU_LABEL[v.status]}</Badge>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {v.data_envio ? new Date(v.data_envio).toLocaleDateString("pt-BR") : "—"}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {v.data_aprovacao
                        ? new Date(v.data_aprovacao).toLocaleDateString("pt-BR")
                        : "—"}
                    </td>
                    <td className="p-3 text-right">
                      {has("frequencia.visualizar") && <Button asChild size="sm" variant="outline" className="mr-2"><Link to="/frequencias" search={{ competenciaId: id, unidadeId: v.unidade_id, aba: "geral" }}>Folhas</Link></Button>}
                      {canGerenciar && !encerrada && v.status === "nao_iniciada" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => desvincularMutation.mutate(v.id)}
                        >
                          Desvincular
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {canVincular && !encerrada && <QueryFeedback error={unidadesError} onRetry={retryUnidades} label="as unidades disponíveis para vincular" />}
      {canVincular && !encerrada && !unidadesError && naoVinculadas.length > 0 && (
        <section className="rounded-lg border bg-card">
          <div className="flex items-center justify-between border-b p-3">
            <h2 className="font-medium">Vincular unidades ({naoVinculadas.length} disponíveis)</h2>
            <Button
              size="sm"
              disabled={selected.size === 0 || vincularMutation.isPending}
              onClick={() => vincularMutation.mutate(Array.from(selected))}
            >
              Vincular / restaurar selecionadas ({selected.size})
            </Button>
          </div>
          <div className="max-h-96 overflow-auto p-3 space-y-1">
            {naoVinculadas.map((u) => (
              <label
                key={u.id}
                className="flex items-center gap-3 rounded p-2 hover:bg-muted/50 cursor-pointer"
              >
                <Checkbox
                  checked={selected.has(u.id)}
                  onCheckedChange={(c) => {
                    const s = new Set(selected);
                    if (c) s.add(u.id);
                    else s.delete(u.id);
                    setSelected(s);
                  }}
                />
                <div className="flex-1">
                  <div className="text-sm font-medium">{u.nome}</div>
                  <div className="text-xs text-muted-foreground">
                    {u.sigla} · CNES {u.cnes ?? "—"}
                  </div>
                </div>
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
