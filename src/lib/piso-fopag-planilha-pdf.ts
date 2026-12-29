/**
 * Exportação auditável da FOPAG extraída dos PDFs (AUXILIAR/ENFERMEIRO/TECNICO).
 *
 * Arquivo CALCULO_PISO_FOPAG_MM_AAAA.xlsx com 2 abas:
 *  - CALCULO_PISO_ENFERMAGEM: A=CPF com pontuação (texto), B=NOME DO
 *    PROFISSIONAL em maiúsculas, C..V conforme
 *    o mapeamento de rubricas (C=61, D=80+81, E=207, F=4777, G=4040, H=4020,
 *    I=4010, J=285+301, K=299, L=310, M=121, N=115+320, O=283, P=412+417,
 *    Q=4030, R=SUM(C:Q), S=8000, T=9000, U=SUM(S:T), V=109).
 *  - FOLHA_COMPLETA_DETALHADA: mesmas colunas A..V mais salário base, totais
 *    impressos no PDF e a diferença de conferência (Base + R + V − Proventos).
 *
 * Cabeçalho na linha 4, dados a partir da linha 5, linha de Totais com
 * =SUM(col5:colN) em C..V, zero exibido como branco (inclusive o resultado
 * das fórmulas, pelo formato da célula) e fórmulas reais em R/U.
 * Sem rótulo RASCUNHO quando conferido; rubrica ignorada (consignado,
 * sindicato, ASPEB, faltas, 413, 10003) nunca bloqueia a geração.
 */
import * as XNamespace from "xlsx-js-style";
import { ehExcecaoFopag, type FopagExtracao, type FopagFuncionario } from "./piso-fopag-parser";
import {
  FORMATO_MOEDA_ZERO_BRANCO, formatarCpfPontuado, nomeArquivoFopag, nomeMaiusculas,
} from "./piso-nomes-arquivos";
const XL = ((XNamespace as unknown as { default?: typeof XNamespace }).default ?? XNamespace) as typeof XNamespace;

/** Cabeçalho A..V (22 colunas) da aba CALCULO_PISO_ENFERMAGEM. */
export const CABECALHO_FOPAG_22 = [
  "CPF", "NOME DO PROFISSIONAL", "AUX. FINANC.", "TEMPO DE SERV.", "INSALUBRIDADE", "1/3 FÉRIAS",
  "FÉRIAS NORMAS", "HR. EX. 50%", "HR. EX.100%", "PLANTÃO",
  "SOBREAVISOS", "VALE TRANSP.", "GRAT. FUN VR", "GRAT. FUN %VB",
  "GRAT. NIVEL SUP.", "INCENTIVOS", "AUX. FIN. PISO",
  "TOTAL POSITIVOS", "INSS", "IRRF", "TOTAL DESCONTO", "ADN",
] as const;

/** @deprecated Layout antigo de 21 colunas (sem NOME); mantido por compatibilidade. */
export const CABECALHO_FOPAG_21 = CABECALHO_FOPAG_22;

/** Colunas extras da aba FOLHA_COMPLETA_DETALHADA (W..AA). */
const CABECALHO_DETALHE_EXTRA = [
  "SALARIO BASE", "TOTAL PROVENTOS PDF", "TOTAL DESCONTOS PDF", "LIQUIDO PDF",
  "DIFERENCA CONFERENCIA",
] as const;

/** CALCULO_PISO_FOPAG_MM_AAAA.xlsx a partir da competência (YYYY-MM). */
export function nomeArquivoFopagPdf(competencia: string): string {
  return nomeArquivoFopag(competencia);
}

/** Fórmula sempre com o valor calculado junto (leitura sem recalcular). */
type Celula = string | number | null | { t: "n"; f: string; v: number };

/** Zero vira branco; valor ausente (fixture parcial) também. */
function valorOuBranco(v: number | undefined): number | null {
  return v ? v : null;
}

