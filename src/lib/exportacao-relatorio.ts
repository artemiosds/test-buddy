/**
 * Exportação de relatórios — permissão própria e aviso página × total.
 *
 * Visualizar não é exportar: toda exportação (CSV/XLSX/PDF/DOCX) exige
 * `relatorio.exportar` (ou MASTER), mesma trava do botão ABNT. E quando a
 * exportação leva só a página/carregado atual, o usuário é avisado com
 * os dois números — nunca um arquivo parcial com cara de completo.
 */
export const PERMISSAO_EXPORTAR_RELATORIO = "relatorio.exportar";

export function podeExportarRelatorio(quem: {
  isMaster?: boolean | null;
  has?: (codigo: string) => boolean;
}): boolean {
  return !!quem.isMaster || !!quem.has?.(PERMISSAO_EXPORTAR_RELATORIO);
}

export const MSG_SEM_PERMISSAO_EXPORTAR =
  "Você não tem permissão para exportar relatórios (relatorio.exportar).";

/**
 * Aviso quando o exportado é parcial (página atual / registros
 * carregados) frente ao total do filtro. `null` quando está completo
 * ou quando o total não é conhecido.
 */
export function avisoExportacaoParcial(args: {
  exportados: number;
  total?: number | null;
  rotuloParcial?: string;
}): string | null {
  const { exportados, total } = args;
  if (total == null || !Number.isFinite(total)) return null;
  if (exportados >= total) return null;
  const rotulo = args.rotuloParcial ?? "nesta página";
  return `A exportação leva só os ${exportados} registro(s) ${rotulo}, de ${total} no total do filtro.`;
}
