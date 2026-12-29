import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CalendarClock, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { supabase } from "@/integrations/supabase/client";
import { resumirComando, type LinhaComando } from "@/lib/central-comando-resumo";
import {
  competenciaTextoPiso, montarLinhasPainelPrazos,
  type EtapaPainel, type LinhaPainelPrazos, type PisoUnidadeResumo, type Semaforo,
} from "@/lib/painel-prazos-mes";
import { resumirContagemPrazo } from "@/lib/prazo-envio-etapas";
import { getPisoResumoUnidades } from "@/lib/piso-gestao.functions";

/**
 * Painel de prazos do mês: semáforo por unidade de envio, aprovação e Piso.
 * Somente leitura. Prazos são os cadastrados na competência (prazo_envio e
 * prazo_analise); o Piso não tem prazo no sistema e mostra só o progresso,
 * apenas para quem tem permissão salarial/do Piso e sem valores individuais.
 * Escopo igual ao da Central de Comando: master/ADMIN_SMS amplos (ADMIN_SMS
 * limitado à sua secretaria), demais perfis só nas unidades vinculadas —
 * GESTOR amplo salvo restrição definida pelo MASTER nos vínculos.
 */

const DOT: Record<Semaforo, string> = {
  verde: "bg-emerald-500",
  amarelo: "bg-amber-500",
  vermelho: "bg-red-500",
  neutro: "bg-slate-400",
};
const BARRA: Record<Semaforo, string> = {
  verde: "bg-emerald-500",
  amarelo: "bg-amber-500",
  vermelho: "bg-red-500",
  neutro: "bg-slate-400",
};
const ROTULO_SEMAFORO: Record<Semaforo, string> = {
  verde: "concluído",
  amarelo: "atenção",
  vermelho: "em atraso ou correção",
  neutro: "aguardando",
};

function fmtData(iso: string | null): string {
  if (!iso) return "não definido";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return dia && mes && ano ? `${dia}/${mes}/${ano}` : iso;
}

