/**
 * Lógica pura da barra de contexto da folha de frequência
 * (Competência / Unidade / Setor).
 *
 * A situação exibida nos cartões de competência é DERIVADA, nunca inventada:
 * - competência encerrada/arquivada no cadastro  -> FECHADA
 * - folhas da unidade/tipo na competência, todas aprovadas -> APROVADA
 * - todas enviadas (enviada/em análise/aprovada) -> ENVIADA
 * - parte enviada -> ENVIADA PARCIAL (x/y)
 * - nos demais casos vale o status cadastrado da competência
 *   (ABERTA ou EM PROCESSAMENTO).
 * Sem folhas consultáveis (ex.: visão consolidada), mostra só o status
 * cadastrado da competência.
 */

export type SituacaoTom = "aberta" | "enviada" | "aprovada" | "fechada" | "pendente" | "neutra";

export type SituacaoDerivada = { label: string; tom: SituacaoTom };

const STATUS_APROVADA = ["aprovada", "aprovadas", "arquivada"];
const STATUS_ENVIADA = ["enviada", "em_analise", "aprovada", "aprovadas", "arquivada"];
const STATUS_PENDENTE = ["rejeitada", "devolvida", "com_pendencias"];

function normalizarStatus(status: string | null | undefined): string {
  return String(status ?? "").trim().toLowerCase();
}

export function situacaoCompetencia(
  statusCompetencia: string | null | undefined,
  statusFolhas: readonly string[] | null | undefined,
): SituacaoDerivada {
  const status = normalizarStatus(statusCompetencia);
  if (status === "encerrada" || status === "arquivada") {
    return { label: "FECHADA", tom: "fechada" };
  }
  const folhas = (statusFolhas ?? []).map(normalizarStatus).filter(Boolean);
  if (folhas.length > 0) {
    if (folhas.every((s) => STATUS_APROVADA.includes(s))) {
      return { label: "APROVADA", tom: "aprovada" };
    }
    const enviadas = folhas.filter((s) => STATUS_ENVIADA.includes(s)).length;
    if (enviadas === folhas.length) return { label: "ENVIADA", tom: "enviada" };
    if (enviadas > 0) {
      return { label: `ENVIADA PARCIAL ${enviadas}/${folhas.length}`, tom: "enviada" };
    }
    if (folhas.some((s) => STATUS_PENDENTE.includes(s))) {
      return { label: "COM PENDÊNCIA", tom: "pendente" };
    }
  }
  if (status === "em_processamento") return { label: "EM PROCESSAMENTO", tom: "neutra" };
  return { label: "ABERTA", tom: "aberta" };
}

/** Situação de envio da folha de uma unidade (ou de um setor) na competência. */
export function situacaoEnvioFolha(
  statusFolhas: readonly string[] | null | undefined,
): SituacaoDerivada | null {
  if (!statusFolhas) return null;
  const folhas = statusFolhas.map(normalizarStatus).filter(Boolean);
  if (folhas.length === 0) return { label: "SEM FOLHA", tom: "neutra" };
  if (folhas.every((s) => STATUS_APROVADA.includes(s))) {
    return { label: "APROVADA", tom: "aprovada" };
  }
  const enviadas = folhas.filter((s) => STATUS_ENVIADA.includes(s)).length;
  if (enviadas === folhas.length) return { label: "ENVIADA", tom: "enviada" };
  if (folhas.some((s) => STATUS_PENDENTE.includes(s))) {
    return { label: "COM PENDÊNCIA", tom: "pendente" };
  }
  if (enviadas > 0) {
    return { label: `ENVIADA PARCIAL ${enviadas}/${folhas.length}`, tom: "enviada" };
  }
  return { label: "RASCUNHO", tom: "aberta" };
}

/** Busca digitando sem depender de acento ou caixa. */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function correspondeBusca(busca: string, ...campos: Array<string | null | undefined>): boolean {
  const termo = normalizarBusca(busca);
  if (!termo) return true;
  return campos.some((campo) => campo && normalizarBusca(campo).includes(termo));
}