function cpfTexto(f: FopagFuncionario): string {
  const digitos = String(f.cpf ?? "").replace(/\D/g, "");
  if (!digitos || digitos.length > 11)
    throw new Error(`CPF ausente ou inválido na FOPAG: ${f.nome ?? "sem nome"}.`);
  return digitos.padStart(11, "0");
}

/** Linha A..V de um funcionário (linha = número da linha na planilha). */
function linhaCalculo(f: FopagFuncionario, linha: number): Celula[] {
  const r = f.rubricas;
  const valores = [
    r.aux_financeiro, r.tempo_servico, r.insalubridade, r.ferias_terco,
    r.ferias_normais, r.hora_extra_50, r.hora_extra_100, r.plantao,
    r.sobreaviso, r.vale_transporte, r.grat_funcao_vr, r.grat_funcao_pct,
    r.grat_nivel_superior, r.incentivos, r.aux_fin_piso,
  ].map(valorOuBranco);
  // Exceção fixa: ADN zerado (o parser já zera; aqui é garantia da exportação).
  const adn = ehExcecaoFopag(f) ? null : valorOuBranco(r.adicional_noturno);
  const totalPositivos = valores.reduce<number>((soma, v) => soma + (v ?? 0), 0);
  const totalDesconto = (r.inss ?? 0) + (r.irrf ?? 0);
  return [
    // Guia: CPF com pontuação (texto) e nome completo em maiúsculas.
    formatarCpfPontuado(cpfTexto(f)),
    nomeMaiusculas(f.nome),
    ...valores,
    { t: "n", f: `SUM(C${linha}:Q${linha})`, v: totalPositivos },
    valorOuBranco(r.inss),
    valorOuBranco(r.irrf),
    { t: "n", f: `SUM(S${linha}:T${linha})`, v: totalDesconto },
    adn,
  ];
}

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function letraColuna(indice0: number): string {
  return indice0 < 26 ? LETRAS[indice0] : `A${LETRAS[indice0 - 26]}`;
}

/** Linha de Totais: =SUM(col5:colN) nas colunas numéricas indicadas. */
function linhaTotais(
  totalColunas: number, colunasSomadas: number[], ultimaLinhaDados: number,
  dados: Celula[][],
): Celula[] {
  const linha: Celula[] = Array.from({ length: totalColunas }, () => null);
  linha[1] = "TOTAIS";
  if (ultimaLinhaDados >= 5) {
    for (const c of colunasSomadas) {
      const letra = letraColuna(c);
      const v = dados.reduce((soma, row) => {
        const celula = row[c];
        return soma + (typeof celula === "number" ? celula
          : celula && typeof celula === "object" ? celula.v : 0);
      }, 0);
      linha[c] = { t: "n", f: `SUM(${letra}5:${letra}${ultimaLinhaDados})`, v };
    }
  }
  return linha;
}

function montarAba(
  titulo: string,
  cabecalho: readonly string[],
  dados: Celula[][],
  colunasSomadas: number[],
) {
  const ultimaLinhaDados = 4 + dados.length;
  const ws = XL.utils.aoa_to_sheet([
    [titulo],
    [],
    [],
    [...cabecalho],
    ...dados,
    linhaTotais(cabecalho.length, colunasSomadas, ultimaLinhaDados, dados),
  ]);
  ws["!cols"] = cabecalho.map((_, i) => ({ wch: i === 0 ? 18 : i === 1 ? 42 : 16 }));
  // CPF pontuado como texto e valores monetários com zero em branco.
  for (let linha = 5; linha <= ultimaLinhaDados + 1; linha++) {
    const celulaCpf = ws[`A${linha}`];
    if (celulaCpf) celulaCpf.z = "@";
    for (let c = 2; c < cabecalho.length; c++) {
      const celula = ws[`${letraColuna(c)}${linha}`];
      if (celula && (typeof celula.v === "number" || celula.f)) celula.z = FORMATO_MOEDA_ZERO_BRANCO;
    }
  }
  return ws;
}