function CelulaEtapa({ etapa }: { etapa: EtapaPainel }) {
  return (
    <div className="block min-h-[44px] rounded-lg border border-border/60 p-3 text-left text-sm">
      <span className="flex items-center gap-2 font-medium">
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[etapa.semaforo]}`} />
        <span>{etapa.rotulo}</span>
        <span className="sr-only">({ROTULO_SEMAFORO[etapa.semaforo]})</span>
      </span>
      <span className="mt-1 block text-xs leading-4 text-muted-foreground">{etapa.detalhe}</span>
      {etapa.progresso !== null && (
        <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span className={`block h-full rounded-full ${BARRA[etapa.semaforo]}`} style={{ width: `${etapa.progresso}%` }} />
        </span>
      )}
    </div>
  );
}

export function PainelPrazosMes() {
  const { data: usuario, isLoading: usuarioCarregando } = useCurrentUser();
  const { has, hasAny, isLoading: permissoesCarregando } = usePermissions();
  const { data: competencia, isLoading: competenciaCarregando } = useCompetenciaAtiva();
  const escopo = useUnitScope();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "atencao" | "concluidas">("todas");

  const podeFolhas = hasAny([
    "frequencia.visualizar", "frequencia.analisar", "frequencia.aprovar", "competencia.visualizar",
  ]);
  const podePiso = hasAny(["piso.visualizar", "profissional.dados_salariais"]);
  const podePendencias = hasAny(["pendencia.visualizar", "pendencia.gerenciar"]);
  const perfil = usuario?.perfil_codigo ?? "";
  const master = perfil === "MASTER" || perfil === "ADMINISTRADOR_MASTER";
  const isAdminSms = perfil === "ADMIN_SMS";
  const escopoIds = !master && !isAdminSms ? escopo.unidadesPermitidas : [];
  const habilitado = !!usuario?.id && !!competencia?.id && !escopo.isLoading &&
    !permissoesCarregando && podeFolhas;

  const painelQuery = useQuery({
    queryKey: ["painel-prazos-mes", usuario?.id, competencia?.id, perfil, usuario?.secretaria_id, escopoIds, podePiso, podePendencias],
    enabled: habilitado,
    staleTime: 90_000,
    queryFn: async () => {
      const { data: comp, error: compErro } = await supabase.from("competencias")
        .select("id, secretaria_id, prazo_envio, prazo_analise")
        .eq("id", competencia!.id).maybeSingle();
      if (compErro) throw compErro;
      if (!comp) return null;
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

      const unidadesIds = [...new Set((unidadeRows ?? []).map((r) => r.unidade_id))];
      const nomes = new Map<string, { nome: string; sigla: string | null }>();
      for (let i = 0; i < unidadesIds.length; i += 100) {
        const { data, error } = await supabase.from("unidades")
          .select("id, nome, sigla").in("id", unidadesIds.slice(i, i + 100));
        if (error) throw error;
        for (const u of data ?? []) nomes.set(u.id, { nome: u.nome, sigla: u.sigla });
      }

      const linhas: LinhaComando[] = [];
      const competenciaUnidadeIds = (unidadeRows ?? []).map((r) => r.id);
      const unidadePorVinculo = new Map((unidadeRows ?? []).map((r) => [r.id, r.unidade_id]));
      for (let i = 0; i < competenciaUnidadeIds.length; i += 100) {
        const { data, error } = await supabase.from("frequencias")
          .select("id, competencia_unidade_id, tipo, setor_id, status")
          .in("competencia_unidade_id", competenciaUnidadeIds.slice(i, i + 100))
          .is("deleted_at", null).limit(5001);
        if (error) throw error;
        if ((data ?? []).length > 5000)
          throw new Error("Há mais de 5.000 folhas no período. Revise a consulta.");
        for (const f of data ?? []) {
          const unidadeId = unidadePorVinculo.get(f.competencia_unidade_id);
          if (unidadeId) linhas.push({
            id: f.id, unidade_id: unidadeId, tipo: f.tipo, setor_id: f.setor_id, status: f.status,
          });
        }
      }
      const resumo = resumirComando(unidadesIds, linhas);

      let pendenciasPorUnidade: Map<string, number> | null = null;
      if (podePendencias && unidadesIds.length) {
        pendenciasPorUnidade = new Map();
        for (let i = 0; i < unidadesIds.length; i += 100) {
          const { data, error } = await supabase.from("pendencias")
            .select("unidade_id")
            .eq("competencia_id", competencia!.id)
            .eq("status", "aberta")
            .in("unidade_id", unidadesIds.slice(i, i + 100))
            .is("deleted_at", null).limit(5001);
          if (error) throw error;
          for (const p of data ?? []) {
            if (p.unidade_id) pendenciasPorUnidade.set(p.unidade_id, (pendenciasPorUnidade.get(p.unidade_id) ?? 0) + 1);
          }
        }
      }

      let pisoPorUnidade: Map<string, PisoUnidadeResumo> | null = null;
      let pisoSemUnidade = 0;
      let pisoForaCompetencia = 0;
      if (podePiso) {
        const piso = await getPisoResumoUnidades({
          data: { competencia: competenciaTextoPiso(competencia!.mes, competencia!.ano) },
        });
        pisoPorUnidade = new Map();
        const naCompetencia = new Set(unidadesIds);
        for (const u of piso.unidades) {
          if (naCompetencia.has(u.unidade_id)) pisoPorUnidade.set(u.unidade_id, u);
          else pisoForaCompetencia += u.elegiveis;
        }
        pisoSemUnidade = piso.elegiveisSemUnidade;
      }

      return {
        prazoEnvio: comp.prazo_envio as string | null,
        prazoAnalise: comp.prazo_analise as string | null,
        linhas: montarLinhasPainelPrazos({
          unidades: unidadesIds.map((id) => ({
            id,
            nome: nomes.get(id)?.nome ?? "Unidade",
            sigla: nomes.get(id)?.sigla ?? null,
          })),
          porUnidade: resumo.porUnidade,
          pisoPorUnidade,
          pendenciasAbertasPorUnidade: pendenciasPorUnidade,
          prazoEnvio: comp.prazo_envio,
          prazoAnalise: comp.prazo_analise,
          competenciaStatus: competencia!.status,
        }),
        pisoSemUnidade,
        pisoForaCompetencia,
      };
    },
  });

  const linhasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (painelQuery.data?.linhas ?? []).filter((l) => {
      if (termo && !`${l.nome} ${l.sigla ?? ""}`.toLowerCase().includes(termo)) return false;
      if (filtro === "atencao") return l.urgencia <= 1;
      if (filtro === "concluidas") return l.urgencia === 3;
      return true;
    });
  }, [painelQuery.data, busca, filtro]);

  if (usuarioCarregando || permissoesCarregando || escopo.isLoading || competenciaCarregando) return null;
  if (!podeFolhas || !usuario) return null;

  const dados = painelQuery.data;
  const total = dados?.linhas.length ?? 0;
  const envioOk = dados?.linhas.filter((l) => l.envio.semaforo === "verde").length ?? 0;
  const aprovacaoOk = dados?.linhas.filter((l) => l.aprovacao.semaforo === "verde").length ?? 0;
  const pisoOk = dados?.linhas.filter((l) => l.piso?.semaforo === "verde").length ?? 0;
  const contagemEnvio = resumirContagemPrazo(dados?.prazoEnvio);
  const contagemAnalise = resumirContagemPrazo(dados?.prazoAnalise);
  const competenciaPiso = competencia ? competenciaTextoPiso(competencia.mes, competencia.ano) : "";

  const celula = (linha: LinhaPainelPrazos, etapa: "envio" | "aprovacao" | "piso") => {
    const valor = linha[etapa];
    if (!valor) return null;
    const classeLink = "block min-h-[44px] rounded-lg border border-border/60 p-3 text-left text-sm transition-colors motion-reduce:transition-none hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
    const conteudo = (
      <>
        <span className="flex items-center gap-2 font-medium">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[valor.semaforo]}`} />
          <span>{valor.rotulo}</span>
          <span className="sr-only">({ROTULO_SEMAFORO[valor.semaforo]})</span>
          <ArrowRight aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-muted-foreground/60" />
        </span>
        <span className="mt-1 block text-xs leading-4 text-muted-foreground">{valor.detalhe}</span>
        {valor.progresso !== null && (
          <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className={`block h-full rounded-full ${BARRA[valor.semaforo]}`} style={{ width: `${valor.progresso}%` }} />
          </span>
        )}
      </>
    );
    if (etapa === "envio" && has("frequencia.visualizar")) {
      return (
        <Link to="/frequencias" search={{ competenciaId: competencia!.id, unidadeId: linha.unidadeId }}
          aria-label={`Envio de ${linha.nome}: ${valor.rotulo}. Abrir folhas da unidade na competência.`}
          className={classeLink}>{conteudo}</Link>
      );
    }
    if (etapa === "aprovacao" && has("frequencia.aprovar")) {
      const status = linha.folhasCorrecao > 0 ? "correcoes"
        : linha.folhasAguardandoAnalise > 0 ? "pendentes"
        : linha.folhasAprovadas > 0 ? "aprovada" : "todas";
      return (
        <Link to="/aprovacoes"
          search={{
            competencia: competencia!.id, status, unidade: linha.unidadeId, tipo: "todos",
            q: "", de: "", ate: "", pagina: 1, visao: "tabela",
          }}
          aria-label={`Aprovação de ${linha.nome}: ${valor.rotulo}. Abrir aprovações da unidade filtradas.`}
          className={classeLink}>{conteudo}</Link>
      );
    }
    if (etapa === "piso" && has("piso.visualizar")) {
      const status = linha.pisoPendentes > 0 ? "pendente"
        : linha.pisoDivergentes > 0 ? "divergente" : "todos";
      return (
        <Link to="/piso-enfermagem"
          search={{ competencia: competenciaPiso, unidade: linha.unidadeId, status, aba: "profissionais" }}
          aria-label={`Piso de ${linha.nome}: ${valor.rotulo}. Abrir profissionais do Piso da unidade filtrados.`}
          className={classeLink}>{conteudo}</Link>
      );
    }
    return <CelulaEtapa etapa={valor} />;
  };

  const cabecalhoUnidade = (linha: LinhaPainelPrazos) => (
    <div className="min-w-0">
      <p className="truncate font-medium">{linha.sigla ? `${linha.sigla} — ${linha.nome}` : linha.nome}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {linha.folhas} folha(s) oficial(is)
        {linha.pendenciasAbertas !== null && linha.pendenciasAbertas > 0
          ? ` · ${linha.pendenciasAbertas} pendência(s) aberta(s) na competência`
          : ""}
      </p>
    </div>
  );

  return (
    <section
      className="space-y-4 rounded-3xl border border-primary/15 bg-card p-4 shadow-md md:p-6"
      aria-label="Painel de prazos do mês por unidade"
      aria-busy={habilitado && (painelQuery.isPending || painelQuery.isFetching)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <CalendarClock className="h-5 w-5" />
            </span>
            Painel de prazos do mês
          </h2>
          <p className="text-sm text-muted-foreground">
            {competencia
              ? `Competência ${competencia.label} · semáforo por unidade: envio, aprovação${podePiso ? " e Piso" : ""}`
              : "Nenhuma competência ativa disponível"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => painelQuery.refetch()}
          disabled={!habilitado || painelQuery.isFetching} aria-label="Atualizar painel de prazos">
          <RefreshCw className={`mr-2 h-4 w-4 ${painelQuery.isFetching ? "animate-spin" : ""} motion-reduce:animate-none`} />
          Atualizar
        </Button>
      </div>

      {painelQuery.isPending && habilitado ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Conferindo prazos e folhas por unidade...
        </p>
      ) : painelQuery.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Não foi possível conferir o painel de prazos agora. Nenhum indicador parcial será apresentado.
        </p>
      ) : !dados ? (
        <p className="text-sm text-muted-foreground">Sem competência disponível no seu escopo de acesso.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border px-3 py-1.5">
              Envio até <strong>{fmtData(dados.prazoEnvio)}</strong>
              {dados.prazoEnvio ? ` · ${contagemEnvio.texto}` : ""}
            </span>
            <span className="rounded-full border px-3 py-1.5">
              Análise/aprovação até <strong>{fmtData(dados.prazoAnalise)}</strong>
              {dados.prazoAnalise ? ` · ${contagemAnalise.texto}` : ""}
            </span>
            {podePiso && (
              <span className="rounded-full border px-3 py-1.5">
                Piso: sem prazo cadastrado no sistema · progresso de {competenciaPiso}
              </span>
            )}
          </div>

          <div className={`grid grid-cols-2 gap-3 ${podePiso ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            {[
              { rotulo: "Unidades na competência", valor: total },
              { rotulo: "Envio concluído", valor: `${envioOk}/${total}` },
              { rotulo: "Aprovação concluída", valor: `${aprovacaoOk}/${total}` },
              ...(podePiso ? [{ rotulo: "Piso consolidado", valor: `${pisoOk}/${total}` }] : []),
            ].map((item) => (
              <div key={item.rotulo} className="rounded-2xl border border-border/70 bg-muted/20 p-3">
                <p className="text-2xl font-bold leading-none tabular-nums">{item.valor}</p>
                <p className="mt-1 text-xs font-medium text-muted-foreground">{item.rotulo}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar unidade..."
                aria-label="Buscar unidade no painel de prazos"
                className="min-h-[44px] pl-9"
              />
            </div>
            <Select value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
              <SelectTrigger className="min-h-[44px] sm:w-52" aria-label="Filtrar unidades do painel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as unidades</SelectItem>
                <SelectItem value="atencao">Precisam de atenção</SelectItem>
                <SelectItem value="concluidas">Concluídas</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {linhasFiltradas.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma unidade neste filtro{busca ? ` para “${busca}”` : ""}.
            </p>
          ) : (
            <>
              {/* Celular: um cartão por unidade */}
              <div className="space-y-3 md:hidden">
                {linhasFiltradas.map((linha) => (
                  <article key={linha.unidadeId} className="space-y-2 rounded-2xl border p-3">
                    {cabecalhoUnidade(linha)}
                    {celula(linha, "envio")}
                    {celula(linha, "aprovacao")}
                    {podePiso && celula(linha, "piso")}
                  </article>
                ))}
              </div>
              {/* Tablet e PC: tabela */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] border-separate border-spacing-y-2 text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-2 py-1 font-semibold">Unidade</th>
                      <th scope="col" className="px-2 py-1 font-semibold">Envio</th>
                      <th scope="col" className="px-2 py-1 font-semibold">Aprovação</th>
                      {podePiso && <th scope="col" className="px-2 py-1 font-semibold">Piso</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {linhasFiltradas.map((linha) => (
                      <tr key={linha.unidadeId} className="align-top">
                        <td className="w-[24%] px-2 py-1">{cabecalhoUnidade(linha)}</td>
                        <td className="px-2 py-1">{celula(linha, "envio")}</td>
                        <td className="px-2 py-1">{celula(linha, "aprovacao")}</td>
                        {podePiso && <td className="px-2 py-1">{celula(linha, "piso")}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <p className="text-xs leading-5 text-muted-foreground">
            {painelQuery.dataUpdatedAt > 0 && (
              <>Atualizado às {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(painelQuery.dataUpdatedAt)} · </>
            )}
            Folha Geral prevalece sobre folhas de setor; setor é opcional e não é cobrado à parte.
            {podePiso && dados.pisoSemUnidade > 0
              ? ` ${dados.pisoSemUnidade} elegível(is) do Piso sem unidade vinculada não foram atribuídos a nenhuma unidade.`
              : ""}
            {podePiso && dados.pisoForaCompetencia > 0
              ? ` ${dados.pisoForaCompetencia} elegível(is) do Piso estão em unidades fora desta competência e não entram nas linhas acima.`
              : ""}
          </p>
        </>
      )}
    </section>
  );
}