/* ------------------------------------------------------------------ */
/* Favoritas e últimas usadas (persistidas localmente, por usuário)    */
/* ------------------------------------------------------------------ */

export type SeletorPreferencias = {
  unidadesFavoritas: string[];
  unidadesRecentes: string[];
  /** Chave: unidadeId. */
  setoresFavoritos: Record<string, string[]>;
  /** Chave: unidadeId. */
  setoresRecentes: Record<string, string[]>;
};

export const PREFERENCIAS_VAZIAS: SeletorPreferencias = {
  unidadesFavoritas: [],
  unidadesRecentes: [],
  setoresFavoritos: {},
  setoresRecentes: {},
};

const MAX_RECENTES = 5;

function listaDeStrings(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return [...new Set(valor.filter((item): item is string => typeof item === "string" && !!item))];
}

function mapaDeListas(valor: unknown): Record<string, string[]> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const resultado: Record<string, string[]> = {};
  for (const [chave, lista] of Object.entries(valor as Record<string, unknown>)) {
    const limpa = listaDeStrings(lista);
    if (limpa.length) resultado[chave] = limpa;
  }
  return resultado;
}

export function interpretarPreferencias(bruto: string | null | undefined): SeletorPreferencias {
  if (!bruto) return { ...PREFERENCIAS_VAZIAS };
  try {
    const dados = JSON.parse(bruto) as Record<string, unknown>;
    return {
      unidadesFavoritas: listaDeStrings(dados.unidadesFavoritas),
      unidadesRecentes: listaDeStrings(dados.unidadesRecentes).slice(0, MAX_RECENTES),
      setoresFavoritos: mapaDeListas(dados.setoresFavoritos),
      setoresRecentes: mapaDeListas(dados.setoresRecentes),
    };
  } catch {
    return { ...PREFERENCIAS_VAZIAS };
  }
}

export function registrarRecente(recentes: readonly string[], id: string): string[] {
  return [id, ...recentes.filter((item) => item !== id)].slice(0, MAX_RECENTES);
}

export function alternarFavorito(favoritos: readonly string[], id: string): string[] {
  return favoritos.includes(id)
    ? favoritos.filter((item) => item !== id)
    : [...favoritos, id];
}

export type SecaoSeletor<T> = { titulo: string; itens: T[] };

/**
 * Organiza o painel em FAVORITAS / ÚLTIMAS USADAS / TODAS, sem repetir item
 * entre seções. Com busca ativa, devolve uma lista única filtrada.
 */
export function secoesDoSeletor<T extends { id: string }>(
  itens: readonly T[],
  favoritos: readonly string[],
  recentes: readonly string[],
  busca: string,
  corresponde: (item: T) => boolean,
  rotuloTodas: string,
): SecaoSeletor<T>[] {
  if (normalizarBusca(busca)) {
    const filtrados = itens.filter(corresponde);
    return filtrados.length ? [{ titulo: "RESULTADO DA BUSCA", itens: filtrados }] : [];
  }
  const porId = new Map(itens.map((item) => [item.id, item]));
  const vistos = new Set<string>();
  const montar = (ids: readonly string[]): T[] => {
    const resultado: T[] = [];
    for (const id of ids) {
      const item = porId.get(id);
      if (item && !vistos.has(id)) {
        vistos.add(id);
        resultado.push(item);
      }
    }
    return resultado;
  };
  const secoes: SecaoSeletor<T>[] = [];
  const favs = montar(favoritos);
  if (favs.length) secoes.push({ titulo: "FAVORITAS", itens: favs });
  const ultimas = montar(recentes);
  if (ultimas.length) secoes.push({ titulo: "ÚLTIMAS USADAS", itens: ultimas });
  const resto = itens.filter((item) => !vistos.has(item.id));
  if (resto.length) secoes.push({ titulo: rotuloTodas, itens: resto });
  return secoes;
}
