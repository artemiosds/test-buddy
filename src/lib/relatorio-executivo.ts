/**
 * Indicadores do Relatório Executivo — cálculo puro e testável.
 *
 * Taxa de aprovação real: folhas aprovadas ÷ total de folhas da
 * competência (cobertura da consolidação oficial). Antes a tela dividia
 * linhas aprovadas por linhas aprovadas — sempre 100%.
 */
export function taxaAprovacaoFolhas(
  aprovadas: number | null | undefined,
  totalFolhas: number | null | undefined,
): number | null {
  if (aprovadas == null || totalFolhas == null || totalFolhas <= 0) return null;
  return (aprovadas / totalFolhas) * 100;
}

export type PendenciaSla = {
  status: string;
  prioridade?: string | null;
  aberta_em: string;
  resolvida_em?: string | null;
  prazo?: string | null;
  categoria: string;
};

export type ResumoSla = {
  total: number;
  abertas: number;
  resolvidas: number;
  atrasadas: number;
  noPrazo: number;
  /** Tempo médio de resolução, em horas. */
  tmr: number;
  porCategoria: { name: string; value: number }[];
};

function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 36e5;
}

/** SLA sobre TODAS as pendências do escopo (quem chama pagina a leitura). */
export function resumirSlaPendencias(
  rows: readonly PendenciaSla[],
  agora: Date = new Date(),
): ResumoSla {
  let abertas = 0;
  let resolvidas = 0;
  let atrasadas = 0;
  let noPrazo = 0;
  let somaHoras = 0;
  let somaN = 0;
  const porCategoria = new Map<string, number>();
  for (const p of rows) {
    porCategoria.set(p.categoria, (porCategoria.get(p.categoria) ?? 0) + 1);
    if (p.status === "resolvida") {
      resolvidas++;
      if (p.resolvida_em) {
        somaHoras += hoursBetween(p.aberta_em, p.resolvida_em);
        somaN++;
      }
      if (p.prazo && p.resolvida_em && new Date(p.resolvida_em) > new Date(p.prazo)) {
        atrasadas++;
      } else if (p.prazo) {
        noPrazo++;
      }
    } else if (p.status !== "cancelada") {
      abertas++;
      if (p.prazo && new Date(p.prazo) < agora) atrasadas++;
    }
  }
  return {
    total: rows.length,
    abertas,
    resolvidas,
    atrasadas,
    noPrazo,
    tmr: somaN ? somaHoras / somaN : 0,
    porCategoria: Array.from(porCategoria.entries()).map(([k, v]) => ({
      name: k,
      value: v,
    })),
  };
}
