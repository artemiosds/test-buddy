import { createFileRoute, Link, Outlet, retainSearchParams, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { RelatoriosTabs } from "@/components/relatorios-tabs";
import { PageHeader } from "@/components/shared/PageHeader";
import { useCurrentUser } from "@/hooks/use-permissions";
import { useCompetenciasLookup } from "@/hooks/use-lookups";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { formatCompetencia } from "@/lib/formatters";
import { FilterBar } from "@/components/shared/FilterBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PermissionGate } from "@/components/permission-gate";

const relatoriosSearchSchema = z.object({
  competencia: z.string().optional().catch(undefined),
  unidade: z.string().optional().catch(undefined),
});
type RelatoriosSearch = z.infer<typeof relatoriosSearchSchema>;

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais")({
  validateSearch: relatoriosSearchSchema,
  search: { middlewares: [retainSearchParams(["competencia", "unidade"])] },
  component: RelatoriosGerenciaisLayout,
});

function RelatoriosGerenciaisLayout() {
  // Trava de leitura igual ao menu (relatorio.visualizar ou
  // relatorio.exportar): hub, cadastrais e consultas só montam com a
  // permissão. Abas sensíveis (Piso/Salários) têm trava própria mais
  // restrita dentro do layout.
  return (
    <PermissionGate
      anyOf={["relatorio.visualizar", "relatorio.exportar"]}
      fallback={
        <div className="p-6">
          <h1 className="text-xl font-semibold mb-2">Acesso negado</h1>
          <p className="text-muted-foreground">
            Você não tem permissão para visualizar relatórios gerenciais.
          </p>
        </div>
      }
    >
      <RelatoriosGerenciaisConteudo />
    </PermissionGate>
  );
}

function RelatoriosGerenciaisConteudo() {
  const { data: user } = useCurrentUser();
  const isMaster = !!user?.is_master;
  const search = Route.useSearch() as RelatoriosSearch;
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: competencias } = useCompetenciasLookup();
  const unidadeScope = useUnitScope();

  const competenciaLabel = search.competencia
    ? (() => {
        const item = competencias?.find((c) => c.id === search.competencia);
        return item ? formatCompetencia(item.mes, item.ano, "num") : "Competência selecionada";
      })()
    : "Não selecionada";
  const unidadeLabel = search.unidade
    ? unidadeScope.unidadesList.find((u) => u.id === search.unidade)?.nome ?? "Unidade selecionada"
    : "Todas as unidades permitidas";
  const patchContext = (patch: Partial<RelatoriosSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  return (
    <div className="space-y-4 p-4">
      <PageHeader
        title={isMaster ? "Relatórios Gerenciais da Secretaria" : "Relatórios Gerenciais da Unidade"}
        description={
          isMaster
            ? "Consultas sobre cadastros atuais da secretaria — não dependem de competência."
            : "Consultas sobre cadastros atuais da unidade — não dependem de competência."
        }
      />
      <section className="space-y-3 rounded-xl border bg-card p-3" aria-label="Filtros compartilhados dos relatórios gerenciais">
        <div>
          <h2 className="text-sm font-semibold">Contexto compartilhado</h2>
          <p className="text-xs text-muted-foreground">
            A unidade filtra os relatórios cadastrais. A competência é referência dos dados de frequência no Dashboard RH; os relatórios cadastrais continuam refletindo o cadastro atual.
          </p>
        </div>
        <FilterBar>
          <FilterBar.Field label="Unidade">
            <Select
              value={search.unidade || "__all__"}
              onValueChange={(value) => patchContext({ unidade: value === "__all__" ? undefined : value })}
            >
              <SelectTrigger><SelectValue placeholder="Todas as unidades" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todas as unidades permitidas</SelectItem>
                {unidadeScope.unidadesList
                  .filter((u) => unidadeScope.unidadesPermitidas.includes(u.id))
                  .map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.sigla ? `${u.sigla} — ${u.nome}` : u.nome}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </FilterBar.Field>
          <FilterBar.Field label="Competência de frequência (referência)">
            <Select
              value={search.competencia || "__none__"}
              onValueChange={(value) => patchContext({ competencia: value === "__none__" ? undefined : value })}
            >
              <SelectTrigger><SelectValue placeholder="Não selecionada" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Não selecionada</SelectItem>
                {(competencias ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{formatCompetencia(c.mes, c.ano, "num")}</SelectItem>)}
              </SelectContent>
            </Select>
          </FilterBar.Field>
        </FilterBar>
        {(search.unidade || search.competencia) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <p className="text-xs text-muted-foreground">
              Unidade: {unidadeLabel} · Competência de frequência: {competenciaLabel}
            </p>
            <Link
              to="/gestao-rh"
              search={{ competencia: search.competencia, unidade: search.unidade }}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Voltar ao Dashboard RH
            </Link>
          </div>
        )}
      </section>
      <RelatoriosTabs />
      <Outlet />
    </div>
  );
}
