/** Edição administrativa de dados: não equivale a permissão de aprovação/reabertura. */
export function masterPodeEditarAprovada(isMaster: boolean, perfil?: string | null): boolean {
  return isMaster && perfil === "MASTER";
}
const normalizarStatusFolha = (status: unknown) => String(status ?? "").trim().toLowerCase();

export function statusAprovado(status: unknown): boolean {
  return ["aprovada", "aprovado", "aprovadas"].includes(normalizarStatusFolha(status));
}
export function statusArquivado(status: unknown): boolean {
  return normalizarStatusFolha(status) === "arquivada";
}
export function linhaAprovadaEditavel(master: boolean, temRegistro: boolean, statusLinha: unknown, statusFolha: unknown, ...outrosStatus: unknown[]): boolean {
  return master && temRegistro && statusAprovado(statusFolha) && ![statusLinha, ...outrosStatus].some(statusArquivado);
}
