/** Compact mode changes spacing only; the validation band and signatures remain reserved. */
export function frequencyPrintLayout(compact: boolean, hasSignatures: boolean) {
  return {
    efetivosRowMin: compact ? 10 : 12,
    efetivosBottom: compact && !hasSignatures ? 44 : 74,
    contratadosBottom: compact && !hasSignatures ? 40 : 65,
    contratadosFont: compact ? 7 : 7.5,
    contratadosPadding: compact ? 0.8 : 1.2,
  };
}

/** Candidate auto-fit is limited to small groups; PDF generators still measure the actual content. */
export const MAX_PROFISSIONAIS_AJUSTE_A4 = 18;

export function frequencyPrintAutoFit(professionalCount: number) {
  const eligible =
    Number.isInteger(professionalCount) &&
    professionalCount > 0 &&
    professionalCount <= MAX_PROFISSIONAIS_AJUSTE_A4;

  return {
    eligible,
    efetivosRowMin: 4,
    efetivosBottom: 66,
    efetivosFontSize: 5,
    contratadosFont: 5.8,
    contratadosPadding: 0.45,
  };
}
