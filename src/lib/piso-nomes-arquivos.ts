/**
 * Nomes oficiais dos 3 arquivos do fechamento mensal do Piso da Enfermagem
 * (Guia Operacional — Piso da Enfermagem, Oriximiná/PA):
 *
 *  1. FOPAG:       CALCULO_PISO_FOPAG_MM_AAAA.xlsx
 *  2. Prestadores: PRESTADORES_ENFERMAGEM_<MES>_AAAA_COMPLETO.xlsx
 *  3. Piso final:  piso-enfermagem (MM) - <MES> AAAA.xlsx
 *
 * <MES> é o nome do mês em maiúsculas e sem acento (MARCO, não MARÇO),
 * mesma grafia já usada nos arquivos de Prestadores. A competência é aceita
 * nos formatos que o sistema usa: "2026-12", "12/2026", "12-2026" e textual
 * "Dezembro 2026" / "DEZEMBRO/2026". Sem competência reconhecível, os nomes
 * saem com os marcadores MM/MES/AAAA em vez de inventar um mês.
 */

const MESES = [
  "JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO",
  "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO",
] as const;

export type CompetenciaPiso = { mes: string; nomeMes: string; ano: string };

/** Extrai mês/ano da competência; null quando não dá para reconhecer. */
export function parseCompetenciaPiso(competencia: string | null | undefined): CompetenciaPiso | null {
  const texto = String(competencia ?? "").trim();
  if (!texto) return null;
  const iso = /^(20\d{2})-(0[1-9]|1[0-2])/.exec(texto);
  if (iso) return { ano: iso[1], mes: iso[2], nomeMes: MESES[Number(iso[2]) - 1] };
  const br = /^(0?[1-9]|1[0-2])[/_-](20\d{2})/.exec(texto);
  if (br) {
    const mes = br[1].padStart(2, "0");
    return { ano: br[2], mes, nomeMes: MESES[Number(mes) - 1] };
  }
  const semAcento = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const ano = /\b(20\d{2})\b/.exec(semAcento)?.[1];
  const indice = MESES.findIndex((m) => new RegExp(`\\b${m}\\b`).test(semAcento));
  if (ano && indice >= 0) {
    return { ano, mes: String(indice + 1).padStart(2, "0"), nomeMes: MESES[indice] };
  }
  return null;
}

/** "2026-12" -> "CALCULO_PISO_FOPAG_12_2026.xlsx". */
export function nomeArquivoFopag(competencia: string | null | undefined): string {
  const c = parseCompetenciaPiso(competencia);
  return c
    ? `CALCULO_PISO_FOPAG_${c.mes}_${c.ano}.xlsx`
    : "CALCULO_PISO_FOPAG_MM_AAAA.xlsx";
}

/** "2026-12" -> "PRESTADORES_ENFERMAGEM_DEZEMBRO_2026_COMPLETO.xlsx". */
export function nomeArquivoPrestadoresOficial(competencia: string | null | undefined): string {
  const c = parseCompetenciaPiso(competencia);
  return c
    ? `PRESTADORES_ENFERMAGEM_${c.nomeMes}_${c.ano}_COMPLETO.xlsx`
    : "PRESTADORES_ENFERMAGEM_COMPLETO.xlsx";
}

/** "2026-12" -> "piso-enfermagem (12) - DEZEMBRO 2026.xlsx". */
export function nomeArquivoPisoFinal(competencia: string | null | undefined): string {
  const c = parseCompetenciaPiso(competencia);
  return c
    ? `piso-enfermagem (${c.mes}) - ${c.nomeMes} ${c.ano}.xlsx`
    : "piso-enfermagem (MM) - MES AAAA.xlsx";
}

/**
 * CPF com pontuação para a coluna A da FOPAG (guia: "CPF com pontuação"),
 * gravado como texto. Aceita 10 ou 11 dígitos (recupera o zero à esquerda);
 * qualquer outra entrada volta só com os dígitos, sem máscara inventada.
 */
export function formatarCpfPontuado(cpf: string | null | undefined): string {
  const digitos = String(cpf ?? "").replace(/\D/g, "");
  if (digitos.length !== 10 && digitos.length !== 11) return digitos;
  const d = digitos.padStart(11, "0");
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Nome do profissional em maiúsculas, como pede a coluna B da FOPAG. */
export function nomeMaiusculas(nome: string | null | undefined): string {
  return String(nome ?? "").trim().toLocaleUpperCase("pt-BR");
}

/**
 * Formato monetário que exibe zero como branco sem apagar o valor nem a
 * fórmula da célula (zero = branco nas planilhas do Piso).
 */
export const FORMATO_MOEDA_ZERO_BRANCO = '#,##0.00;-#,##0.00;""';
