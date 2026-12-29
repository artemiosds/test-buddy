/**
 * Comparativo mês corrente × mês anterior das Pendências Institucionais
 * (módulo puro, somente leitura — decisão do Artemio em 28/12/2026).
 *
 * A tela de Pendências não tem competência nem filtro de data, por isso o
 * mês de referência é o mês corrente (America/Sao_Paulo) e a comparação é
 * com o mês anterior, no mesmo escopo de unidade/permissão da lista.
 *
 * Critério (datas reais da tabela `pendencias` + `pendencia_historico`):
 * - Novas no mês: `aberta_em` dentro do mês.
 * - Resolvidas no mês: `resolvida_em` dentro do mês ou evento "resolver"
 *   do histórico dentro do mês (cobre resolução seguida de reabertura,
 *   que limpa `resolvida_em`).
 * - Em aberto ao fim do mês: aberta antes do fim do mês e sem
 *   `resolvida_em`/`cancelada_em` anteriores ao fim do mês. No mês
 *   corrente, "fim" é agora. Reconstrução a partir das datas atuais:
 *   reabertura posterior pode subestimar o estoque de meses passados.
 * - Atrasadas: em aberto na referência e `prazo` (data) anterior ao dia
 *   de referência (hoje, no mês corrente; 1º dia do mês seguinte, no
 *   mês anterior — ou seja, prazo vencido até o último dia daquele mês).
 *   Usa o prazo atualmente cadastrado, que pode ter sido alterado depois.
 * - Entraram: criadas no mês corrente. Saíram: resolvidas ou canceladas
 *   no mês corrente. Mudaram: mudança de status (exceto criação,
 *   resolução e cancelamento, já contados) ou de prioridade registrada
 *   no histórico no mês corrente, sem ter entrado nem saído no mês.
 */
import {
  compararLinhas,
  competenciaAnteriorDe,
  rotuloCompetencia,
  type LinhaComparada,
} from "./comparativo-relatorios";

export type PendenciaComparativoRow = {
  id: string;
  numero: string | null;
  titulo: string;
  unidade_id: string | null;
  status: string;
  prioridade: string;
  prazo: string | null;
  aberta_em: string | null;
  resolvida_em: string | null;
  cancelada_em: string | null;
};

export type HistoricoComparativoRow = {
  pendencia_id: string;
  acao: string;
  status_anterior: string | null;
  status_novo: string | null;
  created_at: string;
};

export type ItemListaComparativoPendencia = {
  id: string;
  numero: string;
  titulo: string;
  unidade_id: string | null;
  detalhe: string;
};

export type IndicadoresMesPendencias = {
  novas: number;
  resolvidas: number;
  emAberto: number;
  atrasadas: number;
};

const FUSO = "America/Sao_Paulo";

/** Mês/ano correntes no fuso de Oriximiná (America/Sao_Paulo). */
export function mesCorrenteSaoPaulo(agora: Date = new Date()): { mes: number; ano: number } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(agora);
  const ano = Number(partes.find((p) => p.type === "year")?.value);
  const mes = Number(partes.find((p) => p.type === "month")?.value);
  return { mes, ano };
}

