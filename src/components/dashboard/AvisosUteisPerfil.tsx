import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, CalendarClock, Clock3 } from "lucide-react";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { supabase } from "@/integrations/supabase/client";
import { resumirComando, type LinhaComando } from "@/lib/central-comando-resumo";
import { escopoAvisos, montarAvisosUteis } from "@/lib/avisos-uteis";

/**
 * Avisos úteis da tela inicial, por perfil: folha não enviada (já antes do
 * prazo cadastrado), folha atrasada, pendência vencendo e competência
 * fechando. Somente leitura e somente o que o perfil pode ver — permissão
 * da tela de destino + escopo de unidades (GESTOR amplo salvo restrição de
 * vínculos definida pelo MASTER). Prazos são os cadastrados na
 * competência/pendência; sem prazo cadastrado, nenhum vencimento é
 * inventado. Cada unidade pendente tem botão direto para a sua grade na
 * competência. Enquanto confere, mostra estado de conferência — nunca
 * "nenhum aviso"/zero antes da resposta. Sem avisos após conferir, nada é
 * exibido.
 */

const STATUS_PENDENCIA_ABERTA = [
  "aberta", "em_analise", "aguardando_resposta", "respondida", "reaberta",
] as const;

const ICONE = {
  vermelho: AlertTriangle,
  amarelo: Clock3,
  azul: CalendarClock,
} as const;

const ESTILO_NIVEL = {
  vermelho: "border-destructive/30 bg-destructive/[0.04]",
  amarelo: "border-amber-500/40 bg-amber-500/[0.05]",
  azul: "border-primary/30 bg-primary/[0.04]",
} as const;

const ESTILO_ICONE = {
  vermelho: "text-destructive",
  amarelo: "text-amber-600",
  azul: "text-primary",
} as const;

