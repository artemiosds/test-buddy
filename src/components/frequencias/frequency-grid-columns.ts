/**
 * Contratos de colunas das grades de frequência.
 *
 * As listas de lançamentos são compartilhadas entre cabeçalho, células,
 * navegação por teclado e totais. O modo compacto recolhe apenas metadados;
 * nunca remove campos de preenchimento.
 */
export const EFETIVOS_CAMPOS_OFICIAIS = [
  { key: "dias_trabalhados", label: "Dias" },
  { key: "faltas_injustificadas", label: "Dias Falta" },
  { key: "atestado", label: "ATT" },
  { key: "he_50", label: "HE 50%" },
  { key: "he_100", label: "HE 100%" },
  { key: "ferias_terco", label: "Férias 1/3" },
  { key: "ferias_integral", label: "Férias Integral" },
  { key: "sal_sub_h", label: "Sal./Sub.H" },
  { key: "adicional_noturno", label: "Adic. Not" },
  { key: "aulas_suplementares", label: "Aulas Suple." },
  { key: "sobreaviso", label: "Sobreaviso" },
  { key: "plantoes_extras", label: "Plantão" },
  { key: "incentivo", label: "Incentivo" },
] as const;

export const EFETIVOS_CAMPOS_SMS = [
  { key: "ferias", label: "Férias (ind.)" },
  { key: "licenca_premio", label: "Lic-Prêmio" },
] as const;

export const CONTRATADOS_LAUNCH_COLUMNS = [
  { key: "dias_trabalhados", label: "Dias trabalhados", header: "Dias" },
  { key: "dias_falta", label: "Faltas", header: "Faltas" },
  { key: "atestado", label: "Atestado (ATT)", header: "ATT" },
  { key: "he_50", label: "Horas extras 50%", header: "HE 50%" },
  { key: "he_100", label: "Horas extras 100%", header: "HE 100%" },
  { key: "adn", label: "Adicional noturno", header: "ADN" },
  { key: "plantoes", label: "Plantões", header: "Plantões" },
  { key: "sobreaviso", label: "Sobreaviso", header: "Sobreavisos" },
  { key: "incentivo", label: "Incentivo", header: "Incentivo" },
] as const;

export type FrequencyGridKind = "efetivos" | "contratados";

export type FrequencyFrozenColumn = { key: string; label: string; width: number };

export const FREQUENCY_FROZEN_COLUMNS: Record<FrequencyGridKind, FrequencyFrozenColumn[]> = {
  efetivos: [
    { key: "matricula", label: "Matrícula", width: 85 },
    { key: "nome", label: "Profissional", width: 230 },
    { key: "situacao", label: "Situação", width: 110 },
    { key: "proj", label: "Proj", width: 60 },
  ],
  contratados: [
    { key: "num", label: "Nº", width: 40 },
    { key: "matricula", label: "Matrícula", width: 96 },
    { key: "nome", label: "Nome", width: 240 },
    { key: "cpf", label: "CPF", width: 120 },
  ],
};

const EFETIVOS_LAUNCH_COLUMNS = [
  ...EFETIVOS_CAMPOS_OFICIAIS,
  ...EFETIVOS_CAMPOS_SMS,
] as const;

const AUXILIARY_COLUMNS = {
  efetivos: ["proj", "h_p", "c_h", "jorn", "observacoes"],
  contratados: ["cpf", "cargo", "lotacao", "conta", "observacoes"],
} as const;

/**
 * Retorna o contrato completo da grade em um dos modos de densidade.
 * A lista de lançamentos é imutável entre normal/compacto por regra.
 */
export function getFrequencyGridLayout(kind: FrequencyGridKind, compact: boolean) {
  const launch = kind === "efetivos"
    ? EFETIVOS_LAUNCH_COLUMNS
    : CONTRATADOS_LAUNCH_COLUMNS;

  return {
    launch,
    auxiliary: compact ? [] : AUXILIARY_COLUMNS[kind],
    // Congela apenas as colunas identificadoras ainda visíveis no modo compacto.
    frozen: compact ? FREQUENCY_FROZEN_COLUMNS[kind].slice(0, 3) : FREQUENCY_FROZEN_COLUMNS[kind],
  };
}
