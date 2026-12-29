import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { resumirContagemPrazo } from "@/lib/prazo-envio-etapas";
import type { ClassificacaoFase37 } from "@/lib/auditoria-inteligente-folhas";
import { AlertCircle, CheckCircle2, Clock3, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { EtapaCicloRetificacao, EventoCicloRetificacao } from "@/lib/frequencia-retificacao";
import { calcularIndicadoresCicloRetificacao } from "@/lib/retificacao-indicadores";
import { calcularTempoAnaliseRetificacao } from "@/lib/retificacao-tempo-analise";
import { calcularProporcoesDevolucaoRetificacao, type FolhaEnviadaProporcaoRetificacao } from "@/lib/retificacao-proporcoes";
import type { PontoEvolucaoRetificacao } from "@/lib/retificacao-evolucao";
import type { AnaliseTendenciasRetificacao, DirecaoTendenciaRetificacao } from "@/lib/retificacao-tendencias";
import { KpiCard, StatusBadge, EmptyState } from "@/components/shared";
import { frequencySheetTarget, type FrequencySheetType } from "@/lib/frequency-workspace";

export type RetificacaoOverviewItem = {
  id: string;
  competenciaId: string;
  unidadeId: string;
  unidadeNome: string;
  tipo: FrequencySheetType;
  status: string;
  etapa: EtapaCicloRetificacao;
  profissionais: number | null;
  linhasApontadas: number | null;
  ultimaMovimentacao?: { rotulo: string; data: string | null; autor: string | null } | null;
  setorNome?: string;
  setores?: string[];
  justificativa?: string | null;
};

function rotuloDirecaoTendencia(direcao: DirecaoTendenciaRetificacao) {
  switch (direcao) {
    case "melhora": return "Melhora observada";
    case "piora": return "Piora observada";
    case "estavel": return "Estável";
    case "dados_insuficientes": return "Dados insuficientes";
  }
}

function formatarQuantidade(value: number | null) {
  return value === null ? "—" : value.toLocaleString("pt-BR");
}

function rotuloEtapa(etapa: EtapaCicloRetificacao) {
  switch (etapa) {
    case "aguardando_correcao": return "Aguardando correção";
    case "reenviada_aguardando_rh": return "Reenviada — aguardando RH";
    case "nova_devolucao": return "Nova devolução";
    case "retificacao_concluida": return "Retificação concluída";
  }
}

function varianteEtapa(etapa: EtapaCicloRetificacao): "outline" | "secondary" | "destructive" {
  if (etapa === "retificacao_concluida") return "secondary";
  if (etapa === "nova_devolucao") return "destructive";
  return "outline";
}

function formatarDataHora(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function RetificacoesOverview({
  items,
  loading = false,
  error = false,
  listError = false,
  prazoEnvio = null,
  competenciaId,
  classificacao,
  classificacaoCarregando = false,
  classificacaoErro = false,
  podeAbrirCadastro = false,
  cycleError = false,
  onRetryCycle,
  eventos = [],
  folhasEnviadasIndicadores = [],
  evolucaoCompetencias = [],
  evolucaoLoading = false,
  evolucaoError = false,
  onRetryEvolucao,
  tendenciasRetificacao,
}: {
  items: RetificacaoOverviewItem[];
  loading?: boolean;
  error?: boolean;
  listError?: boolean;
  prazoEnvio?: string | null;
  competenciaId?: string;
  classificacao?: ClassificacaoFase37;
  classificacaoCarregando?: boolean;
  classificacaoErro?: boolean;
  podeAbrirCadastro?: boolean;
  cycleError?: boolean;
  onRetryCycle?: () => void;
  eventos?: readonly EventoCicloRetificacao[];
  folhasEnviadasIndicadores?: readonly FolhaEnviadaProporcaoRetificacao[];
  evolucaoCompetencias?: readonly PontoEvolucaoRetificacao[];
  evolucaoLoading?: boolean;
  evolucaoError?: boolean;
  onRetryEvolucao?: () => void;
  tendenciasRetificacao?: AnaliseTendenciasRetificacao;
}) {
  const [agora, setAgora] = useState(() => new Date());
  const [filtroEtapa, setFiltroEtapa] = useState<"todas" | EtapaCicloRetificacao>("todas");
  useEffect(() => {
    const timer = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const prazo = resumirContagemPrazo(prazoEnvio, agora);
  const totalPorEtapa = {
    aguardando_correcao: items.filter((item) => item.etapa === "aguardando_correcao").length,
    reenviada_aguardando_rh: items.filter((item) => item.etapa === "reenviada_aguardando_rh").length,
    nova_devolucao: items.filter((item) => item.etapa === "nova_devolucao").length,
    retificacao_concluida: items.filter((item) => item.etapa === "retificacao_concluida").length,
  };
  const totalApontamentos = items.reduce((total, item) => total + (item.linhasApontadas ?? 0), 0);
  const unidades = new Set(items.map((item) => item.unidadeId)).size;
  const indicadores = useMemo(() => calcularIndicadoresCicloRetificacao(items, eventos), [items, eventos]);
  const indicadoresAnalise = useMemo(() => calcularTempoAnaliseRetificacao(items, eventos, agora), [items, eventos, agora]);
  const indicadoresProporcao = useMemo(() => calcularProporcoesDevolucaoRetificacao(folhasEnviadasIndicadores, eventos), [folhasEnviadasIndicadores, eventos]);
  const formatarDias = (value: number | null) => value === null ? "—" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value) + " dias";
  const formatarPercentual = (value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value) + "%";
  const itensFiltrados = filtroEtapa === "todas"
    ? items
    : items.filter((item) => item.etapa === filtroEtapa);
  const filtrosEtapa: Array<{ value: "todas" | EtapaCicloRetificacao; label: string; count: number }> = [
    { value: "todas", label: "Todas", count: items.length },
    { value: "aguardando_correcao", label: "Aguardando correção", count: totalPorEtapa.aguardando_correcao },
    { value: "reenviada_aguardando_rh", label: "Reenviadas / em análise", count: totalPorEtapa.reenviada_aguardando_rh },
    { value: "nova_devolucao", label: "Nova devolução", count: totalPorEtapa.nova_devolucao },
    { value: "retificacao_concluida", label: "Concluídas", count: totalPorEtapa.retificacao_concluida },
  ];
  const consultaIndisponivel = cycleError || listError;
  const { criticasComDestino, criticasDestinoTotal, cadastrosRapidos, cadastrosRapidosTotal } = useMemo(() => {
    const criticas = (classificacao?.criticas ?? []).filter(
      (item) => !!item.tipo && !!item.unidade_id && !!competenciaId,
    );
    const porProfissional = new Map<string, { profissional_id: string; nome: string; codigos: Set<string> }>();
    for (const item of classificacao?.cadastrais ?? []) {
      const atual = porProfissional.get(item.profissional_id) ?? {
        profissional_id: item.profissional_id,
        nome: item.nome,
        codigos: new Set<string>(),
      };
      atual.codigos.add(item.codigo);
      porProfissional.set(item.profissional_id, atual);
    }
    return {
      criticasComDestino: criticas.slice(0, 6),
      criticasDestinoTotal: criticas.length,
      cadastrosRapidos: [...porProfissional.values()].slice(0, 6),
      cadastrosRapidosTotal: porProfissional.size,
    };
  }, [classificacao, competenciaId]);
  const nomeCamposCadastrais: Record<string, string> = {
    SEM_SETOR: "sem setor",
    SEM_CPF: "sem CPF",
    SEM_PIS: "sem PIS",
  };
  const metricasTendencia = tendenciasRetificacao ? [
    { nome: "Taxa de devolução", valor: tendenciasRetificacao.taxaDevolucao, unidade: " p.p." },
    { nome: "Tempo de correção", valor: tendenciasRetificacao.tempoCorrecao, unidade: " dias" },
    { nome: "Tempo de análise do RH", valor: tendenciasRetificacao.tempoAnalise, unidade: " dias" },
  ] : [];

  return (
    <section className="space-y-4 rounded-2xl border border-border/60 bg-gradient-to-br from-card via-card to-muted/20 p-4 shadow-sm sm:p-5" aria-labelledby="titulo-retificacoes">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
              <RotateCcw className="h-4 w-4" />
            </span>
            <div>
              <h2 id="titulo-retificacoes" className="text-base font-semibold tracking-tight text-foreground">Pendências e retificações</h2>
              <p className="text-xs text-muted-foreground">Folhas devolvidas ou com apontamentos, prontas para correção pela unidade.</p>
            </div>
          </div>
        </div>
        <Badge variant="outline" className="w-fit rounded-lg border-amber-500/25 bg-amber-500/[0.06] text-amber-700 dark:text-amber-200 tabular-nums">
          {consultaIndisponivel ? "Histórico indisponível" : items.length.toLocaleString("pt-BR") + " no ciclo"}
        </Badge>
      </div>

      {prazoEnvio && (
        <div className="rounded-xl border border-border/70 bg-muted/25 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Clock3 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="font-semibold text-foreground">Prazo original de envio:</span>
            <span className={prazo.faixa === "vencido" ? "font-semibold text-warning-soft-foreground" : "font-medium text-muted-foreground"}>
              {prazo.texto}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            As folhas devolvidas continuam liberadas para correção e reenvio, mesmo após o prazo original.
          </p>
        </div>
      )}

      {classificacaoCarregando && (
        <p role="status" className="text-xs text-muted-foreground">
          Calculando classificação inteligente da competência...
        </p>
      )}
      {classificacaoErro && (
        <p role="status" className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3 text-xs text-amber-800 dark:text-amber-200">
          Não foi possível concluir a classificação desta competência. Alertas de cadastro e apontamentos ficam indisponíveis até nova consulta.
        </p>
      )}
      {classificacao && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Classificação inteligente da competência">
            <Badge variant="destructive">
              {classificacao.criticas.filter((item) => item.codigo === "FOLHA_VENCIDA").length} rascunho(s) vencido(s)
            </Badge>
            <Badge variant="outline">
              {classificacao.criticas.filter((item) => item.codigo === "CORRECAO_PENDENTE").length} correção(ões) pendente(s)
            </Badge>
            {classificacao.criticas.filter((item) => item.codigo === "APONTAMENTO_ZERO").length > 0 && (
              <Badge variant="destructive">
                {classificacao.criticas.filter((item) => item.codigo === "APONTAMENTO_ZERO").length} apontamento(s) zerado(s)
              </Badge>
            )}
            <Badge variant="secondary">
              {classificacao.informativas.length} enviada(s) aguardando aprovação
            </Badge>
            {classificacao.cadastrais.filter((item) => item.codigo === "SEM_SETOR").length > 0 && (
              <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                {classificacao.cadastrais.filter((item) => item.codigo === "SEM_SETOR").length} sem setor (informativo)
              </Badge>
            )}
            {classificacao.cadastrais.filter((item) => item.codigo === "SEM_CPF" || item.codigo === "SEM_PIS").length > 0 && (
              <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                {classificacao.cadastrais.filter((item) => item.codigo === "SEM_CPF" || item.codigo === "SEM_PIS").length} pendência(s) de PIS/CPF
              </Badge>
            )}
          </div>
          {classificacao.cadastrais.length > 0 && (
            <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
              Alertas cadastrais são informativos e não bloqueiam preenchimento, envio, aprovação ou retificação.
            </p>
          )}
          {(criticasComDestino.length > 0 || cadastrosRapidos.length > 0) && (
            <div className="rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4">
              <h3 className="text-sm font-semibold text-foreground">Ações rápidas para resolver alertas</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Abra a folha correspondente ou o cadastro do profissional. Os alertas cadastrais não bloqueiam os fluxos normais.
              </p>
              {criticasComDestino.length > 0 && (
                <div className="mt-3 space-y-2" aria-label="Folhas com ações necessárias">
                  {criticasComDestino.map((item) => (
                    <div key={item.codigo + "-" + item.folha_id + "-" + (item.profissional_id ?? "folha")} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground">{item.titulo}</p>
                        {item.nome && <p className="text-[11px] text-muted-foreground">{item.nome}</p>}
                      </div>
                      <Link
                        {...frequencySheetTarget(item.tipo!, {
                          competenciaId,
                          unidadeId: item.unidade_id!,
                          setores: item.setor_id ? [item.setor_id] : undefined,
                        })}
                        className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-border/70 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={"Abrir folha de " + item.tipo + " para " + (item.nome ?? item.titulo)}
                      >
                        Abrir folha
                      </Link>
                    </div>
                  ))}
                  {criticasDestinoTotal > criticasComDestino.length && (
                    <p className="text-[11px] text-muted-foreground">
                      +{criticasDestinoTotal - criticasComDestino.length} alerta(s) adicional(is) de folha.
                    </p>
                  )}
                </div>
              )}
              {cadastrosRapidos.length > 0 && (
                <div className="mt-3 space-y-2" aria-label="Profissionais com alertas cadastrais">
                  {cadastrosRapidos.map((item) => (
                    <div key={item.profissional_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.035] px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground">{item.nome}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {[...item.codigos].map((codigo) => nomeCamposCadastrais[codigo] ?? codigo).join(" · ")}
                        </p>
                      </div>
                      {podeAbrirCadastro && (
                        <Link
                          to="/profissionais/$id"
                          params={{ id: item.profissional_id }}
                          className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-amber-500/30 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/10 dark:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={"Abrir cadastro de " + item.nome}
                        >
                          Abrir cadastro
                        </Link>
                      )}
                    </div>
                  ))}
                  {cadastrosRapidosTotal > cadastrosRapidos.length && (
                    <p className="text-[11px] text-muted-foreground">
                      +{cadastrosRapidosTotal - cadastrosRapidos.length} profissional(is) com alerta cadastral.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="Indicadores do ciclo de retificações">
        <KpiCard
          label="Aguardando correção"
          value={consultaIndisponivel ? "—" : totalPorEtapa.aguardando_correcao.toLocaleString("pt-BR")}
          hint="Primeira devolução do RH"
          loading={loading}
          icon={<RotateCcw />}
          tone="warning"
          className="h-full p-3 sm:p-4"
        />
        <KpiCard
          label="Reenviadas / em análise"
          value={consultaIndisponivel ? "—" : totalPorEtapa.reenviada_aguardando_rh.toLocaleString("pt-BR")}
          hint="Aguardando nova avaliação do RH"
          loading={loading}
          icon={<Clock3 />}
          iconTone="info"
          className="h-full p-3 sm:p-4"
        />
        <KpiCard
          label="Nova devolução"
          value={consultaIndisponivel ? "—" : totalPorEtapa.nova_devolucao.toLocaleString("pt-BR")}
          hint="Retornaram após novo apontamento"
          loading={loading}
          icon={<AlertCircle />}
          tone="danger"
          className="h-full p-3 sm:p-4"
        />
        <KpiCard
          label="Retificação concluída"
          value={consultaIndisponivel ? "—" : totalPorEtapa.retificacao_concluida.toLocaleString("pt-BR")}
          hint="Aprovadas após devolução"
          loading={loading}
          icon={<CheckCircle2 />}
          tone="success"
          className="h-full p-3 sm:p-4"
        />
      </div>
      <section className="space-y-3 rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4" aria-label="Indicadores históricos das retificações">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-semibold text-foreground">Desempenho dos ciclos</h3><p className="text-xs text-muted-foreground">Devoluções e reenvios confirmados no histórico desta competência e escopo.</p></div><Badge variant="outline">Folhas físicas · sem duplicidade</Badge></div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {[
            {label:"Folhas devolvidas",value:indicadores.folhasDevolvidas.toLocaleString("pt-BR")},
            {label:"Reenviadas ao RH",value:indicadores.folhasReenviadas.toLocaleString("pt-BR")},
            {label:"Tempo médio",value:formatarDias(indicadores.mediaDias)},
            {label:"Tempo mediano",value:formatarDias(indicadores.medianaDias)},
            {label:"Aguardando reenvio",value:indicadores.aguardandoReenvio.toLocaleString("pt-BR")},
          ].map(metric=><div key={metric.label} className="min-w-0 rounded-lg border border-border/60 bg-card p-3"><p className="text-[11px] text-muted-foreground">{metric.label}</p><p className="mt-1 text-lg font-semibold tabular-nums text-foreground">{loading || consultaIndisponivel ? "—" : metric.value}</p></div>)}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {([{title:"Unidades com mais devoluções",groups:indicadores.unidades},{title:"Setores com mais devoluções",groups:indicadores.setores}]).map(section=><div key={section.title}><h4 className="mb-2 text-xs font-semibold text-foreground">{section.title}</h4>{section.groups.length?<ol className="space-y-1.5">{section.groups.slice(0,5).map(group=><li key={group.nome} className="flex items-center justify-between gap-3 rounded-lg bg-muted/30 px-3 py-2 text-xs"><span className="min-w-0 truncate text-foreground">{group.nome}</span><span className="shrink-0 font-semibold tabular-nums text-foreground">{loading || consultaIndisponivel ? "—" : group.folhas}</span></li>)}</ol>:<p className="text-xs text-muted-foreground">Sem devoluções registradas.</p>}</div>)}
        </div>
        <p className="text-[11px] text-muted-foreground">Tempos em dias corridos, calculados apenas com pares válidos de devolução e reenvio. Ciclos incompletos ou sem datas válidas não entram na média/mediana.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4" aria-label="Tempo de análise do RH">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Tempo de análise do RH</h3>
          <p className="text-xs text-muted-foreground">
            Intervalo entre o reenvio após devolução e a próxima decisão do RH: aprovação ou nova devolução.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {[
            { label: "Ciclos analisados", value: indicadoresAnalise.ciclosAnalisados.toLocaleString("pt-BR") },
            { label: "Tempo médio de análise", value: formatarDias(indicadoresAnalise.mediaDias) },
            { label: "Tempo mediano de análise", value: formatarDias(indicadoresAnalise.medianaDias) },
            { label: "Aguardando decisão do RH", value: indicadoresAnalise.aguardandoAnalise.toLocaleString("pt-BR") },
            { label: "Maior espera atual", value: formatarDias(indicadoresAnalise.maiorEsperaAtualDias) },
          ].map((metric) => (
            <div key={metric.label} className="min-w-0 rounded-lg border border-border/60 bg-card p-3">
              <p className="text-[11px] text-muted-foreground">{metric.label}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {loading || consultaIndisponivel ? "—" : metric.value}
              </p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          A média e a mediana consideram apenas reenvios e decisões com datas válidas. O tempo atual considera a última espera ainda aberta; não representa prazo normativo nem bloqueia a tramitação.
        </p>
      </section>

      <section className="space-y-3 rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4" aria-label="Proporção de devoluções">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Proporção de devoluções</h3>
            <p className="text-xs text-muted-foreground">Folhas devolvidas pelo RH em relação às folhas efetivamente enviadas, no contexto atual.</p>
          </div>
          <Badge variant="outline">Volume e percentual</Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-border/60 bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Taxa geral</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {loading || consultaIndisponivel || indicadoresProporcao.percentualGeral === null ? "—" : formatarPercentual(indicadoresProporcao.percentualGeral)}
            </p>
            <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
              {loading || consultaIndisponivel ? "—" : `${indicadoresProporcao.folhasDevolvidas} devolvida(s) / ${indicadoresProporcao.folhasEnviadas} enviada(s)`}
            </p>
          </div>
          <div className="rounded-lg border border-border/60 bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Folhas devolvidas</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {loading || consultaIndisponivel ? "—" : indicadoresProporcao.folhasDevolvidas.toLocaleString("pt-BR")}
            </p>
          </div>
          <div className="rounded-lg border border-border/60 bg-card p-3 col-span-2 sm:col-span-1">
            <p className="text-[11px] text-muted-foreground">Folhas enviadas ao RH</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {loading || consultaIndisponivel ? "—" : indicadoresProporcao.folhasEnviadas.toLocaleString("pt-BR")}
            </p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {([
            { title: "Unidades", grupos: indicadoresProporcao.unidades },
            { title: "Setores", grupos: indicadoresProporcao.setores },
            { title: "Tipo de folha", grupos: indicadoresProporcao.tipos },
          ]).map((secao) => (
            <div key={secao.title} className="min-w-0">
              <h4 className="mb-2 text-xs font-semibold text-foreground">{secao.title}</h4>
              {secao.grupos.length ? (
                <ol className="space-y-1.5">
                  {secao.grupos.slice(0, 5).map((grupo) => (
                    <li key={grupo.id} className="rounded-lg bg-muted/30 px-3 py-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate text-foreground">{grupo.nome}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-foreground">
                          {loading || consultaIndisponivel ? "—" : formatarPercentual(grupo.percentual)}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                        {loading || consultaIndisponivel ? "—" : `${grupo.devolvidas} devolvida(s) / ${grupo.enviadas} enviada(s)`}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-muted-foreground">Sem folhas enviadas neste grupo.</p>
              )}
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Cada folha física conta uma vez, mesmo com múltiplas devoluções ou reenvios. Rascunhos e folhas não enviadas não entram no denominador. O percentual deve ser lido junto do volume, pois grupos pequenos podem variar bastante.
        </p>
      </section>


      <section className="space-y-3 rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4" aria-label="Evolução histórica por competência">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Evolução entre competências</h3>
            <p className="text-xs text-muted-foreground">Taxa e volume de devoluções, com tempos médios de correção e análise do RH.</p>
          </div>
          <Badge variant="outline">{evolucaoCompetencias.length} competência(s)</Badge>
        </div>
        {evolucaoError ? (
          <div className="flex flex-col gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-xs text-destructive sm:flex-row sm:items-center sm:justify-between" role="alert">
            <p>Não foi possível consultar a série histórica neste escopo. Os dados não serão apresentados como zero.</p>
            {onRetryEvolucao && <Button size="sm" variant="outline" className="h-9 shrink-0 rounded-lg" onClick={onRetryEvolucao}>Tentar novamente</Button>}
          </div>
        ) : evolucaoLoading ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="status" aria-label="Carregando comparação entre competências">
            {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-lg bg-muted/40" />)}
          </div>
        ) : evolucaoCompetencias.length === 0 ? (
          <p className="rounded-lg bg-muted/25 p-3 text-xs text-muted-foreground">Não há competências anteriores disponíveis para comparação neste escopo.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {evolucaoCompetencias.map((ponto) => (
              <article key={ponto.competenciaId} className="min-w-0 rounded-lg border border-border/60 bg-card p-3">
                <p className="text-[11px] font-semibold text-muted-foreground">{ponto.competencia}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                  {ponto.percentualDevolucao === null ? "—" : formatarPercentual(ponto.percentualDevolucao)}
                </p>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label={`Taxa de devolução em ${ponto.competencia}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ponto.percentualDevolucao ?? 0}
                  aria-valuetext={ponto.percentualDevolucao === null ? "Sem folhas enviadas" : formatarPercentual(ponto.percentualDevolucao)}
                >
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, ponto.percentualDevolucao ?? 0))}%` }} />
                </div>
                <p className="mt-2 text-[10px] tabular-nums text-muted-foreground">
                  {ponto.folhasDevolvidas} devolvida(s) / {ponto.folhasEnviadas} enviada(s)
                </p>
                {ponto.variacaoPontosPercentuais !== null && (
                  <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                    {ponto.variacaoPontosPercentuais > 0 ? "+" : ""}{new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(ponto.variacaoPontosPercentuais)} p.p. vs. anterior
                  </p>
                )}
                <div className="mt-2 border-t border-border/50 pt-2 text-[10px] leading-relaxed text-muted-foreground">
                  <p>Correção: {formatarDias(ponto.mediaDiasCorrecao)}</p>
                  <p>Análise RH: {formatarDias(ponto.mediaDiasAnalise)}</p>
                </div>
              </article>
            ))}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">A comparação considera até seis competências, no mesmo escopo de unidade, setor e tipo. Percentual e volume são exibidos juntos; tempos médios consideram apenas ciclos com datas válidas. Não representa meta ou SLA.</p>
      </section>

      {tendenciasRetificacao && (
        <section className="space-y-3 rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4" aria-label="Tendências e recorrências das retificações">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Tendência do período</h3>
              <p className="text-xs text-muted-foreground">
                Comparação entre {tendenciasRetificacao.periodosObservados} competência(s) com folhas enviadas. A direção é descritiva, sem metas ou SLA.
              </p>
            </div>
            <Badge variant="outline">Até seis competências</Badge>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {metricasTendencia.map((metrica) => (
              <article key={metrica.nome} className="min-w-0 rounded-lg border border-border/60 bg-card p-3">
                <p className="text-xs font-medium text-muted-foreground">{metrica.nome}</p>
                <div className="mt-2">
                  <Badge variant="outline">{rotuloDirecaoTendencia(metrica.valor.direcao)}</Badge>
                </div>
                <p className="mt-2 text-sm font-semibold tabular-nums text-foreground">
                  {metrica.valor.variacao === null
                    ? "Comparação indisponível"
                    : `${metrica.valor.variacao > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(metrica.valor.variacao)}${metrica.unidade}`}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {metrica.valor.competenciaInicial && metrica.valor.competenciaFinal
                    ? `${metrica.valor.competenciaInicial} → ${metrica.valor.competenciaFinal}`
                    : "São necessários ao menos dois períodos comparáveis."}
                </p>
              </article>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {[
              { nome: "Unidades", grupos: tendenciasRetificacao.unidadesRecorrentes },
              { nome: "Setores", grupos: tendenciasRetificacao.setoresRecorrentes },
            ].map((secao) => (
              <div key={secao.nome} className="rounded-lg border border-border/60 bg-card p-3">
                <h4 className="text-xs font-semibold text-foreground">Recorrências por {secao.nome.toLocaleLowerCase("pt-BR")}</h4>
                {secao.grupos.length > 0 ? (
                  <ol className="mt-2 space-y-2">
                    {secao.grupos.map((grupo) => (
                      <li key={grupo.id} className="flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">{grupo.nome}</p>
                          <p className="text-[10px] text-muted-foreground">
                            Devoluções em {grupo.competenciasComDevolucao} de {grupo.competenciasObservadas} competências
                          </p>
                        </div>
                        <p className="shrink-0 text-right tabular-nums text-muted-foreground">
                          {grupo.folhasDevolvidas} devolvida(s) / {grupo.folhasEnviadas} enviada(s)
                          <span className="block text-[10px]">{formatarPercentual(grupo.percentualDevolucao)}</span>
                        </p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Nenhuma recorrência em duas ou mais competências dentro dos filtros atuais.
                  </p>
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Uma recorrência só é exibida quando há devolução real em pelo menos duas competências distintas. Volumes e denominadores permanecem visíveis; os grupos representam apenas o escopo e os filtros selecionados. Variações de até 0,5 p.p. na taxa ou 0,5 dia nos tempos são tratadas como estabilidade.
          </p>
        </section>
      )}

      <p className="text-[11px] text-muted-foreground">
        {loading || error ? "Contagem de linhas apontadas: —" : formatarQuantidade(totalApontamentos) + " linha(s) com apontamentos nas correções abertas"}
        {" · "}{consultaIndisponivel || loading ? "Unidades no ciclo: —" : formatarQuantidade(unidades) + " unidade(s) com retificação"}
      </p>

      {error && (
        <p role="status" className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3 text-xs text-amber-800 dark:text-amber-200">
          Não foi possível calcular todas as linhas apontadas. A lista de folhas permanece disponível; tente atualizar para obter os contadores.
        </p>
      )}

      {cycleError && (
        <div role="alert" className="flex flex-col gap-2 rounded-xl border border-destructive/20 bg-destructive/[0.045] p-3 text-xs text-destructive sm:flex-row sm:items-center sm:justify-between">
          <p>Não foi possível consultar o histórico do ciclo de retificações. Os indicadores e a lista não serão apresentados como zero até a leitura ser recuperada.</p>
          {onRetryCycle && (
            <Button size="sm" variant="outline" className="h-9 shrink-0 rounded-lg" onClick={onRetryCycle}>
              Tentar novamente
            </Button>
          )}
        </div>
      )}

      {listError ? (
        <p role="status" className="rounded-xl border border-destructive/20 bg-destructive/[0.045] p-3 text-xs text-destructive">
          Não foi possível carregar a lista de frequências desta competência. Atualize a página para tentar novamente.
        </p>
      ) : cycleError ? null : loading ? (
        <div className="grid gap-2 md:grid-cols-2" role="status" aria-label="Carregando ciclo de retificações">
          {[0, 1].map((index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-muted/40" />)}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 />}
          title="Nenhuma retificação identificada"
          description="Não há folhas com devolução anterior registrada nesta competência e unidade."
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar ciclo de retificações">
            {filtrosEtapa.map((filtro) => (
              <Button
                key={filtro.value}
                size="sm"
                variant={filtroEtapa === filtro.value ? "secondary" : "outline"}
                aria-pressed={filtroEtapa === filtro.value}
                onClick={() => setFiltroEtapa(filtro.value)}
                className="h-9 rounded-lg"
              >
                {filtro.label} ({filtro.count})
              </Button>
            ))}
          </div>

          {itensFiltrados.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 />}
              title="Nenhuma folha nesta etapa"
              description="Não há retificações correspondentes ao filtro selecionado."
            />
          ) : (
            <div className="grid gap-2 lg:grid-cols-2">
              {itensFiltrados.map((item) => {
                const etapaAberta = item.etapa === "aguardando_correcao" || item.etapa === "nova_devolucao";
                const dataMovimentacao = formatarDataHora(item.ultimaMovimentacao?.data ?? null);
                return (
                  <article key={item.id} className="flex flex-col gap-3 rounded-xl border border-amber-500/15 bg-background/70 p-3 transition-colors hover:border-amber-500/30 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground" title={item.unidadeNome}>{item.unidadeNome}</h3>
                        <StatusBadge domain="frequencia" value={item.status} />
                        <Badge variant={varianteEtapa(item.etapa)}>{rotuloEtapa(item.etapa)}</Badge>
                      </div>
                      <p className="mt-1 text-xs capitalize text-muted-foreground">
                        {item.tipo}{item.setorNome ? " · " + item.setorNome : ""} · {formatarQuantidade(item.profissionais)} profissionais
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.linhasApontadas === null
                          ? etapaAberta ? "Apontamentos não carregados" : "Contagem de linhas da devolução não aplicável nesta etapa"
                          : formatarQuantidade(item.linhasApontadas) + " linha(s) com apontamento"}
                      </p>
                      {item.ultimaMovimentacao && (
                        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                          <span className="font-semibold text-foreground">Última movimentação:</span>{" "}
                          {item.ultimaMovimentacao.rotulo}
                          {dataMovimentacao ? " · " + dataMovimentacao : ""}
                          {item.ultimaMovimentacao.autor ? " · " + item.ultimaMovimentacao.autor : ""}
                        </p>
                      )}
                      {item.justificativa?.trim() && (
                        <p className="mt-2 whitespace-pre-wrap rounded-lg border border-amber-500/15 bg-amber-500/[0.045] px-3 py-2 text-xs leading-relaxed text-foreground" title={item.justificativa.trim()}>
                          <span className="font-semibold">O que corrigir (registrado pelo RH):</span>{" "}
                          {item.justificativa.trim()}
                        </p>
                      )}
                    </div>
                    {etapaAberta ? (
                      <Link
                        {...frequencySheetTarget(item.tipo, { competenciaId: item.competenciaId, unidadeId: item.unidadeId, setores: item.setores })}
                        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={"Corrigir folha de " + item.tipo + (item.setorNome ? " do setor " + item.setorNome : "") + " da unidade " + item.unidadeNome}
                      >
                        Corrigir folha
                      </Link>
                    ) : (
                      <Link
                        to="/frequencias/$id"
                        params={{ id: item.id }}
                        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={(item.etapa === "retificacao_concluida" ? "Visualizar folha de " : "Acompanhar folha de ") + item.unidadeNome}
                      >
                        {item.etapa === "retificacao_concluida" ? "Visualizar folha" : "Acompanhar folha"}
                      </Link>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default RetificacoesOverview;
