export type LinhaAprovacaoMetadata = {
  status_linha?: string | null;
  analisado_em?: string | null;
  analisado_por?: string | null;
  aprovada_em?: string | null;
  aprovada_por?: string | null;
};

export type ReconciliacaoAprovacaoLinhas = {
  status: string;
  dataAprovacao: string | null;
  aprovadoPor: string | null;
};

/**
 * Mantém o cabeçalho alinhado quando todas as linhas já foram aprovadas.
 * A data/autor vêm do carimbo mais recente da própria linha; nunca inventa
 * metadados quando o histórico não os contém.
 */
export function reconciliarAprovacaoPorLinhas(args: {
  statusAtual: string;
  emRetificacao: boolean;
  evento: string;
  dataAprovacaoAtual: string | null;
  aprovadoPorAtual: string | null;
  linhas: readonly LinhaAprovacaoMetadata[];
}): ReconciliacaoAprovacaoLinhas {
  const atual = {
    status: args.statusAtual,
    dataAprovacao: args.dataAprovacaoAtual,
    aprovadoPor: args.aprovadoPorAtual,
  };

  const todasAprovadas =
    args.linhas.length > 0 &&
    args.linhas.every((linha) => linha.status_linha === "aprovada");

  if (!todasAprovadas || (args.emRetificacao && args.evento !== "FOLHA_APROVADA")) {
    return atual;
  }

  const ultimaDecisao = [...args.linhas].sort((a, b) => {
    const dataA = a.aprovada_em ?? a.analisado_em;
    const dataB = b.aprovada_em ?? b.analisado_em;
    const tempoA = dataA ? Date.parse(dataA) : Number.NEGATIVE_INFINITY;
    const tempoB = dataB ? Date.parse(dataB) : Number.NEGATIVE_INFINITY;
    return tempoB - tempoA;
  })[0];

  return {
    status: "aprovada",
    dataAprovacao:
      args.dataAprovacaoAtual ??
      ultimaDecisao?.aprovada_em ??
      ultimaDecisao?.analisado_em ??
      null,
    aprovadoPor:
      args.aprovadoPorAtual ??
      ultimaDecisao?.aprovada_por ??
      ultimaDecisao?.analisado_por ??
      null,
  };
}
