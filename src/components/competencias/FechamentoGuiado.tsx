import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ListChecks, Lock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { supabase } from "@/integrations/supabase/client";
import { resumirComando, type LinhaComando } from "@/lib/central-comando-resumo";
import { montarPassosFechamento, type PassoFechamento } from "@/lib/fechamento-competencia";
import { competenciaTextoPiso, type Semaforo } from "@/lib/painel-prazos-mes";
import { getPisoResumoUnidades } from "@/lib/piso-gestao.functions";

/**
 * Fechamento guiado da competência em destaque: passo a passo somente
 * leitura (envio, aprovação, pendências, Piso, prazos) com semáforo e
 * links para as telas de trabalho. Encerrar continua ação humana: o botão
 * final só chama o fluxo de encerramento já existente, com permissão e
 * confirmação — nada é fechado automaticamente.
 * Escopo igual ao Painel de Prazos: master/ADMIN_SMS amplos (ADMIN_SMS na
 * sua secretaria), demais só unidades vinculadas (GESTOR amplo salvo
 * restrição definida pelo MASTER). Piso só com permissão e só contagens.
 */

const DOT: Record<Semaforo, string> = {
  verde: "bg-emerald-500", amarelo: "bg-amber-500", vermelho: "bg-red-500", neutro: "bg-slate-400",
};
const BARRA: Record<Semaforo, string> = {
  verde: "bg-emerald-500", amarelo: "bg-amber-500", vermelho: "bg-red-500", neutro: "bg-slate-400",
};

export type CompetenciaFechamento = {
  id: string; ano: number; mes: number; status: string;
  prazo_envio: string | null; prazo_analise: string | null; secretaria_id: string;
};