/** Dia corrente (YYYY-MM-DD) em America/Sao_Paulo. */
function diaSaoPaulo(agora: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

/**
 * Limites [início, fim) do mês em America/Sao_Paulo. O Brasil não tem
 * horário de verão desde 2019, então o deslocamento é fixo em -03:00.
 */
export function limitesMesSaoPaulo(mes: number, ano: number): { inicio: Date; fim: Date } {
  const prox = mes >= 12 ? { mes: 1, ano: ano + 1 } : { mes: mes + 1, ano };
  const iso = (m: number, a: number) =>
    `${a}-${String(m).padStart(2, "0")}-01T00:00:00-03:00`;
  return { inicio: new Date(iso(mes, ano)), fim: new Date(iso(prox.mes, prox.ano)) };
}

function dentroDoMes(valor: string | null, inicio: Date, fim: Date): boolean {
  if (!valor) return false;
  const t = new Date(valor).getTime();
  return Number.isFinite(t) && t >= inicio.getTime() && t < fim.getTime();
}

function antesDe(valor: string | null, limite: Date): boolean {
  if (!valor) return false;
  const t = new Date(valor).getTime();
  return Number.isFinite(t) && t < limite.getTime();
}

/** Ids resolvidos no mês pelo campo ou pelo evento "resolver" do histórico. */
function resolvidasNoMes(
  rows: readonly PendenciaComparativoRow[],
  historico: readonly HistoricoComparativoRow[],
  inicio: Date,
  fim: Date,
): Set<string> {
  const ids = new Set<string>();
  for (const p of rows) {
    if (dentroDoMes(p.resolvida_em, inicio, fim)) ids.add(p.id);
  }
  const conhecidos = new Set(rows.map((p) => p.id));
  for (const h of historico) {
    if (h.acao === "resolver" && conhecidos.has(h.pendencia_id) && dentroDoMes(h.created_at, inicio, fim)) {
      ids.add(h.pendencia_id);
    }
  }
  return ids;
}

export function indicadoresMesPendencias(
  rows: readonly PendenciaComparativoRow[],
  historico: readonly HistoricoComparativoRow[],
  mes: number,
  ano: number,
  agora: Date = new Date(),
): IndicadoresMesPendencias {
  const { inicio, fim } = limitesMesSaoPaulo(mes, ano);
  // Mês corrente: a referência é agora. Mês passado: o fim daquele mês.
  const referencia = fim.getTime() > agora.getTime() ? agora : fim;
  const prox = mes >= 12 ? { mes: 1, ano: ano + 1 } : { mes: mes + 1, ano };
  const diaReferencia =
    referencia === agora
      ? diaSaoPaulo(agora)
      : `${prox.ano}-${String(prox.mes).padStart(2, "0")}-01`;

  let novas = 0;
  let emAberto = 0;
  let atrasadas = 0;
  for (const p of rows) {
    if (dentroDoMes(p.aberta_em, inicio, fim)) novas += 1;
    const abertaNaReferencia =
      antesDe(p.aberta_em, referencia) &&
      !antesDe(p.resolvida_em, referencia) &&
      !antesDe(p.cancelada_em, referencia);
    if (abertaNaReferencia) {
      emAberto += 1;
      if (p.prazo && p.prazo.slice(0, 10) < diaReferencia) atrasadas += 1;
    }
  }
  return {
    novas,
    resolvidas: resolvidasNoMes(rows, historico, inicio, fim).size,
    emAberto,
    atrasadas,
  };
}

function item(p: PendenciaComparativoRow, detalhe: string): ItemListaComparativoPendencia {
  return {
    id: p.id,
    numero: p.numero ?? "sem número",
    titulo: p.titulo,
    unidade_id: p.unidade_id,
    detalhe,
  };
}

export type ListasMesPendencias = {
  entraram: ItemListaComparativoPendencia[];
  sairam: ItemListaComparativoPendencia[];
  mudaram: ItemListaComparativoPendencia[];
};

/** Listas do mês de referência (entraram / saíram / mudaram). */
export function listasMesPendencias(
  rows: readonly PendenciaComparativoRow[],
  historico: readonly HistoricoComparativoRow[],
  mes: number,
  ano: number,
  rotuloStatus: (status: string) => string = (s) => s,
): ListasMesPendencias {
  const { inicio, fim } = limitesMesSaoPaulo(mes, ano);
  const porId = new Map(rows.map((p) => [p.id, p]));

  const entraram = rows
    .filter((p) => dentroDoMes(p.aberta_em, inicio, fim))
    .map((p) => item(p, "criada no mês"));

  const idsResolvidas = resolvidasNoMes(rows, historico, inicio, fim);
  const sairam: ItemListaComparativoPendencia[] = [];
  for (const p of rows) {
    if (idsResolvidas.has(p.id)) sairam.push(item(p, "resolvida no mês"));
    else if (dentroDoMes(p.cancelada_em, inicio, fim)) sairam.push(item(p, "cancelada no mês"));
  }

  const foraDasListas = new Set([
    ...entraram.map((i) => i.id),
    ...sairam.map((i) => i.id),
  ]);
  const mudancas = new Map<string, string[]>();
  for (const h of historico) {
    if (!porId.has(h.pendencia_id) || foraDasListas.has(h.pendencia_id)) continue;
    if (!dentroDoMes(h.created_at, inicio, fim)) continue;
    let detalhe: string | null = null;
    if (h.acao === "alterar_prioridade") detalhe = "prioridade alterada";
    else if (
      h.status_anterior &&
      h.status_novo &&
      h.status_anterior !== h.status_novo &&
      !["criar", "resolver", "cancelar"].includes(h.acao)
    ) {
      detalhe = `status: ${rotuloStatus(h.status_anterior)} → ${rotuloStatus(h.status_novo)}`;
    }
    if (!detalhe) continue;
    const lista = mudancas.get(h.pendencia_id) ?? [];
    if (!lista.includes(detalhe)) lista.push(detalhe);
    mudancas.set(h.pendencia_id, lista);
  }
  const mudaram = [...mudancas.entries()]
    .map(([id, detalhes]) => item(porId.get(id)!, detalhes.join("; ")))
    .sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR"));

  const ordenar = (lista: ItemListaComparativoPendencia[]) =>
    lista.sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR"));
  return { entraram: ordenar(entraram), sairam: ordenar(sairam), mudaram };
}

export type ComparativoPendencias = {
  rotuloAtual: string;
  rotuloAnterior: string;
  linhas: LinhaComparada[];
  listas: ListasMesPendencias;
};

/** Comparativo completo do mês corrente contra o mês anterior. */
export function montarComparativoPendencias(
  rows: readonly PendenciaComparativoRow[],
  historico: readonly HistoricoComparativoRow[],
  agora: Date = new Date(),
  rotuloStatus?: (status: string) => string,
): ComparativoPendencias {
  const atual = mesCorrenteSaoPaulo(agora);
  const anterior = competenciaAnteriorDe(atual.mes, atual.ano);
  const indAtual = indicadoresMesPendencias(rows, historico, atual.mes, atual.ano, agora);
  const indAnterior = indicadoresMesPendencias(rows, historico, anterior.mes, anterior.ano, agora);
  return {
    rotuloAtual: rotuloCompetencia(atual.mes, atual.ano),
    rotuloAnterior: rotuloCompetencia(anterior.mes, anterior.ano),
    linhas: compararLinhas([
      { rotulo: "Em aberto (agora × fim do mês anterior)", atual: indAtual.emAberto, anterior: indAnterior.emAberto },
      { rotulo: "Novas no mês", atual: indAtual.novas, anterior: indAnterior.novas },
      { rotulo: "Resolvidas no mês", atual: indAtual.resolvidas, anterior: indAnterior.resolvidas },
      { rotulo: "Atrasadas (prazo vencido)", atual: indAtual.atrasadas, anterior: indAnterior.atrasadas },
    ]),
    listas: listasMesPendencias(rows, historico, atual.mes, atual.ano, rotuloStatus),
  };
}
