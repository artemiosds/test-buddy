/**
 * Lógica pura das melhorias profissionais das grades de frequência
 * (efetivos e contratados): busca com destaque, preenchimento em lote,
 * cópia do mês anterior e atalhos de lançamento.
 *
 * Nada aqui grava no banco. Os planos gerados têm o mesmo formato do
 * plano de colagem (`PastePlan`) e são aplicados pela página com
 * `applyFrequencyPaste` + checkpoint de contingência + autosave já
 * existentes, depois da conferência no diálogo de revisão.
 */
import type { PasteChange, PastePlan } from "@/lib/frequency-paste";

/* ------------------------------------------------------------------ */
/* Busca por nome: normalização sem acento/caixa e destaque            */
/* ------------------------------------------------------------------ */

/** Remove acentos e baixa a caixa para comparar busca e texto exibido. */
export function normalizarBusca(texto: unknown): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Verdadeiro quando algum dos textos contém o termo (sem acento/caixa). */
export function buscaCorresponde(termo: string, ...textos: Array<unknown>): boolean {
  const q = normalizarBusca(termo);
  if (!q) return true;
  return textos.some((texto) => normalizarBusca(texto).includes(q));
}

export type SegmentoDestaque = { texto: string; destaque: boolean };

/**
 * Divide o texto em segmentos marcando as ocorrências do termo, sem
 * diferenciar acento/caixa. A posição é calculada no texto normalizado
 * caractere a caractere para não deslocar o destaque quando há acentos.
 */
export function segmentosDestaque(texto: string, termo: string): SegmentoDestaque[] {
  const original = String(texto ?? "");
  const q = normalizarBusca(termo);
  if (!original || !q) return [{ texto: original, destaque: false }];

  // Normaliza mantendo 1 posição por caractere original (acentos viram a
  // letra base; caracteres sem equivalente mantêm o próprio valor).
  const normalizado = [...original]
    .map((char) => {
      const base = char.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return (base ? base[0] : char).toLowerCase();
    })
    .join("");

  const segmentos: SegmentoDestaque[] = [];
  let inicio = 0;
  for (;;) {
    const pos = normalizado.indexOf(q, inicio);
    if (pos < 0) break;
    if (pos > inicio) segmentos.push({ texto: original.slice(inicio, pos), destaque: false });
    segmentos.push({ texto: original.slice(pos, pos + q.length), destaque: true });
    inicio = pos + q.length;
  }
  if (!segmentos.length) return [{ texto: original, destaque: false }];
  if (inicio < original.length) segmentos.push({ texto: original.slice(inicio), destaque: false });
  return segmentos;
}

/* ------------------------------------------------------------------ */
/* Competência anterior e dias do mês                                  */
/* ------------------------------------------------------------------ */

export type CompetenciaResumo = { id: string; ano: number; mes: number };

/**
 * Competência do mês-calendário imediatamente anterior à atual, entre as
 * cadastradas. Retorna null quando o mês anterior não está cadastrado —
 * nunca pula para um mês mais antigo fingindo ser "o mês anterior".
 */
export function competenciaAnterior<T extends CompetenciaResumo>(
  competencias: readonly T[] | null | undefined,
  atual: CompetenciaResumo | null | undefined,
): T | null {
  if (!competencias?.length || !atual) return null;
  const ano = atual.mes === 1 ? atual.ano - 1 : atual.ano;
  const mes = atual.mes === 1 ? 12 : atual.mes - 1;
  return competencias.find((c) => c.ano === ano && c.mes === mes) ?? null;
}

/** Quantidade de dias do mês da competência (28–31). */
export function diasNoMes(ano: number, mes: number): number {
  return new Date(ano, mes, 0).getDate();
}

export const DIAS_MES_COMERCIAL = 30;
export function limiteDiasCompetencia(ano: number, mes: number): number {
  return Math.max(DIAS_MES_COMERCIAL, diasNoMes(ano, mes));
}

/* ------------------------------------------------------------------ */
/* Valores                                                             */
/* ------------------------------------------------------------------ */

/** Valor considerado "não lançado": vazio, zero ou texto não numérico. */
export function valorZerado(valor: unknown): boolean {
  if (valor === null || valor === undefined) return true;
  const texto = String(valor).trim();
  if (!texto) return true;
  const numero = Number(texto.replace(/\./g, "").replace(",", "."));
  return !Number.isFinite(numero) || numero === 0;
}

function mesmoValor(a: unknown, b: unknown): boolean {
  if (valorZerado(a) && valorZerado(b)) return true;
  return String(a ?? "").trim() === String(b ?? "").trim();
}

/* ------------------------------------------------------------------ */
/* Preenchimento em lote: mesmo campo/valor para os selecionados       */
/* ------------------------------------------------------------------ */

export type PlanoLote = PastePlan & { inalterados: number };

/**
 * Plano de lançamento em lote: aplica `valor` em `campo` para cada linha
 * selecionada editável. Linhas bloqueadas contam em `skipped`; linhas que
 * já têm exatamente o valor contam em `inalterados` e não são regravadas.
 */
