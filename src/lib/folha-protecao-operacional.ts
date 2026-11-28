/** Valida a lista explícita de setores pendentes que o usuário confirmou.
 * Uma mudança de escopo ou estado entre o modal e a requisição exige nova confirmação. */
export function validarEnvioColetivo(confirmados: readonly string[] | undefined, pendentes: readonly string[]) {
  if (!confirmados || !confirmados.length) throw new Error("Confirme explicitamente o envio coletivo dos setores pendentes.");
  const a = [...new Set(confirmados)].sort();
  const b = [...new Set(pendentes)].sort();
  if (a.length !== b.length || a.some((id, i) => id !== b[i])) {
    throw new Error("A situação dos setores mudou. Atualize a folha e confirme novamente o envio.");
  }
}
export function folhaFinal(status: unknown): boolean {
  return ["aprovada", "aprovadas", "arquivada"].includes(String(status ?? "").toLowerCase());
}
export const MSG_FOLHA_FINAL = "Esta folha foi aprovada ou arquivada por outro usuário e não aceita mais edições.";
