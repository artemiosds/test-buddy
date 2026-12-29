/**
 * Comparativo automático com o mês anterior para relatórios (módulo puro,
 * somente leitura). Decisão do Artemio em 28/12/2026: botão "Comparar com
 * mês anterior" dentro de cada relatório, com colunas atual / anterior /
 * diferença / variação % e listas de quem entrou, saiu ou mudou.
 *
 * Regras de honestidade:
 * - Mês anterior ausente (null) NÃO é zero: sem base, não há comparação e
 *   ninguém é presumido como "entrou".
 * - Variação % com anterior zero é indefinida (null), nunca infinita.
 * - Nada aqui busca dado: quem chama já aplicou permissão e escopo de
 *   unidade nas duas competências, com a mesma trava do relatório.
 */

export type ComparacaoValor = {
  atual: number;
  anterior: number | null;
  diferenca: number | null;
  /** Percentual (ex.: 12,5 = +12,5%). null quando anterior é 0 ou ausente. */
  variacaoPct: number | null;
};

export function compararValor(atual: number, anterior: number | null | undefined): ComparacaoValor {
  if (anterior === null || anterior === undefined || !Number.isFinite(anterior)) {
    return { atual, anterior: null, diferenca: null, variacaoPct: null };
  }
  const diferenca = atual - anterior;
  return {
    atual,
    anterior,
    diferenca,
    variacaoPct: anterior === 0 ? null : (diferenca / Math.abs(anterior)) * 100,
  };
}

export type LinhaComparativoRelatorio = {
  rotulo: string;
  atual: number;
  anterior: number | null;
  /** "numero" (padrão), "moeda" ou "percentual" — só apresentação/exportação. */
  formato?: "numero" | "moeda" | "percentual";
};

export type LinhaComparada = LinhaComparativoRelatorio & ComparacaoValor;

export function compararLinhas(linhas: readonly LinhaComparativoRelatorio[]): LinhaComparada[] {
  return linhas.map((l) => ({ ...l, ...compararValor(l.atual, l.anterior) }));
}

export type ItemComparativo<T> = { atual: T | null; anterior: T | null };

export type ComparativoConjuntos<T> = {
  /** false quando o mês anterior não existe: listas vazias, sem presumir. */
  temAnterior: boolean;
  entraram: T[];
  sairam: T[];
  mudaram: ItemComparativo<T>[];
  semMudanca: number;
  totalAtual: number;
  totalAnterior: number | null;
};

/**
 * Compara dois conjuntos pela chave (id do profissional, código da
 * pendência etc.). `mudou` decide, entre os presentes nos dois meses, quem
 * mudou; sem ele, presença nos dois meses conta como sem mudança.
 * Duplicados pela mesma chave: a última ocorrência prevalece.
 */
export function compararConjuntos<T>(
  atuais: readonly T[],
  anteriores: readonly T[] | null,
  chave: (item: T) => string,
  mudou?: (atual: T, anterior: T) => boolean,
): ComparativoConjuntos<T> {
  const atual = new Map<string, T>();
  for (const item of atuais) {
    const k = chave(item);
    if (k) atual.set(k, item);
  }
  if (anteriores === null) {
    return {
      temAnterior: false,
      entraram: [],
      sairam: [],
      mudaram: [],
      semMudanca: 0,
      totalAtual: atual.size,
      totalAnterior: null,
    };
  }
  const anterior = new Map<string, T>();
  for (const item of anteriores) {
    const k = chave(item);
    if (k) anterior.set(k, item);
  }
  const resultado: ComparativoConjuntos<T> = {
    temAnterior: true,
    entraram: [],
    sairam: [],
    mudaram: [],
    semMudanca: 0,
    totalAtual: atual.size,
    totalAnterior: anterior.size,
  };
  for (const [k, item] of atual) {
    const antes = anterior.get(k);
    if (!antes) resultado.entraram.push(item);
    else if (mudou && mudou(item, antes)) resultado.mudaram.push({ atual: item, anterior: antes });
    else resultado.semMudanca += 1;
  }
  for (const [k, item] of anterior) {
    if (!atual.has(k)) resultado.sairam.push(item);
  }
  return resultado;
}

/** Mês/ano da competência anterior (janeiro volta para dezembro do ano anterior). */
export function competenciaAnteriorDe(mes: number, ano: number): { mes: number; ano: number } {
  return mes <= 1 ? { mes: 12, ano: ano - 1 } : { mes: mes - 1, ano };
}

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "dezembro/2026" a partir de mês (1-12) e ano. */
export function rotuloCompetencia(mes: number, ano: number): string {
  const nome = MESES[mes - 1];
  return nome ? `${nome}/${ano}` : `${String(mes).padStart(2, "0")}/${ano}`;
}

/**
 * Reconhece competências nos formatos usados no sistema: "2026-12",
 * "12/2026", "dezembro/2026", "Dezembro 2026". null se não reconhecer —
 * quem chama avisa em vez de inventar o mês anterior.
 */
export function parseCompetencia(texto: string | null | undefined): { mes: number; ano: number } | null {
  if (!texto) return null;
  const t = texto.trim().toLowerCase();
  let m = t.match(/^(\d{4})-(\d{1,2})/);
  if (m) {
    const mes = Number(m[2]);
    return mes >= 1 && mes <= 12 ? { mes, ano: Number(m[1]) } : null;
  }
  m = t.match(/^(\d{1,2})[/-](\d{4})$/);
  if (m) {
    const mes = Number(m[1]);
    return mes >= 1 && mes <= 12 ? { mes, ano: Number(m[2]) } : null;
  }
  m = t.match(/^([a-zç]+)[\s/-]+(?:de\s+)?(\d{4})$/);
  if (m) {
    const idx = MESES.findIndex((nome) => nome === m![1] || nome.startsWith(m![1].slice(0, 3)));
    if (idx >= 0) return { mes: idx + 1, ano: Number(m[2]) };
  }
  return null;
}

/** Rótulo do mês anterior de uma competência textual, ou null. */
export function rotuloMesAnterior(competencia: string | null | undefined): string | null {
  const c = parseCompetencia(competencia);
  if (!c) return null;
  const a = competenciaAnteriorDe(c.mes, c.ano);
  return rotuloCompetencia(a.mes, a.ano);
}

export function formatarVariacaoPct(variacaoPct: number | null): string {
  if (variacaoPct === null || !Number.isFinite(variacaoPct)) return "—";
  const sinal = variacaoPct > 0 ? "+" : variacaoPct < 0 ? "−" : "";
  return `${sinal}${Math.abs(variacaoPct).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

export function formatarValorComparativo(
  valor: number | null,
  formato: LinhaComparativoRelatorio["formato"] = "numero",
): string {
  if (valor === null || !Number.isFinite(valor)) return "—";
  if (formato === "moeda") {
    return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  if (formato === "percentual") {
    return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  }
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/**
 * Linhas planas do comparativo para exportação (Excel/CSV/PDF), na mesma
 * ordem da tela. Quem exporta aplica antes a mesma trava de permissão do
 * relatório — o comparativo nunca amplia o que o usuário pode baixar.
 */
export function linhasExportacaoComparativo(
  linhas: readonly LinhaComparada[],
  rotuloAtual: string,
  rotuloAnterior: string,
): Array<Record<string, string | number>> {
  return linhas.map((l) => ({
    Indicador: l.rotulo,
    [rotuloAtual]: l.atual,
    [rotuloAnterior]: l.anterior ?? "sem base",
    "Diferença": l.diferenca ?? "—",
    "Variação %": l.variacaoPct === null ? "—" : Math.round(l.variacaoPct * 10) / 10,
  }));
}
