import { describe, expect, it } from "vitest";
import * as XNamespace from "xlsx-js-style";
import { criarPlanilhaFopagPdf, nomeArquivoFopagPdf } from "./piso-fopag-planilha-pdf";
import type { FopagExtracao, FopagFuncionario } from "./piso-fopag-parser";
const XL = ((XNamespace as unknown as { default?: typeof XNamespace }).default ?? XNamespace) as typeof XNamespace;

function funcionario(parcial: Record<string, unknown>): FopagFuncionario {
  return {
    nome: "Maria da Conceição", cargo: null, categoria: null,
    cpf: "01234567890", matricula: null,
    rubricas: { aux_financeiro: 100, adicional_noturno: 50, inss: 10, irrf: 0 },
    confianca: 1, confiancaCampos: {}, divergencias: [], correcoes: [],
    rubricasNaoReconhecidas: [], pagina: 1,
    confidence_extraction: null, confidence_validation: null, validation_status: null,
    ...parcial,
  } as unknown as FopagFuncionario;
}

describe("planilha FOPAG do guia operacional", () => {
  it("nome oficial, cabeçalho linha 4, CPF pontuado e nome em maiúsculas", () => {
    expect(nomeArquivoFopagPdf("2026-12")).toBe("CALCULO_PISO_FOPAG_12_2026.xlsx");
    const extracao: FopagExtracao = {
      competencia: "2026-12", funcionarios: [funcionario({})],
      ignorados: 0, cargosIgnorados: [], rubricasAusentes: [],
      confiancaMedia: 1, comDivergencia: 0, cpfInvalido: 0,
      confiancaMinima: 1, confiancaPorPagina: [], rubricasNormalizadas: [],
      rubricasNaoReconhecidas: [], correcoesAutomaticas: 0,
    };
    const bytes = criarPlanilhaFopagPdf([extracao], "2026-12");
    const wb = XL.read(bytes, { type: "array", cellFormula: true, cellStyles: true, cellNF: true });
    expect(wb.SheetNames).toEqual(["CALCULO_PISO_ENFERMAGEM", "FOLHA_COMPLETA_DETALHADA"]);
    const ws = wb.Sheets.CALCULO_PISO_ENFERMAGEM;
    expect(ws.A4.v).toBe("CPF");
    expect(ws.B4.v).toBe("NOME DO PROFISSIONAL");
    expect(ws.V4.v).toBe("ADN");
    // CPF com pontuação, gravado como texto; nome em maiúsculas.
    expect(ws.A5).toMatchObject({ t: "s", v: "012.345.678-90" });
    expect(ws.B5.v).toBe("MARIA DA CONCEIÇÃO");
    // Fórmulas do guia e zero em branco (IRRF zerado não vira 0).
    expect(ws.R5.f).toBe("SUM(C5:Q5)");
    expect(ws.U5.f).toBe("SUM(S5:T5)");
    expect(ws.T5?.v).toBeUndefined();
    expect(ws.V5.v).toBe(50);
    // Linha de totais logo após os dados, somando C..V.
    expect(ws.B6.v).toBe("TOTAIS");
    expect(ws.C6.f).toBe("SUM(C5:C5)");
    expect(ws.V6.f).toBe("SUM(V5:V5)");
    // Zero das fórmulas aparece em branco pelo formato da célula.
    expect(ws.R5.z).toContain('""');
    expect(ws.R5.v).toBe(100);
  });
});
