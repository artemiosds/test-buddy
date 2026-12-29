export type StatusDecisaoConjunto = "em_analise" | "aprovada" | "rejeitada" | "devolvida";

export type FolhaAprovacaoConjunto = {
  id: string;
  tipo: string;
  status: string;
  setor_id: string | null;
  competencia_unidade_id: string | null;
};

/**
 * Valida o conjunto consolidado antes de qualquer efeito colateral.
 * A folha Geral é obrigatória e todas as folhas precisam estar no mesmo
 * escopo e no mesmo estado de tramitação.
 */
export function validarConjuntoAprovacao(
  rows: readonly FolhaAprovacaoConjunto[],
  target: string,
  expectedIds?: readonly string[],
): { base: FolhaAprovacaoConjunto; statusAnterior: string; ids: string[] } {
  if (!["em_analise", "aprovada", "rejeitada", "devolvida"].includes(target)) {
    throw new Error("Ação não permitida para um envio consolidado.");
  }
  if (!rows.length) throw new Error("O conjunto de folhas está vazio.");

  const base = rows[0];
  if (!base.competencia_unidade_id) {
    throw new Error("O conjunto não possui vínculo de unidade e competência.");
  }
  if (rows.some(row =>
    row.tipo !== base.tipo ||
    row.competencia_unidade_id !== base.competencia_unidade_id
  )) {
    throw new Error("O conjunto contém folhas de unidades, competências ou tipos diferentes.");
  }

  const gerais = rows.filter(row => !row.setor_id);
  if (gerais.length !== 1) {
    throw new Error("Conjunto inválido: deve existir uma única folha geral da unidade.");
  }

  const setores = rows.map(row => row.setor_id).filter((id): id is string => !!id);
  if (new Set(setores).size !== setores.length) {
    throw new Error("O conjunto contém mais de uma folha para o mesmo setor.");
  }

  if (expectedIds) {
    const atuais = new Set(rows.map(row => row.id));
    const esperados = new Set(expectedIds);
    if (atuais.size !== esperados.size || [...esperados].some(id => !atuais.has(id))) {
      throw new Error("O conjunto não contém todas as folhas ativas da submissão da unidade.");
    }
  }

  const estados = new Set(rows.map(row => row.status));
  if (estados.size !== 1) {
    throw new Error("As folhas do conjunto estão em situações diferentes. Atualize a lista antes de decidir.");
  }
  const statusAnterior = base.status;

  if (target === "em_analise" && statusAnterior !== "enviada") {
    throw new Error("Somente folhas enviadas podem ser colocadas em análise.");
  }
  if (target !== "em_analise" && !["enviada", "em_analise"].includes(statusAnterior)) {
    throw new Error("O conjunto não está mais pendente de decisão.");
  }

  return { base, statusAnterior, ids: rows.map(row => row.id) };
}