export function FechamentoGuiado({
  competencia, canEncerrar, encerrando, onEncerrar,
}: {
  competencia: CompetenciaFechamento;
  canEncerrar: boolean;
  encerrando: boolean;
  onEncerrar: () => void;
}) {
  const { data: usuario } = useCurrentUser();
  const { has, hasAny, isLoading: permissoesCarregando } = usePermissions();
  const escopo = useUnitScope();
  const podeFolhas = hasAny(["frequencia.visualizar", "frequencia.analisar", "frequencia.aprovar", "competencia.visualizar"]);
  const podePiso = hasAny(["piso.visualizar", "profissional.dados_salariais"]);
  const podePendencias = hasAny(["pendencia.visualizar", "pendencia.gerenciar"]);
  const perfil = usuario?.perfil_codigo ?? "";
  const master = perfil === "MASTER" || perfil === "ADMINISTRADOR_MASTER";
  const isAdminSms = perfil === "ADMIN_SMS";
  const escopoIds = !master && !isAdminSms ? escopo.unidadesPermitidas : [];
  const aberta = competencia.status === "aberta" || competencia.status === "em_processamento";

  const query = useQuery({
    queryKey: ["fechamento-guiado", usuario?.id, competencia.id, perfil, usuario?.secretaria_id, escopoIds, podePiso, podePendencias],
    enabled: !!usuario?.id && !escopo.isLoading && !permissoesCarregando && podeFolhas,
    staleTime: 60_000,
    queryFn: async (): Promise<PassoFechamento[] | null> => {
      if (!master && isAdminSms && !usuario?.acesso_todas_secretarias &&
        competencia.secretaria_id !== usuario?.secretaria_id) return null;
      if (!master && !isAdminSms && escopoIds.length === 0) return null;

      let unidadesQuery = supabase.from("competencia_unidades")
        .select("id, unidade_id").eq("competencia_id", competencia.id)
        .is("deleted_at", null).neq("status", "arquivada").limit(5001);
      if (!master && !isAdminSms) unidadesQuery = unidadesQuery.in("unidade_id", escopoIds);
      const { data: unidadeRows, error: unidadesErro } = await unidadesQuery;
      if (unidadesErro) throw unidadesErro;
      if ((unidadeRows ?? []).length > 5000) throw new Error("Há mais de 5.000 vínculos de unidades.");

      const unidadesIds = [...new Set((unidadeRows ?? []).map((r) => r.unidade_id))];
      const unidadePorVinculo = new Map((unidadeRows ?? []).map((r) => [r.id, r.unidade_id]));
      const linhas: LinhaComando[] = [];
      const cuIds = (unidadeRows ?? []).map((r) => r.id);
      for (let i = 0; i < cuIds.length; i += 100) {
        const { data, error } = await supabase.from("frequencias")
          .select("id, competencia_unidade_id, tipo, setor_id, status")
          .in("competencia_unidade_id", cuIds.slice(i, i + 100))
          .is("deleted_at", null).limit(5001);
        if (error) throw error;
        for (const f of data ?? []) {
          const unidadeId = unidadePorVinculo.get(f.competencia_unidade_id);
          if (unidadeId) linhas.push({ id: f.id, unidade_id: unidadeId, tipo: f.tipo, setor_id: f.setor_id, status: f.status });
        }
      }
      const resumo = resumirComando(unidadesIds, linhas);

      let pendenciasAbertas: number | null = null;
      if (podePendencias && unidadesIds.length) {
        pendenciasAbertas = 0;
        for (let i = 0; i < unidadesIds.length; i += 100) {
          const { count, error } = await supabase.from("pendencias")
            .select("id", { count: "exact", head: true })
            .eq("competencia_id", competencia.id)
            .eq("status", "aberta")
            .in("unidade_id", unidadesIds.slice(i, i + 100))
            .is("deleted_at", null);
          if (error) throw error;
          pendenciasAbertas += count ?? 0;
        }
      }

      let piso: { elegiveis: number; importados: number; divergentes: number } | null = null;
      if (podePiso) {
        const dados = await getPisoResumoUnidades({
          data: { competencia: competenciaTextoPiso(competencia.mes, competencia.ano) },
        });
        const naCompetencia = new Set(unidadesIds);
        piso = { elegiveis: 0, importados: 0, divergentes: 0 };
        for (const u of dados.unidades) {
          if (!naCompetencia.has(u.unidade_id)) continue;
          piso.elegiveis += u.elegiveis;
          piso.importados += u.importados;
          piso.divergentes += u.divergentes;
        }
      }

      return montarPassosFechamento({
        status: competencia.status,
        prazoEnvio: competencia.prazo_envio,
        prazoAnalise: competencia.prazo_analise,
        unidades: resumo.unidades,
        unidadesEnviadas: resumo.concluidas,
        folhas: resumo.folhasTotal,
        folhasAprovadas: resumo.folhasAprovadas,
        folhasAguardandoAnalise: resumo.folhasAguardandoAnalise,
        folhasCorrecao: resumo.folhasDevolvidas,
        pendenciasAbertas,
        piso,
      });
    },
  });

  if (permissoesCarregando || escopo.isLoading || !podeFolhas || !usuario) return null;

  const linkDoPasso = (passo: PassoFechamento) => {
    switch (passo.id) {
      case "envio":
        return has("frequencia.visualizar") ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/frequencias" search={{ competenciaId: competencia.id }}>Abrir folhas <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link>
          </Button>
        ) : null;
      case "aprovacao":
        return has("frequencia.aprovar") ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/aprovacoes" search={{ competencia: competencia.id, status: "pendentes", unidade: "todas", tipo: "todos", q: "", de: "", ate: "", pagina: 1, visao: "tabela" }}>
              Aprovar folhas <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Link>
          </Button>
        ) : null;
      case "pendencias":
        return podePendencias ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/pendencias" search={{ status: "aberta" }}>Ver pendências <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link>
          </Button>
        ) : null;
      case "piso":
        return has("piso.visualizar") ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/piso-enfermagem" search={{ competencia: competenciaTextoPiso(competencia.mes, competencia.ano), aba: "profissionais" }}>
              Abrir Piso <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Link>
          </Button>
        ) : null;
      case "fechar":
        return aberta && canEncerrar ? (
          <Button size="sm" onClick={onEncerrar} disabled={encerrando}>
            <Lock className="mr-1.5 h-4 w-4" /> Encerrar competência…
          </Button>
        ) : aberta ? (
          <span className="text-xs text-muted-foreground">Encerrar exige permissão específica.</span>
        ) : null;
      default:
        return null;
    }
  };

  return (
    <section aria-labelledby="fechamento-guiado" className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="fechamento-guiado" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <ListChecks className="h-5 w-5 text-primary" aria-hidden="true" /> Fechamento guiado
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Passo a passo para decidir o encerramento. Este guia só confere e aponta o caminho — não fecha nada automaticamente.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} /> Atualizar conferência
        </Button>
      </div>

      {query.isLoading ? (
        <p role="status" className="mt-4 rounded-lg bg-muted/40 px-3 py-4 text-center text-sm text-muted-foreground">Conferindo envio, aprovação, pendências, Piso e prazos…</p>
      ) : query.isError ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-3">
          <span className="text-sm text-destructive">Não foi possível conferir o fechamento agora. Nenhuma ação foi tomada.</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button>
        </div>
      ) : !query.data ? (
        <p role="status" className="mt-4 rounded-lg bg-muted/40 px-3 py-3 text-sm text-muted-foreground">
          Conferência indisponível para o seu escopo nesta competência.
        </p>
      ) : (
        <ol className="mt-4 space-y-2">
          {query.data.map((passo, indice) => (
            <li key={passo.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border/60 bg-background px-3 py-3">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                {indice + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[passo.semaforo]}`} />
                  {passo.titulo} — {passo.rotulo}
                </p>
                <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{passo.detalhe}</p>
                {passo.progresso !== null && (
                  <span aria-hidden="true" className="mt-2 block h-1.5 max-w-md overflow-hidden rounded-full bg-muted">
                    <span className={`block h-full rounded-full ${BARRA[passo.semaforo]}`} style={{ width: `${passo.progresso}%` }} />
                  </span>
                )}
              </div>
              {linkDoPasso(passo)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
export default FechamentoGuiado;
