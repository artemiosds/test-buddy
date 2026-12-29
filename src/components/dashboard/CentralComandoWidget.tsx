import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertCircle, ArrowRight, CheckCircle2, ClipboardCheck, Clock3, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { supabase } from "@/integrations/supabase/client";
import { resumirComando, type LinhaComando } from "@/lib/central-comando-resumo";
import { prazoEnvioExpirado } from "@/lib/prazo-envio";
import { KPI_CARD_TOKENS } from "@/components/shared/kpi-visual";

/**
 * Visão operacional da página inicial: somente leitura. Não abre/fecha
 * competência nem executa ações financeiras. O RLS continua obrigatório,
 * com filtro adicional explícito por secretaria/unidade autorizada.
 */
export function CentralComandoWidget() {
  const { data: usuario, isLoading: usuarioCarregando } = useCurrentUser();
  const { has, hasAny, isLoading: permissoesCarregando } = usePermissions();
  const { data: competencia, isLoading: competenciaCarregando } = useCompetenciaAtiva();
  const escopo = useUnitScope();

  const podeVer = hasAny(["frequencia.analisar", "frequencia.aprovar", "competencia.encerrar"]);
  const perfil = usuario?.perfil_codigo ?? "";
  const master = perfil === "MASTER" || perfil === "ADMINISTRADOR_MASTER";
  const isAdminSms = perfil === "ADMIN_SMS";
  // A Central de Comando resume o escopo inteiro autorizado do usuário.
  // Restringir a uma única unidade padrão escondia folhas e prazos de gestores
  // com mais de uma unidade vinculada.
  const escopoIds = !master && !isAdminSms ? escopo.unidadesPermitidas : [];
  const habilitado = !!usuario?.id && !!competencia?.id && !escopo.isLoading &&
    !permissoesCarregando && podeVer;

  const resumoQuery = useQuery({
    queryKey: ["central-comando", usuario?.id, competencia?.id, perfil, usuario?.secretaria_id, escopoIds],
    enabled: habilitado,
    staleTime: 90_000,
    queryFn: async () => {
      const { data: comp, error: compErro } = await supabase.from("competencias")
        .select("id, secretaria_id, prazo_envio").eq("id", competencia!.id).maybeSingle();
      if (compErro) throw compErro;
      if (!comp) return null;
      // O administrador de uma secretaria não deve visualizar outra secretaria.
      if (!master && isAdminSms && !usuario?.acesso_todas_secretarias &&
        comp.secretaria_id !== usuario?.secretaria_id) return null;
      if (!master && !isAdminSms && escopoIds.length === 0) return null;

      let unidadesQuery = supabase.from("competencia_unidades")
        .select("id, unidade_id").eq("competencia_id", competencia!.id)
        .is("deleted_at", null).neq("status", "arquivada").limit(5001);
      if (!master && !isAdminSms) unidadesQuery = unidadesQuery.in("unidade_id", escopoIds);
      const { data: unidadeRows, error: unidadesErro } = await unidadesQuery;
      if (unidadesErro) throw unidadesErro;
      if ((unidadeRows ?? []).length > 5000)
        throw new Error("Há mais de 5.000 vínculos de unidades. Use uma consulta paginada.");

      const unidadesIds = [...new Set((unidadeRows ?? []).map(r => r.unidade_id))];
      if (!unidadesIds.length) return { resumo: resumirComando([], []), prazoEnvio: comp.prazo_envio };
      const competenciaUnidadeIds = (unidadeRows ?? []).map(r => r.id);
      const linhas: LinhaComando[] = [];
      // Blocos pequenos para evitar limite de URL e preservar o escopo autorizado.
      for (let i = 0; i < competenciaUnidadeIds.length; i += 100) {
        const ids = competenciaUnidadeIds.slice(i, i + 100);
        const { data, error } = await supabase.from("frequencias")
          .select("id, competencia_unidade_id, tipo, setor_id, status")
          .in("competencia_unidade_id", ids)
          .is("deleted_at", null).limit(5001);
        if (error) throw error;
        if ((data ?? []).length > 5000)
          throw new Error("Há mais de 5.000 folhas no período. Revise a consulta.");
        const unidadePorVinculo = new Map((unidadeRows ?? []).map(r => [r.id, r.unidade_id]));
        for (const f of data ?? []) {
          const unidadeId = unidadePorVinculo.get(f.competencia_unidade_id);
          if (unidadeId) linhas.push({
            id: f.id, unidade_id: unidadeId, tipo: f.tipo, setor_id: f.setor_id, status: f.status,
          });
        }
      }
      return { resumo: resumirComando(unidadesIds, linhas), prazoEnvio: comp.prazo_envio };
    },
  });

  if (usuarioCarregando || permissoesCarregando || escopo.isLoading || competenciaCarregando) return null;
  if (!podeVer || !usuario) return null;

  const resumo = resumoQuery.data?.resumo;
  const competenciaEmAberto = competencia?.status === "aberta" || competencia?.status === "em_processamento";
  const prazoVencido = competenciaEmAberto && prazoEnvioExpirado(resumoQuery.data?.prazoEnvio);
  const unidadesEmAtraso = prazoVencido ? (resumo?.pendentes ?? 0) : 0;
  const progressoAprovacao = resumo?.folhasTotal
    ? Math.round(resumo.folhasAprovadas / resumo.folhasTotal * 100)
    : 0;
  const buscaAnalise = {
    competencia: competencia?.id, status: "pendentes", unidade: "todas", tipo: "todos",
    q: "", de: "", ate: "", pagina: 1, visao: "tabela",
  };
  const buscaCorrecao = { ...buscaAnalise, status: "correcoes" };
  const buscaAprovadas = { ...buscaAnalise, status: "aprovada" };
  return (
    <section className="relative isolate space-y-5 overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-br from-card via-card to-primary/[0.035] p-4 shadow-md ring-1 ring-foreground/[0.035] md:p-6" aria-label="Central de Comando da Saúde" aria-busy={habilitado && (resumoQuery.isPending || resumoQuery.isFetching)}>
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-primary/[0.045]" />
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-lg font-semibold flex gap-2 items-center tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span> Situação da competência
          </h2>
          <p className="text-sm text-muted-foreground">
            {competencia ? `Competência ${competencia.label} · Ações que precisam de atenção`
              : "Nenhuma competência ativa disponível"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => resumoQuery.refetch()}
          disabled={!habilitado || resumoQuery.isFetching} aria-label="Atualizar indicadores">
          <RefreshCw className={`mr-2 h-4 w-4 ${resumoQuery.isFetching ? "animate-spin" : ""} motion-reduce:animate-none`} />
          Atualizar
        </Button>
      </div>
      {resumoQuery.isPending && habilitado ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">Conferindo a situação das folhas...</p>
      ) : resumoQuery.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Não foi possível conferir as folhas agora. Nenhum indicador parcial será apresentado.
        </p>
      ) : !resumo ? (
        <p className="text-sm text-muted-foreground">Sem competência disponível no seu escopo de acesso.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6">
            {[
              { label: "Unidades monitoradas", numero: resumo.unidades, unidade: "unidades", Icon: ShieldCheck, tone: "info" as const },
              { label: "Aguardando envio", numero: resumo.pendentes, unidade: "unidades", Icon: Clock3, tone: "warning" as const },
              { label: "Aguardando aprovação", numero: resumo.folhasAguardandoAnalise, unidade: "folhas", Icon: ClipboardCheck, tone: "primary" as const, analise: true },
              { label: "Folhas aprovadas", numero: resumo.folhasAprovadas, unidade: "folhas", Icon: CheckCircle2, tone: "success" as const, aprovada: true },
              { label: "Folhas devolvidas / com correção", numero: resumo.folhasDevolvidas, unidade: "folhas", Icon: AlertCircle, tone: "danger" as const, correcao: true },
              { label: "Unidades em atraso", numero: unidadesEmAtraso, unidade: "unidades", Icon: Clock3, tone: "danger" as const, atrasada: true },
            ].map(item => {
              const conteudo = <>
                <span
                  aria-hidden="true"
                  data-kpi-accent={item.tone}
                  className={`pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${KPI_CARD_TOKENS[item.tone].accent}`}
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -right-7 -top-8 h-24 w-24 rounded-full transition-transform duration-150 motion-reduce:transition-none group-hover:scale-110 ${KPI_CARD_TOKENS[item.tone].glow}`}
                />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-foreground/[0.04] ${KPI_CARD_TOKENS[item.tone].icon}`}>
                      <item.Icon className="h-5 w-5 shrink-0" />
                    </span>
                    {(has("competencia.visualizar") || (has("frequencia.aprovar") && (item.analise || item.aprovada || item.correcao))) && (
                      <ArrowRight className="mt-1 h-4 w-4 text-muted-foreground/50 transition-transform motion-reduce:transition-none group-hover:translate-x-1 group-hover:text-primary" />
                    )}
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <span className="text-3xl font-bold leading-none tracking-tight tabular-nums md:text-4xl">{item.numero}</span>
                    <span className="pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{item.unidade}</span>
                  </div>
                  <p className="mt-auto min-h-8 pt-2 text-xs font-semibold leading-4 text-muted-foreground">{item.label}</p>
                </div>
              </>;
              const classe = "group relative flex h-full min-h-[148px] flex-col overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-muted/35 p-4 shadow-sm ring-1 ring-foreground/[0.035] transition-[border-color,box-shadow,background-color] duration-150 motion-reduce:transition-none hover:border-primary/35 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
              const labelLink = `${item.label}: ${item.numero} ${item.unidade}.`;
              if (item.analise && has("frequencia.aprovar")) return <Link key={item.label} to="/aprovacoes" search={buscaAnalise}
                aria-label={`${labelLink} Abrir análise da competência.`} className={classe}>{conteudo}</Link>;
              if (item.aprovada && has("frequencia.aprovar")) return <Link key={item.label} to="/aprovacoes" search={buscaAprovadas}
                aria-label={`${labelLink} Abrir folhas aprovadas.`} className={classe}>{conteudo}</Link>;
              if (item.correcao && has("frequencia.aprovar")) return <Link key={item.label} to="/aprovacoes" search={buscaCorrecao}
                aria-label={`${labelLink} Abrir folhas para correção.`} className={classe}>{conteudo}</Link>;
              if (has("competencia.visualizar")) return <Link key={item.label} to="/competencias/$id" params={{ id: competencia!.id }}
                aria-label={`${labelLink} Abrir competência.`} className={classe}>{conteudo}</Link>;
              return <div key={item.label} className="relative flex h-full min-h-[148px] flex-col overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-muted/35 p-4 shadow-sm ring-1 ring-foreground/[0.035]">{conteudo}</div>;
            })}
          </div>
          {resumo.folhasTotal > 0 && <div className="rounded-lg border bg-muted/10 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-sm">
              <span className="font-medium">Progresso das aprovações</span><span className="font-semibold tabular-nums">{progressoAprovacao}%</span>
            </div>
            <div role="progressbar" aria-label="Folhas aprovadas" aria-valuemin={0} aria-valuemax={resumo.folhasTotal}
              aria-valuenow={resumo.folhasAprovadas} className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${progressoAprovacao}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{resumo.folhasAprovadas} de {resumo.folhasTotal} folhas aprovadas. O envio e a aprovação continuam sendo etapas distintas.</p>
          </div>}
          <div className="space-y-2 text-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ações prioritárias</h3>
            {resumo.folhasDevolvidas > 0 && has("frequencia.aprovar") && (
              <Link to="/aprovacoes" search={buscaCorrecao} className="flex items-center justify-between rounded-lg border p-3 transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span><strong>{resumo.folhasDevolvidas}</strong> folha(s) devolvida(s) ou com correções</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {resumo.emCorrecao > 0 && has("pendencia.gerenciar") && (
              <Link to="/pendencias" className="flex items-center justify-between rounded-lg border p-3 transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span>Ver pendências institucionais relacionadas</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {resumo.folhasAguardandoAnalise > 0 && has("frequencia.aprovar") && (
              <Link to="/aprovacoes" search={buscaAnalise} className="flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span><strong>{resumo.folhasAguardandoAnalise}</strong> folha(s) aguardando análise</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {unidadesEmAtraso > 0 && has("competencia.visualizar") && (
              <Link to="/competencias/$id" params={{ id: competencia!.id }} className="flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span><strong>{unidadesEmAtraso}</strong> unidade(s) com envio em atraso</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {resumo.pendentes > 0 && !prazoVencido && has("competencia.visualizar") && (
              <Link to="/competencias/$id" params={{ id: competencia!.id }} className="flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span><strong>{resumo.pendentes}</strong> unidade(s) aguardando envio completo</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {resumo.pendentes === 0 && resumo.folhasDevolvidas === 0 && resumo.folhasAguardandoAnalise === 0 && (
              <p className="flex gap-2 items-center text-muted-foreground">
                <CheckCircle2 className="h-4 w-4" /> Nenhuma ação pendente identificada nas folhas consultadas.
              </p>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {resumoQuery.dataUpdatedAt > 0 && <>Atualizado às {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(resumoQuery.dataUpdatedAt)} · </>}
            Indicadores por unidade, conforme suas permissões. Geral e Setores seguem as regras atuais.
          </p>
        </>
      )}
    </section>
  );
}
