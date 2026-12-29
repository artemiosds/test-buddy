const STATUS_PENDENTES = new Set(["enviada", "em_analise"]);
const STATUS_COM_PENDENCIAS = new Set(["com_pendencias", "devolvida"]);
const STATUS_CORRECOES = new Set(["com_pendencias", "devolvida", "rejeitada"]);
const STATUS_APROVADAS = new Set(["aprovada", "aprovado", "aprovadas"]);

/** Mantém o filtro da lista e os contadores com a mesma regra, incluindo estados legados. */
export function correspondeStatusAprovacao(status: unknown, filtro: string): boolean {
  const atual = String(status ?? "").trim().toLowerCase();
  const selecionado = String(filtro ?? "todas").trim().toLowerCase();

  if (selecionado === "todas") return true;
  if (selecionado === "pendentes") return STATUS_PENDENTES.has(atual);
  if (selecionado === "com_pendencias") return STATUS_COM_PENDENCIAS.has(atual);
  if (selecionado === "correcoes") return STATUS_CORRECOES.has(atual);
  if (selecionado === "aprovada") return STATUS_APROVADAS.has(atual);
  return atual === selecionado;
}