export type OpcoesPlanilhaFopagPdf = {
  /**
   * true = conferência fechada (diferença R$ 0,00): o arquivo sai sem o
   * rótulo RASCUNHO. Quando omitido, é conferido se nenhum funcionário tem
   * divergência. Divergência ou rubrica não reconhecida nunca bloqueia a
   * geração — apenas mantém o rótulo RASCUNHO.
   */
  conferido?: boolean;
};

/**
 * Gera o CALCULO_PISO_FOPAG_MM_AAAA.xlsx (2 abas) a partir das extrações dos
 * 3 PDFs. CPF repetido entre documentos é contabilizado uma única vez
 * (primeira ocorrência), como na exceção fixa.
 */
export function criarPlanilhaFopagPdf(
  extracoes: FopagExtracao[],
  competencia: string,
  opcoes: OpcoesPlanilhaFopagPdf = {},
): Uint8Array {
  const cpfs = new Set<string>();
  const funcionarios: FopagFuncionario[] = [];
  for (const e of extracoes) {
    for (const f of e.funcionarios) {
      const id = cpfTexto(f);
      if (cpfs.has(id)) continue;
      cpfs.add(id);
      funcionarios.push(f);
    }
  }

  const conferido =
    opcoes.conferido ?? funcionarios.every((f) => f.divergencias.length === 0);
  const titulo = conferido
    ? `CALCULO PISO FOPAG — COMPETÊNCIA ${competencia}`
    : `RASCUNHO PARA CONFERENCIA — FOPAG COMPETÊNCIA ${competencia} — VALIDAR DIVERGÊNCIAS`;

  const dadosCalculo = funcionarios.map((f, i) => linhaCalculo(f, 5 + i));
  const dadosDetalhe = funcionarios.map((f, i) => {
    const linha = 5 + i;
    const r = f.rubricas;
    return [
      ...linhaCalculo(f, linha),
      valorOuBranco(r.salario_base),
      valorOuBranco(r.total_proventos_folha),
      valorOuBranco(r.total_descontos_folha),
      valorOuBranco(r.valor_liquido_folha),
      // Conferência exata: Salário Base + R + V − Total de Proventos do PDF.
      // Na exceção fixa o V foi zerado por regra (conferência feita no parser
      // com o ADN original), por isso a diferença fica em branco.
      ehExcecaoFopag(f) ? null : {
        t: "n" as const,
        f: `(W${linha}+R${linha}+V${linha})-X${linha}`,
        v: (r.salario_base ?? 0) +
          [r.aux_financeiro, r.tempo_servico, r.insalubridade, r.ferias_terco,
            r.ferias_normais, r.hora_extra_50, r.hora_extra_100, r.plantao,
            r.sobreaviso, r.vale_transporte, r.grat_funcao_vr, r.grat_funcao_pct,
            r.grat_nivel_superior, r.incentivos, r.aux_fin_piso]
            .reduce<number>((soma, v) => soma + (v ?? 0), 0) +
          (r.adicional_noturno ?? 0) - (r.total_proventos_folha ?? 0),
      },
    ];
  });

  const colunasCV = Array.from({ length: 20 }, (_, i) => i + 2); // C..V
  const wb = XL.utils.book_new();
  XL.utils.book_append_sheet(
    wb,
    montarAba(titulo, CABECALHO_FOPAG_22, dadosCalculo, colunasCV),
    "CALCULO_PISO_ENFERMAGEM",
  );
  XL.utils.book_append_sheet(
    wb,
    montarAba(
      titulo,
      [...CABECALHO_FOPAG_22, ...CABECALHO_DETALHE_EXTRA],
      dadosDetalhe,
      [...colunasCV, 22, 23, 24, 25, 26], // + W..AA
    ),
    "FOLHA_COMPLETA_DETALHADA",
  );
  const output = XL.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(output);
}
