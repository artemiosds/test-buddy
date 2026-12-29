export type PlanoVinculosUnidade = {
  jaAtivas: string[];
  restauradas: string[];
  novas: string[];
};

/**
 * Classifies requested competence-unit links without changing existing active rows.
 * IDs are deduplicated and restore candidates are only considered when not already active.
 */
export function classificarVinculosUnidade(
  solicitadas: string[],
  ativas: string[],
  restauraveis: string[],
): PlanoVinculosUnidade {
  const ids = [...new Set(solicitadas)];
  const ativasSet = new Set(ativas);
  const restauraveisSet = new Set(restauraveis);
  return {
    jaAtivas: ids.filter(id => ativasSet.has(id)),
    restauradas: ids.filter(id => !ativasSet.has(id) && restauraveisSet.has(id)),
    novas: ids.filter(id => !ativasSet.has(id) && !restauraveisSet.has(id)),
  };
}
