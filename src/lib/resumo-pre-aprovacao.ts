import { parseNumeroPtBr, valorCelula } from "@/lib/numero-ptbr";

export type LinhaPreviaAprovacao = Record<string, unknown>;
export type ResumoPreAprovacaoDados = {
  profissionais: number;
  diasTrabalhados: number;
  faltas: number;
  atestados: number;
  he50: number;
  he100: number;
  adicionalNoturno: number;
  zerados: number;
};

export type EstadoConfirmacaoPreAprovacao = {
  precisaConferir: boolean;
  consultaConcluida: boolean;
  consultando: boolean;
  erro: boolean;
  quantidadeLinhas: number;
  totalEsperado: number;
};

/** Mantém a aprovação bloqueada até a pré-conferência estar completa e coerente. */
export function podeConfirmarPreAprovacao(estado: EstadoConfirmacaoPreAprovacao): boolean {
  if (!estado.precisaConferir) return true;
  return estado.consultaConcluida &&
    !estado.consultando &&
    !estado.erro &&
    (estado.quantidadeLinhas > 0 || estado.totalEsperado === 0);
}

const CAMPOS_QUE_TORNAM_LINHA_ATIVA = [
  "dias_trabalhados", "faltas_injustificadas", "dias_falta", "faltas_justificadas",
  "atestado", "ferias", "licencas", "afastamentos", "he_50", "he_100",
  "adicional_noturno", "adn", "plantoes_extras", "plantoes", "sobreaviso",
  "incentivo", "ferias_terco", "ferias_integral", "licenca_premio",
  "sal_sub_h", "aulas_suplementares",
] as const;

const numero = (valor: unknown) => parseNumeroPtBr(valor);
const soma = (linhas: readonly LinhaPreviaAprovacao[], campo: string, alternativo?: string) =>
  linhas.reduce((total, linha) => total + numero(linha[campo] ?? (alternativo ? linha[alternativo] : undefined)), 0);

/** Pré-conferência quantitativa, somente leitura; não aplica fórmulas financeiras. */
export function resumirPreAprovacao(linhas: readonly LinhaPreviaAprovacao[]): ResumoPreAprovacaoDados {
  return {
    profissionais: linhas.length,
    diasTrabalhados: soma(linhas, "dias_trabalhados"),
    // O total institucional soma faltas justificadas e injustificadas; Contratados usam dias_falta.
    faltas: linhas.reduce((total, linha) =>
      total + numero(linha.faltas_injustificadas ?? linha.dias_falta) + numero(linha.faltas_justificadas), 0),
    atestados: soma(linhas, "atestado"),
    he50: soma(linhas, "he_50"),
    he100: soma(linhas, "he_100"),
    adicionalNoturno: soma(linhas, "adicional_noturno", "adn"),
    zerados: linhas.filter((linha) =>
      CAMPOS_QUE_TORNAM_LINHA_ATIVA.every((campo) => {
        const valor = linha[campo];
        if (valor == null || (typeof valor === "string" && !valor.trim())) return true;
        const texto = String(valor).trim().toLocaleLowerCase("pt-BR");
        if (["-", "—", "–", "n/a", "na", "não", "nao"].includes(texto)) return true;
        const normalizado = valorCelula(valor);
        // Marcadores como "Férias" ou "X" representam lançamento e não podem
        // ser tratados como zero apenas por não conterem quantidade numérica.
        return typeof normalizado === "string" ? false : normalizado === 0;
      }),
    ).length,
  };
}
