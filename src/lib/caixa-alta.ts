/**
 * Padronização em caixa alta (decisão do Artemio, 28/12/2026).
 * Nome, unidade, setor e cargo/função são exibidos e exportados em
 * CAIXA ALTA, e gravados assim ao salvar (gatilho no banco).
 * Registros existentes não são reescritos em massa: a exibição
 * padroniza e o próximo salvamento grava já padronizado.
 */
export function caixaAlta(v: string | null | undefined): string {
  return (v ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
}

export function caixaAltaOuNull(v: string | null | undefined): string | null {
  const s = caixaAlta(v);
  return s || null;
}
