import type { FreqRow } from "@/components/aprovacoes/tipos";

type LinhaBuscaAprovacao = Pick<
  FreqRow,
  "id" | "tipo" | "competencia_unidades" | "setores" | "grupo_ids"
>;

function normalizarTextoBusca(valor: string): string {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Verifica unidade, vínculo e setores de origem de uma folha.
 * Folhas consolidadas precisam consultar todos os setores que formam o grupo,
 * pois a linha agregada não possui um único setor associado.
 */
export function correspondeBuscaAprovacao(
  row: LinhaBuscaAprovacao,
  termo: string,
  setoresPorFolha: ReadonlyMap<string, string>,
  profissionalEncontrado = false,
): boolean {
  const busca = normalizarTextoBusca(termo.trim());
  if (!busca) return true;
  if (profissionalEncontrado) return true;

  const idsOrigem = row.grupo_ids?.length ? row.grupo_ids : [row.id];
  const setoresDoGrupo = idsOrigem
    .map((id) => setoresPorFolha.get(id) ?? "")
    .filter(Boolean)
    .join(" ");
  const texto = [
    row.competencia_unidades?.unidades?.nome ?? "",
    row.setores?.nome ?? "",
    setoresDoGrupo,
    row.tipo,
  ].join(" ");

  return normalizarTextoBusca(texto).includes(busca);
}
