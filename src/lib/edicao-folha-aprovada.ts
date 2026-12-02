/** Edição administrativa de dados: não equivale a permissão de aprovação/reabertura. */
export function masterPodeEditarAprovada(isMaster: boolean, perfil?: string | null): boolean {
  return isMaster && perfil === "MASTER";
}
export function statusAprovado(status: unknown): boolean {
  return ["aprovada", "aprovadas"].includes(String(status ?? "").toLowerCase());
}
export function statusArquivado(status: unknown): boolean {
  return String(status ?? "").toLowerCase() === "arquivada";
}
export function linhaAprovadaEditavel(master: boolean, temRegistro: boolean, statusLinha: unknown, statusFolha: unknown, ...outrosStatus: unknown[]): boolean {
  return master && temRegistro && statusAprovado(statusFolha) && ![statusLinha, ...outrosStatus].some(statusArquivado);
}