export function AvisosUteisPerfil() {
  const { data: usuario, isLoading: usuarioCarregando } = useCurrentUser();
  const { hasAny, codes, isLoading: permissoesCarregando } = usePermissions();
  const { data: competencia, isLoading: competenciaCarregando } = useCompetenciaAtiva();

  const podeFolhas = hasAny(["frequencia.visualizar", "frequencia.aprovar"]);
  const podePendencias = hasAny(["pendencia.visualizar", "pendencia.gerenciar"]);
  const escopo = escopoAvisos(usuario);
  const perfil = usuario?.perfil_codigo ?? "";
  const isAdminSms = perfil === "ADMIN_SMS";
  const habilitado = !!usuario?.id && !permissoesCarregando && (podeFolhas || podePendencias);

  const avisosQuery = useQuery({
    queryKey: [
      "avisos-uteis-perfil", usuario?.id, competencia?.id, perfil,
      usuario?.secretaria_id, escopo, podeFolhas, podePendencias,
    ],
    enabled: habilitado,
    staleTime: 90_000,
    queryFn: async () => {
      let prazoEnvio: string | null = null;
      let prazoAnalise: string | null = null;
      let unidadesPendentesEnvio = 0;
      let unidadePendenteId: string | null = null;
      let unidadesPendentes: { unidadeId: string; rotulo: string | null }[] = [];
      let folhasAguardandoAnalise = 0;
      let folhasCorrecao = 0;

      if (podeFolhas && competencia?.id) {
        const { data: comp, error: compErro } = await supabase.from("competencias")
          .select("id, secretaria_id, prazo_envio, prazo_analise")
          .eq("id", competencia!.id).maybeSingle();
        if (compErro) throw compErro;
        const foraDaSecretaria = comp && isAdminSms && !usuario?.acesso_todas_secretarias &&
          comp.secretaria_id !== usuario?.secretaria_id;
        if (comp && !foraDaSecretaria && !(escopo !== null && escopo.length === 0)) {
          prazoEnvio = comp.prazo_envio as string | null;
          prazoAnalise = comp.prazo_analise as string | null;
          let unidadesQuery = supabase.from("competencia_unidades")
            .select("id, unidade_id").eq("competencia_id", competencia!.id)
            .is("deleted_at", null).neq("status", "arquivada").limit(5001);
          if (escopo !== null) unidadesQuery = unidadesQuery.in("unidade_id", escopo);
          const { data: unidadeRows, error: unidadesErro } = await unidadesQuery;
          if (unidadesErro) throw unidadesErro;
          if ((unidadeRows ?? []).length > 5000)
            throw new Error("Há mais de 5.000 vínculos de unidades. Use uma consulta paginada.");

          const unidadesIds = [...new Set((unidadeRows ?? []).map((r) => r.unidade_id))];
          const unidadePorVinculo = new Map((unidadeRows ?? []).map((r) => [r.id, r.unidade_id]));
          const linhas: LinhaComando[] = [];
          const vinculoIds = (unidadeRows ?? []).map((r) => r.id);
          for (let i = 0; i < vinculoIds.length; i += 100) {
            const { data, error } = await supabase.from("frequencias")
              .select("id, competencia_unidade_id, tipo, setor_id, status")
              .in("competencia_unidade_id", vinculoIds.slice(i, i + 100))
              .is("deleted_at", null).limit(5001);
            if (error) throw error;
            if ((data ?? []).length > 5000)
              throw new Error("Há mais de 5.000 folhas no período. Revise a consulta.");
            for (const f of data ?? []) {
              const unidadeId = unidadePorVinculo.get(f.competencia_unidade_id);
              if (unidadeId) linhas.push({
                id: f.id, unidade_id: unidadeId, tipo: f.tipo,
                setor_id: f.setor_id, status: f.status,
              });
            }
          }
          const resumo = resumirComando(unidadesIds, linhas);
          unidadesPendentesEnvio = resumo.pendentes;
          const pendentes = resumo.porUnidade.filter((u) => u.pendente);
          unidadePendenteId = pendentes.length === 1 ? pendentes[0].unidadeId : null;
          // Rótulos dos botões diretos por unidade. Só IDs já dentro do
          // escopo acima; a RLS continua valendo na leitura de `unidades`.
          // Unidade sem nome legível mantém o botão com rótulo genérico —
          // o destino (grade da unidade/competência) não depende do nome.
          if (pendentes.length > 0) {
            const rotulos = new Map<string, string>();
            const pendentesIds = pendentes.map((u) => u.unidadeId);
            for (let i = 0; i < pendentesIds.length; i += 100) {
              const { data: unidadeRowsNome, error: nomesErro } = await supabase
                .from("unidades").select("id, nome, sigla")
                .in("id", pendentesIds.slice(i, i + 100))
                .is("deleted_at", null).limit(5001);
              if (nomesErro) throw nomesErro;
              for (const u of unidadeRowsNome ?? []) {
                const nome = typeof u.nome === "string" ? u.nome.trim() : "";
                const sigla = typeof u.sigla === "string" ? u.sigla.trim() : "";
                const rotulo = sigla && nome && sigla !== nome
                  ? `${sigla} — ${nome}` : nome || sigla;
                if (rotulo) rotulos.set(u.id, rotulo);
              }
            }
            unidadesPendentes = pendentes
              .map((u) => ({
                unidadeId: u.unidadeId,
                rotulo: rotulos.get(u.unidadeId) ?? null,
              }))
              .sort((a, b) =>
                (a.rotulo ?? "").localeCompare(b.rotulo ?? "", "pt-BR"));
          }
          folhasAguardandoAnalise = resumo.folhasAguardandoAnalise;
          folhasCorrecao = resumo.folhasDevolvidas;
        }
      }

      let pendenciasVencidas = 0;
      let pendenciasVencendo72h = 0;
      if (podePendencias) {
        const agora = new Date();
        const limite = new Date(agora.getTime() + 72 * 3600_000).toISOString();
        const { data, error } = await supabase.from("pendencias")
          .select("prazo, unidade_id, responsavel_id, secretaria_id")
          .in("status", STATUS_PENDENCIA_ABERTA)
          .not("prazo", "is", null)
          .lte("prazo", limite)
          .is("deleted_at", null)
          .limit(5001);
        if (error) throw error;
        if ((data ?? []).length > 5000)
          throw new Error("Há mais de 5.000 pendências com prazo. Revise a consulta.");
        for (const p of data ?? []) {
          if (isAdminSms && !usuario?.acesso_todas_secretarias &&
            p.secretaria_id !== usuario?.secretaria_id) continue;
          // Escopo: unidade vinculada ou pendência sob sua responsabilidade.
          if (escopo !== null && !(p.unidade_id && escopo.includes(p.unidade_id)) &&
            p.responsavel_id !== usuario?.id) continue;
          if (!p.prazo) continue;
          if (new Date(p.prazo).getTime() < agora.getTime()) pendenciasVencidas++;
          else pendenciasVencendo72h++;
        }
      }

      return montarAvisosUteis({
        competenciaId: competencia?.id ?? null,
        competenciaLabel: competencia?.label ?? null,
        competenciaStatus: competencia?.status ?? null,
        prazoEnvio, prazoAnalise,
        unidadesPendentesEnvio, unidadePendenteId, unidadesPendentes,
        folhasAguardandoAnalise, folhasCorrecao,
        pendenciasVencidas, pendenciasVencendo72h,
        permissoes: codes,
        isMaster: usuario?.is_master === true,
      });
    },
  });

  if (usuarioCarregando || permissoesCarregando) return null;
  if (!usuario || (!podeFolhas && !podePendencias)) return null;
  // Conferindo: não afirmar ausência de aviso (nem zero) antes da resposta.
  if (competenciaCarregando || avisosQuery.isLoading) {
    return (
      <section aria-label="Avisos para o seu perfil" aria-busy="true" className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
          <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
          Avisos para você
        </h2>
        <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
          Conferindo folhas e prazos do seu perfil…
        </p>
      </section>
    );
  }
  if (avisosQuery.isError) {
    return (
      <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        Não foi possível conferir os avisos agora. Nenhum aviso parcial será apresentado.
      </p>
    );
  }
  const avisos = avisosQuery.data ?? [];
  if (!avisos.length) return null;

  return (
    <section aria-label="Avisos para o seu perfil" className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
        <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
        Avisos para você
      </h2>
      <div className="grid gap-2 md:grid-cols-2">
        {avisos.map((aviso) => {
          const Icone = ICONE[aviso.nivel];
          const cabecalho = (
            <>
              <Icone
                aria-hidden="true"
                className={"mt-0.5 h-5 w-5 shrink-0 " + ESTILO_ICONE[aviso.nivel]}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{aviso.titulo}</span>
                <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                  {aviso.detalhe}
                </span>
              </span>
            </>
          );
          // Com botões por unidade, o cartão não é um link único: cada
          // botão abre direto a grade daquela unidade na competência.
          if (aviso.acoes?.length) {
            return (
              <div
                key={aviso.id}
                className={"rounded-xl border p-3 " + ESTILO_NIVEL[aviso.nivel]}
              >
                <div className="flex items-start gap-3">{cabecalho}</div>
                <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                  {aviso.acoes.map((acao) => (
                    <Link
                      key={String(acao.search.unidadeId ?? acao.rotulo)}
                      to={acao.destino}
                      search={acao.search as never}
                      className="inline-flex min-h-[36px] max-w-full items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 py-1.5 text-xs font-medium transition-colors motion-reduce:transition-none hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <span className="truncate">{acao.rotulo}</span>
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                  ))}
                  {(aviso.acoesRestantes ?? 0) > 0 && (
                    <Link
                      to={aviso.destino}
                      search={aviso.search as never}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary underline-offset-2 transition-colors motion-reduce:transition-none hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      Ver as outras {aviso.acoesRestantes} unidades pendentes
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                  )}
                </div>
              </div>
            );
          }
          return (
            <Link
              key={aviso.id}
              to={aviso.destino}
              search={aviso.search as never}
              className={
                "group flex min-h-[44px] items-start gap-3 rounded-xl border p-3 text-left transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 " +
                ESTILO_NIVEL[aviso.nivel]
              }
            >
              {cabecalho}
              <ArrowRight
                aria-hidden="true"
                className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none group-hover:translate-x-0.5"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
