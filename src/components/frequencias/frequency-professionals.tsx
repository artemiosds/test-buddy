import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { UnidadeFilter, StatusBadge } from "@/components/shared";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ALL_UNITS } from "@/lib/unidade-escopo";
import { Search, X } from "lucide-react";
import { frequencyTabSearch, frequencyWorkspaceSearchSchema } from "@/lib/frequency-workspace";
import { FrequencyWorkspaceNav } from "./frequency-workspace-nav";
import { FrequencyProfessionalDossier } from "./frequency-professional-dossier";

/** Paginated consultation only: never creates a frequency line when opening a professional. */
const PAGE_SIZE = 25;

export function FrequencyProfessionals({ contextManaged = false, showWorkspaceNav = true }: {
  contextManaged?: boolean;
  showWorkspaceNav?: boolean;
} = {}) {
  const search = frequencyWorkspaceSearchSchema.parse(useSearch({ strict: false }));
  const { data: user } = useCurrentUser();
  const { has } = usePermissions();
  const scope = useUnitScope();
  const { data: active } = useCompetenciaAtiva();
  const [unidadeId, setUnidadeId] = useState(search.unidadeId ?? "");
  const [competenciaId, setCompetenciaId] = useState(search.competenciaId ?? "");
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [selectedProfessional, setSelectedProfessional] = useState<any | null>(null);
  const setorIds = search.unidadeId === unidadeId ? (search.setores ?? (search.setorId ? [search.setorId] : [])) : [];
  const permitted = has("frequencia.visualizar") && has("profissional.visualizar");
  // O escopo central é a única fonte de autorização de unidade. A opção
  // "Todas as Unidades" só é válida para perfis com abrangência global.
  const allowedUnit = unidadeId === ALL_UNITS
    ? scope.isGlobal
    : !!unidadeId && (scope.isGlobal || scope.unidadesPermitidas.includes(unidadeId));
  useEffect(() => { if (!unidadeId && scope.unidadePadraoId) setUnidadeId(scope.unidadePadraoId); }, [unidadeId, scope.unidadePadraoId]);
  useEffect(() => { if (!competenciaId && active?.id) setCompetenciaId(active.id); }, [competenciaId, active?.id]);
  useEffect(() => { const timer = setTimeout(() => { setTerm(text.replace(/[^\p{L}\p{N}\s-]/gu, "").trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [text]);

  const competencias = useQuery({
    queryKey: ["comps-consulta-frequencia", user?.id], enabled: !!user && permitted && !contextManaged, staleTime: 300_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("competencias").select("id, ano, mes").is("deleted_at", null).order("ano", { ascending: false }).order("mes", { ascending: false });
      if (error) throw error; return data ?? [];
    },
  });
  const professionals = useQuery({
    queryKey: ["consulta-profissionais-frequencia", user?.id, scope.isGlobal, scope.unidadesPermitidas, unidadeId, setorIds, term, page],
    enabled: !!user && permitted && !scope.isLoading && allowedUnit, staleTime: 30_000,
    queryFn: async () => {
      // Usa os mesmos vínculos explícitos por chave estrangeira da listagem
      // principal de Profissionais, evitando inferência ambígua do PostgREST.
      let query = supabase.from("profissionais").select(`
        id, nome_completo, matricula, status, unidade_id, setor_id,
        cargos:cargo_id(nome),
        funcoes:funcao_id(nome),
        setores:setor_id(nome),
        unidades:unidade_id(nome),
        vinculos:vinculo_id(nome, natureza)
      `, { count: "exact" }).is("deleted_at", null);
      if (unidadeId !== ALL_UNITS) query = query.eq("unidade_id", unidadeId);
      if (setorIds.length) query = query.in("setor_id", setorIds);
      if (term) query = query.or(`nome_completo.ilike.%${term}%,matricula.ilike.%${term}%,cpf.ilike.%${term}%`);
      const { data, count, error } = await query.order("nome_completo").order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      if (error) throw error; return { rows: data ?? [], count: count ?? 0 };
    },
  });
  const ids = professionals.data?.rows.map(row => row.id) ?? [];
  const statuses = useQuery({
    queryKey: ["consulta-status-frequencia", user?.id, competenciaId, unidadeId, setorIds, ids],
    enabled: !!user && permitted && !scope.isLoading && allowedUnit && !!competenciaId && ids.length > 0, staleTime: 30_000,
    queryFn: async () => {
      // A competência da folha é resolvida pela FK real competencia_unidade_id,
      // seguindo o mesmo padrão de joins já usado nos relatórios e aprovações.
      let efetivosQuery = supabase.from("frequencia_profissional").select(`
        profissional_id, status_linha,
        frequencias!inner(
          setor_id, deleted_at,
          competencia_unidades:competencia_unidade_id!inner(
            competencia_id, unidade_id, deleted_at
          )
        )
      `).in("profissional_id", ids).is("deleted_at", null).is("frequencias.deleted_at", null).is("frequencias.competencia_unidades.deleted_at", null).eq("frequencias.competencia_unidades.competencia_id", competenciaId);
      let contratadosQuery = supabase.from("frequencias_contratados").select("profissional_id, status").in("profissional_id", ids).eq("competencia_id", competenciaId).is("deleted_at", null);
      if (unidadeId !== ALL_UNITS) {
        efetivosQuery = efetivosQuery.eq("frequencias.competencia_unidades.unidade_id", unidadeId);
        contratadosQuery = contratadosQuery.eq("unidade_id", unidadeId);
      }
      if (setorIds.length) efetivosQuery = efetivosQuery.in("frequencias.setor_id", setorIds);
      const [efetivos, contratados] = await Promise.all([
        efetivosQuery, contratadosQuery,
      ]);
      if (efetivos.error) throw efetivos.error; if (contratados.error) throw contratados.error;
      const map = new Map<string, string[]>();
      for (const row of efetivos.data ?? []) map.set(row.profissional_id, [...(map.get(row.profissional_id) ?? []), row.status_linha ?? "pendente"]);
      for (const row of contratados.data ?? []) map.set(row.profissional_id, [...(map.get(row.profissional_id) ?? []), row.status]);
      return map;
    },
  });

  const totalProfessionals = professionals.data?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalProfessionals / PAGE_SIZE));
  const firstResult = totalProfessionals === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastResult = Math.min(page * PAGE_SIZE, totalProfessionals);

  const selectedCompetencia = competencias.data?.find(comp => comp.id === competenciaId);
  const competenciaLabel = selectedCompetencia
    ? `${String(selectedCompetencia.mes).padStart(2, "0")}/${selectedCompetencia.ano}`
    : competenciaId
      ? "Competência definida no contexto atual"
      : "Nenhuma competência selecionada";
  if (!permitted) return <p role="alert" className="p-4 text-sm">Você não possui permissão para consultar profissionais nesta área.</p>;
  return <div className="space-y-5">
    {showWorkspaceNav && <FrequencyWorkspaceNav active="profissionais" competenciaId={competenciaId} unidadeId={unidadeId} setores={search.unidadeId === unidadeId ? search.setores : undefined} />}
    <header className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-muted/25 p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:p-5">
      <div className="min-w-0 space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">Gestão de Frequências · Consulta</p>
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Consultar profissionais</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">Cadastro atual, situação funcional e status dos lançamentos na competência. O histórico completo e os documentos ficam disponíveis no cadastro individual.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <span className="inline-flex min-h-9 items-center rounded-lg border border-border/70 bg-background px-3 text-xs font-semibold tabular-nums text-foreground" aria-live="polite">
          {professionals.isLoading ? "Consultando profissionais…" : totalProfessionals.toLocaleString("pt-BR") + (totalProfessionals === 1 ? " profissional" : " profissionais")}
        </span>
        <span className="inline-flex min-h-9 items-center rounded-lg bg-muted/60 px-3 text-xs font-medium tabular-nums text-muted-foreground">
          Página {page} de {totalPages}
        </span>
      </div>
    </header>
    {setorIds.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm"><span>Filtro aplicado: {setorIds.length} setor(es) da unidade selecionada.</span><Button asChild size="sm" variant="ghost"><Link to="/frequencias" search={frequencyTabSearch("profissionais", { competenciaId, unidadeId })}>Limpar filtro de setor</Link></Button></div>}
    <section aria-label="Filtros da consulta de profissionais" className={`frequency-professionals-filters grid gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4 ${contextManaged ? "md:grid-cols-1" : "md:grid-cols-3"}`}>
      {!contextManaged && <div><label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Competência</label><Select value={competenciaId} onValueChange={setCompetenciaId}><SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger><SelectContent>{competencias.data?.map(comp => <SelectItem key={comp.id} value={comp.id}>{String(comp.mes).padStart(2, "0")}/{comp.ano}</SelectItem>)}</SelectContent></Select></div>}
      {!contextManaged && <div><label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Unidade</label><UnidadeFilter value={unidadeId} onChange={value => { setUnidadeId(value); setPage(1); }} className="w-full" /></div>}
      <div><label htmlFor="frequency-professional-search" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Pesquisar profissional</label><div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input id="frequency-professional-search" type="text" aria-label="Pesquisar profissional por nome, matrícula ou CPF" value={text} onChange={event => { setText(event.target.value); setPage(1); }} placeholder="Nome, matrícula ou CPF" className="h-11 rounded-xl bg-background pl-10 pr-10" />
        {text.length > 0 && <Button type="button" size="icon" variant="ghost" aria-label="Limpar pesquisa" title="Limpar pesquisa" className="absolute right-1.5 top-1/2 h-8 w-8 -translate-y-1/2 rounded-lg text-muted-foreground hover:text-foreground" onClick={() => { setText(""); setPage(1); }}><X className="h-4 w-4" /></Button>}
      </div></div>
    </section>
    {professionals.isError || statuses.isError ? <div role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">
      <p>{professionals.isError && statuses.isError
        ? "Não foi possível carregar a lista de profissionais nem os lançamentos da competência."
        : professionals.isError
          ? "Não foi possível carregar a lista de profissionais."
          : "A lista de profissionais foi carregada, mas não foi possível consultar os lançamentos da competência."}</p>
      <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => {
        if (professionals.isError) void professionals.refetch();
        if (statuses.isError && ids.length > 0 && competenciaId) void statuses.refetch();
      }}>Tentar novamente</Button>
    </div> : null}
    <div className="frequency-professionals-table-wrap hidden rounded-2xl border border-border/70 bg-card shadow-sm md:block" aria-label="Resultados da consulta" aria-busy={professionals.isFetching}>
      <table className="w-full min-w-[860px] text-left text-sm">
        <caption className="sr-only">Profissionais encontrados com situação funcional, lançamentos na competência e acessos de consulta.</caption>
        <thead className="sticky top-0 z-10 border-b border-border/70 bg-muted text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><tr>{["Profissional", "Cargo / Função", "Unidade / Setor", "Vínculo / Situação", "Lançamentos no mês", "Acessos"].map(label => <th key={label} scope="col" className="whitespace-nowrap p-3">{label}</th>)}</tr></thead>
        <tbody>{professionals.isLoading ? <tr><td colSpan={6} className="p-6 text-center">Consultando profissionais...</td></tr> : professionals.data?.rows.map(row => {
          const natureza = `${row.vinculos?.natureza ?? ""} ${row.vinculos?.nome ?? ""}`.toLowerCase();
          const aba = /efetiv|estatut|comission/.test(natureza) && !/terceir/.test(natureza) ? "efetivos" : "contratados";
          return <tr key={row.id} className="border-t border-border/60 align-top transition-colors odd:bg-background even:bg-muted/[0.16] hover:bg-primary/[0.035]"><td className="p-3"><strong className="font-medium">{row.nome_completo}</strong><span className="block text-xs text-muted-foreground">Matrícula {row.matricula ?? "—"}</span></td><td className="p-3">{row.cargos?.nome ?? "—"}<span className="block text-xs text-muted-foreground">{row.funcoes?.nome ?? "—"}</span></td><td className="p-3">{row.unidades?.nome ?? "—"}<span className="block text-xs text-muted-foreground">{row.setores?.nome ?? "Sem setor"}</span></td><td className="p-3">
              <div className="flex flex-col items-start gap-1">
                <span>{row.vinculos?.nome ?? "—"}</span>
                <StatusBadge domain="profissional" value={row.status} />
              </div>
            </td><td className="p-3">{!competenciaId ? "Selecione uma competência" : statuses.isLoading ? "Consultando..." : statuses.isError ? "Indisponível" : [...new Set(statuses.data?.get(row.id) ?? [])].map(status => <span key={status} className="mb-1 block"><StatusBadge domain="frequencia" value={status} /></span>)}{competenciaId && !statuses.isFetching && !statuses.isError && !statuses.data?.has(row.id) && "Sem lançamento"}</td><td className="p-3">
              <div className="frequency-professionals-actions flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => setSelectedProfessional(row)}>Dossiê</Button>
                <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" asChild><Link to="/frequencias" search={frequencyTabSearch(aba, { competenciaId, unidadeId: row.unidade_id ?? undefined, setores: row.setor_id ? [row.setor_id] : [] })}>Abrir folha</Link></Button>
                <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs" asChild><Link to="/profissionais/$id" params={{ id: row.id }}>Cadastro e histórico</Link></Button>
              </div>
            </td></tr>;
        })}</tbody>
      </table>
      </div>
    <div className="grid gap-3 md:hidden" aria-busy={professionals.isFetching}>{professionals.isLoading ? <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">Consultando profissionais…</div> : professionals.data?.rows.map(row => {
      const natureza = `${row.vinculos?.natureza ?? ""} ${row.vinculos?.nome ?? ""}`.toLowerCase();
      const aba = /efetiv|estatut|comission/.test(natureza) && !/terceir/.test(natureza) ? "efetivos" : "contratados";
      const statusRows = [...new Set(statuses.data?.get(row.id) ?? [])];
      return <article key={row.id} className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-colors hover:border-primary/25 sm:p-5">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-semibold leading-snug">{row.nome_completo}</h2><p className="text-xs text-muted-foreground">Matrícula {row.matricula ?? "—"}</p></div><StatusBadge domain="profissional" value={row.status} /></div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><span className="block text-[11px] font-medium uppercase text-muted-foreground">Cargo / Função</span>{row.cargos?.nome ?? "—"}<span className="block text-xs text-muted-foreground">{row.funcoes?.nome ?? "—"}</span></div><div><span className="block text-[11px] font-medium uppercase text-muted-foreground">Vínculo</span>{row.vinculos?.nome ?? "—"}</div><div><span className="block text-[11px] font-medium uppercase text-muted-foreground">Unidade / Setor</span>{row.unidades?.nome ?? "—"}<span className="block text-xs text-muted-foreground">{row.setores?.nome ?? "Sem setor"}</span></div><div><span className="block text-[11px] font-medium uppercase text-muted-foreground">Lançamentos</span>{!competenciaId ? "Selecione competência" : statuses.isLoading ? "Consultando…" : statuses.isError ? "Indisponível" : statusRows.length ? statusRows.map(status => <span key={status} className="mt-1 block"><StatusBadge domain="frequencia" value={status} /></span>) : "Sem lançamento"}</div></div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button className="flex-1" size="sm" variant="outline" onClick={() => setSelectedProfessional(row)}>Dossiê</Button>
          <Button className="flex-1" size="sm" variant="outline" asChild><Link to="/frequencias" search={frequencyTabSearch(aba, { competenciaId, unidadeId: row.unidade_id ?? undefined, setores: row.setor_id ? [row.setor_id] : [] })}>Abrir folha</Link></Button>
          <Button className="flex-1" size="sm" variant="ghost" asChild><Link to="/profissionais/$id" params={{ id: row.id }}>Cadastro e histórico</Link></Button>
        </div>
      </article>;
    })}</div>
    {!professionals.isLoading && !professionals.isError && !professionals.data?.rows.length && (
      <section className="frequency-professionals-empty" role="status" aria-live="polite">
        <span className="frequency-professionals-empty-icon"><Search className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 className="frequency-professionals-empty-title">
            {allowedUnit ? (term ? "Nenhum profissional corresponde à pesquisa." : "Nenhum profissional encontrado.") : "Selecione uma unidade autorizada."}
          </h2>
          <p className="frequency-professionals-empty-description">
            {allowedUnit ? "Revise os termos pesquisados ou os filtros de unidade e setor." : "A consulta respeita as unidades liberadas para o seu perfil."}
          </p>
        </div>
      </section>
    )}
    <div className="frequency-professionals-pagination flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-4" aria-label="Paginação de profissionais">
      <span className="text-xs text-muted-foreground" aria-live="polite">
        {professionals.isLoading ? "Carregando profissionais…" : "Exibindo " + firstResult.toLocaleString("pt-BR") + "–" + lastResult.toLocaleString("pt-BR") + " de " + totalProfessionals.toLocaleString("pt-BR") + " profissionais · Página " + page + " de " + totalPages}
      </span>
      <div className="flex w-full gap-2 sm:w-auto">
        <Button className="h-10 flex-1 sm:flex-none" size="sm" variant="outline" disabled={page <= 1 || professionals.isFetching} onClick={() => setPage(value => value - 1)}>Anterior</Button>
        <Button className="h-10 flex-1 sm:flex-none" size="sm" variant="outline" disabled={page >= totalPages || professionals.isFetching} onClick={() => setPage(value => value + 1)}>Próxima</Button>
      </div>
    </div>
    {selectedProfessional && (
      <FrequencyProfessionalDossier
        professional={selectedProfessional}
        open={!!selectedProfessional}
        onOpenChange={(open) => { if (!open) setSelectedProfessional(null); }}
        competenciaId={competenciaId}
        competenciaLabel={competenciaLabel}
        currentStatuses={statuses.data?.get(selectedProfessional.id) ?? []}
        currentStatusesLoading={statuses.isLoading}
        currentStatusesError={statuses.isError}
        currentStatusesFetching={statuses.isFetching}
        onRetryCurrentStatuses={() => { void statuses.refetch(); }}
      />
    )}
  </div>;
}
