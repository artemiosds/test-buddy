import { Route as RelatoriosGerenciaisRoute } from "@/routes/_authenticated/relatorios-gerenciais";
import { useCompetenciasLookup } from "@/hooks/use-lookups";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { formatCompetencia } from "@/lib/formatters";

export function useRelatoriosGerenciaisContexto() {
  const search = RelatoriosGerenciaisRoute.useSearch();
  const { data: competencias } = useCompetenciasLookup();
  const unidadeScope = useUnitScope();

  const unidadeSolicitadaId = search.unidade || null;
  const unidadePermitida = !!unidadeSolicitadaId &&
    unidadeScope.unidadesPermitidas.includes(unidadeSolicitadaId);
  const unidadeId = unidadeSolicitadaId
    ? unidadeScope.isLoading
      ? unidadeSolicitadaId
      : unidadePermitida
        ? unidadeSolicitadaId
        : null
    : null;
  const competenciaId = search.competencia || null;
  const unidadeLabel = unidadeSolicitadaId
    ? unidadeScope.isLoading
      ? "Unidade selecionada"
      : unidadePermitida
        ? unidadeScope.unidadesList.find((item) => item.id === unidadeSolicitadaId)?.nome ?? "Unidade selecionada"
        : "Unidade fora do escopo permitido"
    : "Todas as unidades permitidas";
  const competenciaLabel = competenciaId
    ? (() => {
        const item = competencias?.find((c) => c.id === competenciaId);
        return item ? formatCompetencia(item.mes, item.ano, "num") : "Competência selecionada";
      })()
    : "Não selecionada";

  return {
    search,
    unidadeId,
    competenciaId,
    unidadeLabel,
    competenciaLabel,
    competenciaFiltroLabel: `Competência de frequência (referência): ${competenciaLabel}`,
    arquivoContexto: `${unidadeId ? `unidade-${unidadeId}` : "todas-unidades"}-${competenciaId ? `ref-${competenciaId}` : "sem-competencia"}`,
  };
}
