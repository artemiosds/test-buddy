/**
 * Fase 7 — Modelos salvos do relatório de frequências (tela Relatórios).
 * Lógica pura: sanitização da configuração, ajuste ao escopo do usuário e
 * regra de geração. A persistência (tabela relatorio_modelos com RLS por
 * usuário, com reserva no navegador) fica no componente da barra de modelos.
 *
 * Regras de domínio aplicadas aqui:
 * - GESTOR é amplo salvo restrição definida pelo MASTER: só há ajuste de
 *   unidade quando existe lista explícita de unidades vinculadas e a unidade
 *   salva não está nela. Lista vazia = sem restrição, nada é cortado.
 * - Gerar (exportar) exige relatorio.exportar (ou MASTER), igual aos botões
 *   CSV/Excel/PDF da tela. Aplicar o modelo só muda filtros, não exporta.
 */

export const COLUNAS_RELATORIO_FREQUENCIAS = [
  { id: "competencia", label: "Competência" },
  { id: "unidade", label: "Unidade" },
  { id: "sigla", label: "Sigla" },
  { id: "tipo", label: "Tipo" },
  { id: "status", label: "Status" },
  { id: "profissionais", label: "Profissionais" },
  { id: "dias", label: "Dias trabalhados" },
  { id: "faltas", label: "Faltas" },
  { id: "horas_extras", label: "Horas extras" },
] as const;

export type ColunaRelatorioId = (typeof COLUNAS_RELATORIO_FREQUENCIAS)[number]["id"];
export type FormatoModeloRelatorio = "csv" | "xlsx" | "pdf_abnt";
export type TipoFolhaModelo = "all" | "efetivos" | "contratados";
export type VisaoModeloRelatorio = "consolidado" | "efetivos" | "contratados";

export type ConfiguracaoModeloRelatorio = {
  competenciaId: string;
  unidadeId: string;
  tipo: TipoFolhaModelo;
  visao: VisaoModeloRelatorio;
  formato: FormatoModeloRelatorio;
  colunas: ColunaRelatorioId[];
};

export type ModeloRelatorio = {
  id: string;
  nome: string;
  configuracao: ConfiguracaoModeloRelatorio;
  origem: "banco" | "navegador";
  atualizadoEm?: string;
};

export const TELA_MODELO_RELATORIO = "relatorios-frequencias";

const FORMATOS: FormatoModeloRelatorio[] = ["csv", "xlsx", "pdf_abnt"];
const TIPOS: TipoFolhaModelo[] = ["all", "efetivos", "contratados"];
const VISOES: VisaoModeloRelatorio[] = ["consolidado", "efetivos", "contratados"];
const COLUNA_IDS = COLUNAS_RELATORIO_FREQUENCIAS.map((c) => c.id) as ColunaRelatorioId[];

export function todasColunasRelatorio(): ColunaRelatorioId[] {
  return [...COLUNA_IDS];
}

function textoOuPadrao(v: unknown, padrao: string): string {
  return typeof v === "string" && v.trim() ? v : padrao;
}

/** Aceita qualquer JSON salvo e devolve configuração válida (nunca quebra). */
export function sanitizarConfiguracaoModelo(input: unknown): ConfiguracaoModeloRelatorio {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const colunasBrutas = Array.isArray(o.colunas) ? o.colunas : [];
  // Ordem canônica da tela, sem duplicados e só colunas conhecidas.
  const colunas = COLUNA_IDS.filter((id) => colunasBrutas.includes(id));
  return {
    competenciaId: textoOuPadrao(o.competenciaId, "all"),
    unidadeId: textoOuPadrao(o.unidadeId, "all"),
    tipo: TIPOS.includes(o.tipo as TipoFolhaModelo) ? (o.tipo as TipoFolhaModelo) : "all",
    visao: VISOES.includes(o.visao as VisaoModeloRelatorio)
      ? (o.visao as VisaoModeloRelatorio)
      : "consolidado",
    formato: FORMATOS.includes(o.formato as FormatoModeloRelatorio)
      ? (o.formato as FormatoModeloRelatorio)
      : "xlsx",
    colunas: colunas.length ? colunas : todasColunasRelatorio(),
  };
}

export function nomeModeloValido(nome: string): boolean {
  const n = nome.trim();
  return n.length >= 2 && n.length <= 80;
}

/** Gerar/exportar a partir do modelo exige a mesma permissão dos botões. */
export function podeGerarModeloRelatorio(args: {
  isMaster: boolean;
  canExport: boolean;
}): boolean {
  return args.isMaster || args.canExport;
}

/**
 * Ajusta a unidade salva ao escopo atual de quem está aplicando o modelo.
 * Um modelo salvo por um usuário amplo não pode abrir unidade fora do escopo
 * de outro usuário restrito (nem do mesmo usuário se o MASTER restringiu).
 */
export function ajustarModeloAoEscopo(
  config: ConfiguracaoModeloRelatorio,
  escopo: {
    isMaster: boolean;
    /** Unidades vinculadas explícitas; vazio/null = amplo, sem restrição. */
    unidadesPermitidas: string[] | null;
    unidadePadraoId: string | null;
    /** Usuário preso a uma única unidade (seletor travado na tela). */
    locked: boolean;
  },
): { config: ConfiguracaoModeloRelatorio; ajustes: string[] } {
  const ajustes: string[] = [];
  if (escopo.isMaster) return { config, ajustes };

  const permitidas = (escopo.unidadesPermitidas ?? []).filter(Boolean);
  const restrito = permitidas.length > 0;
  let unidadeId = config.unidadeId;

  if (restrito && unidadeId !== "all" && !permitidas.includes(unidadeId)) {
    unidadeId = escopo.unidadePadraoId && permitidas.includes(escopo.unidadePadraoId)
      ? escopo.unidadePadraoId
      : permitidas[0];
    ajustes.push(
      "A unidade salva no modelo está fora do seu escopo atual; foi usada a sua unidade vinculada.",
    );
  } else if (escopo.locked && unidadeId === "all" && escopo.unidadePadraoId) {
    unidadeId = escopo.unidadePadraoId;
    ajustes.push("O modelo era de todas as unidades; foi aplicado só na sua unidade.");
  }

  return { config: { ...config, unidadeId }, ajustes };
}

export function rotuloFormatoModelo(formato: FormatoModeloRelatorio): string {
  return formato === "csv" ? "CSV" : formato === "xlsx" ? "Excel (XLSX)" : "PDF (ABNT)";
}

export function resumoModeloRelatorio(config: ConfiguracaoModeloRelatorio): string {
  const tipo =
    config.tipo === "all" ? "efetivos e contratados" : config.tipo;
  const competencia = config.competenciaId === "all" ? "todos os meses" : "mês salvo";
  const unidade = config.unidadeId === "all" ? "todas as unidades" : "unidade salva";
  return `${competencia} · ${unidade} · ${tipo} · ${rotuloFormatoModelo(config.formato)} · ${config.colunas.length} coluna(s)`;
}
