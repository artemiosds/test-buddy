export type StatusCompetencia = "aberta" | "em_processamento" | "encerrada" | "arquivada";

const TRANSICOES_PERMITIDAS: Record<StatusCompetencia, readonly StatusCompetencia[]> = {
  aberta: ["em_processamento", "encerrada"],
  em_processamento: ["aberta", "encerrada"],
  encerrada: ["aberta", "arquivada"],
  arquivada: ["aberta"],
};

/** Rejects no-op and unsupported lifecycle transitions before any write is performed. */
export function transicaoCompetenciaPermitida(
  atual: StatusCompetencia,
  destino: StatusCompetencia,
): boolean {
  return TRANSICOES_PERMITIDAS[atual].includes(destino);
}
