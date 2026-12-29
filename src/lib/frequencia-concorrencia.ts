/**
 * Validação otimista de versões para impedir que um formulário desatualizado
 * sobrescreva silenciosamente uma linha que mudou em outra sessão.
 */
export function versaoDesatualizada(
  versaoBanco: string | null | undefined,
  versaoCliente: string | null | undefined,
): boolean {
  if (!versaoBanco) return false;
  return !versaoCliente || versaoBanco !== versaoCliente;
}

/** A versão muda após persistência, mas não deve marcar o conteúdo como alterado. */
export function serializarPayloadSemVersao(payload: Record<string, unknown>): string {
  const conteudo = { ...payload };
  delete conteudo.updated_at;
  return JSON.stringify(conteudo);
}