export function planBulkLaunch(options: {
  context: string;
  rowIds: readonly string[];
  field: string;
  value: string | number;
  rows: Record<string, Record<string, unknown>>;
  editable: (id: string) => boolean;
}): PlanoLote {
  const changes: PasteChange[] = [];
  let skipped = 0;
  let inalterados = 0;
  for (const rowId of options.rowIds) {
    const before = options.rows[rowId]?.[options.field];
    if (!options.rows[rowId] || !options.editable(rowId) ||
      (typeof before !== "string" && typeof before !== "number")) {
      skipped++;
      continue;
    }
    if (mesmoValor(before, options.value)) {
      inalterados++;
      continue;
    }
    changes.push({ rowId, field: options.field, before, value: options.value });
  }
  return { context: options.context, changes, skipped, inalterados };
}

/* ------------------------------------------------------------------ */
/* Cópia do mês anterior (dias/horários)                               */
/* ------------------------------------------------------------------ */

/**
 * Campos recorrentes copiados do mês anterior: dias e horários/plantões.
 * Faltas, atestado, férias, licença e incentivo são eventos do mês e
 * nunca são copiados automaticamente.
 */
export const CAMPOS_COPIA_MES_ANTERIOR = {
  efetivos: [
    "dias_trabalhados",
    "he_50",
    "he_100",
    "sal_sub_h",
    "adicional_noturno",
    "aulas_suplementares",
    "sobreaviso",
    "plantoes_extras",
  ],
  contratados: [
    "dias_trabalhados",
    "he_50",
    "he_100",
    "adn",
    "plantoes",
    "sobreaviso",
  ],
} as const;

export type PlanoCopiaMesAnterior = {
  /** Só linhas zeradas nos campos copiados: nunca sobrescreve lançamento. */
  seguro: PastePlan;
  /** Seguro + sobrescrita das linhas já lançadas (sem edição pendente). */
  completo: PastePlan;
  /** Profissionais visíveis com lançamento no mês anterior. */
  comOrigem: number;
  /** Linhas já lançadas neste mês que o modo seguro preserva. */
  jaLancados: number;
  /** Linhas com edição ainda não salva: preservadas nos dois modos. */
  comEdicaoPendente: number;
  /** Linhas bloqueadas pela permissão/status da folha. */
  bloqueados: number;
  /** Linhas sem lançamento correspondente no mês anterior. */
  semOrigem: number;
};

/**
 * Monta os dois planos de cópia do mês anterior para as linhas-alvo
 * (normalmente as visíveis na grade). A escolha entre `seguro` e
 * `completo` é a confirmação explícita de sobrescrita; linhas com edição
 * pendente (`_dirty`) ficam fora dos dois planos.
 */
export function planCopyPreviousMonth(options: {
  context: string;
  rowIds: readonly string[];
  fields: readonly string[];
  rows: Record<string, Record<string, unknown> & { _dirty?: boolean }>;
  /** Lançamentos do mês anterior por profissional_id. */
  source: ReadonlyMap<string, Record<string, unknown>>;
  editable: (id: string) => boolean;
}): PlanoCopiaMesAnterior {
  const changesSeguro: PasteChange[] = [];
  const changesSobrescrita: PasteChange[] = [];
  let comOrigem = 0;
  let jaLancados = 0;
  let comEdicaoPendente = 0;
  let bloqueados = 0;
  let semOrigem = 0;

  for (const rowId of options.rowIds) {
    const origem = options.source.get(rowId);
    if (!origem) {
      semOrigem++;
      continue;
    }
    comOrigem++;
    const atual = options.rows[rowId];
    if (!atual || !options.editable(rowId)) {
      bloqueados++;
      continue;
    }
    if (atual._dirty) {
      comEdicaoPendente++;
      continue;
    }
    const diferencas: PasteChange[] = [];
    for (const field of options.fields) {
      const before = atual[field];
      const value = origem[field];
      if ((typeof before !== "string" && typeof before !== "number") ||
        (typeof value !== "string" && typeof value !== "number")) continue;
      if (mesmoValor(before, value)) continue;
      diferencas.push({ rowId, field, before, value });
    }
    if (!diferencas.length) continue;
    const jaLancado = options.fields.some((field) => !valorZerado(atual[field]));
    if (jaLancado) {
      jaLancados++;
      changesSobrescrita.push(...diferencas);
    } else {
      changesSeguro.push(...diferencas);
    }
  }

  const skipped = bloqueados + comEdicaoPendente;
  return {
    seguro: { context: options.context, changes: changesSeguro, skipped },
    completo: {
      context: options.context,
      changes: [...changesSeguro, ...changesSobrescrita],
      skipped,
    },
    comOrigem,
    jaLancados,
    comEdicaoPendente,
    bloqueados,
    semOrigem,
  };
}

/* ------------------------------------------------------------------ */
/* Atalhos de teclado para lançar dias                                 */
/* ------------------------------------------------------------------ */

export type AcaoAtalhoGrade = "dias-do-mes" | "falta-mais-um" | "copiar-acima";

/**
 * Resolve o atalho de lançamento a partir da tecla, ou null quando a
 * combinação não é um atalho da grade (o navegador mantém os seus).
 * - Alt+D: lança 30 dias (mês comercial) na linha.
 * - Alt+F: soma 1 falta na linha.
 * - Ctrl+Enter (ou Cmd+Enter): copia o valor da mesma coluna da linha acima.
 */
export function resolverAtalhoGrade(evento: {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}): AcaoAtalhoGrade | null {
  if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && evento.key === "Enter") {
    return "copiar-acima";
  }
  if (evento.altKey && !evento.ctrlKey && !evento.metaKey) {
    const tecla = evento.key.toLowerCase();
    if (tecla === "d") return "dias-do-mes";
    if (tecla === "f") return "falta-mais-um";
  }
  return null;
}
