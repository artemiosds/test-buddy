export type LinhaResumoInput = {
  status_linha?: string | null;
  status?: string | null;
  excecao?: boolean;
};

export type ResumoLinhasAnalise = {
  total: number;
  pendentes: number;
  aprovadas: number;
  rejeitadas: number;
  excecoes: number;
};

/**
 * Contagens informativas da conferência individual.
 * Mantém o mesmo critério da listagem: apenas aprovada/rejeitada saem de pendentes.
 */
export function resumirLinhasAnalise(
  linhas: readonly LinhaResumoInput[],
): ResumoLinhasAnalise {
  return linhas.reduce<ResumoLinhasAnalise>(
    (resumo, linha) => {
      const status = linha.status_linha ?? linha.status ?? "pendente";
      resumo.total += 1;
      if (status === "aprovada") resumo.aprovadas += 1;
      else if (status === "rejeitada") resumo.rejeitadas += 1;
      else resumo.pendentes += 1;
      if (linha.excecao) resumo.excecoes += 1;
      return resumo;
    },
    { total: 0, pendentes: 0, aprovadas: 0, rejeitadas: 0, excecoes: 0 },
  );
}
