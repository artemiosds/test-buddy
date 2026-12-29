import { describe, expect, it } from "vitest";
import * as XNamespace from "xlsx-js-style";
import {
  nomeArquivoPrestadores, processarPrestadoresLote, UNIDADES_PRESTADORES,
} from "./piso-prestadores-lote";
import type { PendenciaPiso } from "./piso-conferencia-ministerio";
const XL = ((XNamespace as unknown as { default?: typeof XNamespace }).default ?? XNamespace) as typeof XNamespace;
function arquivo(nome:string, titulo:string, rows:unknown[][]) {
  const wb = XL.utils.book_new();
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet([[titulo],[],[],
    ["NOME","C.P.F.","CARGO","DIAS","BASE","INSALUBRIDADE","H.E.","AD.NOTURNO","PLANTÃO E SOBREAVISO","INCENTIVO","GRAT.INCENTIVO","AUX. TRANSP."],...rows]), "Planilha1");
  return {nome,workbook:wb};
}
const NOMES_ARQUIVOS: Record<string,string> = {
  "H.M.O.": "SAUDE-H.M.O.xlsx",
  "UBS_S": "SAUDE-UBS'S.xlsx",
  "H.M.S.D.S.": "SAUDE-H.M.S.D.S.xlsx",
  "CAPS": "SAUDE-CAPS.xlsx",
  "VIG_EPIDEMIOLOGICA": "DIV.NUCLEO VIG.EPIDEMIOLOGIA.xlsx",
  "CER": "CENTRO ESPECIALIZADO-CER.xlsx",
  "CTA_VIG_SAUDE": "DIV.VIG.SAUDE-CTA.xlsx",
  "PREDIO_SECRETARIA": "PREDIO SECRETARIA.xlsx",
  "SAMU_I": "SAMU I.xlsx",
  "TFD": "TFD.xlsx",
};
/** As 10 planilhas exigidas; unidades sem linhas vão só com cabeçalho (ex.: TFD). */
function dezArquivos(linhasPorCodigo: Record<string, unknown[][]> = {}, titulo = "Competência 09/2026") {
  return UNIDADES_PRESTADORES.map(u =>
    arquivo(NOMES_ARQUIVOS[u.codigo], titulo, linhasPorCodigo[u.codigo] ?? []));
}
describe("lote de Prestadores com arquivos de cada unidade", () => {
  it("aplica a fórmula única TOTAL FINAL=H+J+M+N+O em todas as unidades", () => {
    const pendencias:PendenciaPiso[]=[];
    const linha = ["Pessoa A","01234567890","ENFERMEIRO",30,3000,500,100,200,300,2068.79,50,20];
    const r=processarPrestadoresLote(dezArquivos({
      "H.M.O.": [linha],
      "H.M.S.D.S.": [["Pessoa B","09876543210","ENFERMEIRA",30,3000,500,100,200,300,2068.79,50,20]],
      "SAMU_I": [["Pessoa C","11122233344","TECNICO DE ENFERMAGEM",30,2000,400,100,200,300,0,50,20]],
    }),"2026-09",pendencias);
    expect(pendencias.filter(p=>p.tipo==="bloqueio")).toHaveLength(0);
    expect(r.unidadesFaltantes).toHaveLength(0);
    expect(r.fontes).toHaveLength(3);
    // H(100)+J(300)+M(2068,79)+N(50)+O(20), igual no H.M.O e no H.M.S.D.S.
    expect(r.fontes[0]).toMatchObject({adicional:200,encargo:205,variavel:2538.79});
    expect(r.fontes[1]).toMatchObject({adicional:200,encargo:205,variavel:2538.79});
    // SAMU também soma tudo (sem regra por unidade): 100+300+0+50+20.
    expect(r.fontes[2]).toMatchObject({variavel:470});
    expect(r.workbook.SheetNames).toContain("CONSOLIDADO_GERAL");
    expect(r.workbook.SheetNames).toContain("RESUMO_UNIDADES");
    expect(r.workbook.SheetNames).toContain("H.M.O.");
    // TFD sem enfermagem: exigido, presente no resumo, sem aba própria.
    expect(r.workbook.SheetNames).not.toContain("TFD");
    expect(r.nomeArquivo).toBe("PRESTADORES_ENFERMAGEM_SETEMBRO_2026_COMPLETO.xlsx");
    expect(nomeArquivoPrestadores("2026-12")).toBe("PRESTADORES_ENFERMAGEM_DEZEMBRO_2026_COMPLETO.xlsx");
  });
  it("não preenche incentivo padrão para enfermeiro sem incentivo na planilha", () => {
    const pendencias:PendenciaPiso[]=[];
    const r=processarPrestadoresLote(dezArquivos({
      "UBS_S": [["Pessoa C","01234567890","ENFERMEIRO",30,3000,500,100,0,0,null,50,20]],
    }),"2026-09",pendencias);
    // 100 (H) + 0 (J) + 0 (M, sem padrão) + 50 (N) + 20 (O).
    expect(r.fontes[0].variavel).toBe(170);
    const consolidado = r.workbook.Sheets.CONSOLIDADO_GERAL;
    // Incentivo (M) em branco; TOTAL FINAL (P) é fórmula real.
    expect(consolidado.M5?.v).toBeUndefined();
    expect(consolidado.P5.f).toBe("H5+J5+M5+N5+O5");
    expect(consolidado.P5.v).toBe(170);
  });
  it("exporta consolidado com cabeçalho na linha 4, fórmulas K/L/P, totais, zero=branco e CPF texto", () => {
    const pendencias:PendenciaPiso[]=[];
    const r=processarPrestadoresLote(dezArquivos({
      "CAPS": [["Pessoa D","1234567890","ENFERMEIRO",30,3000,500,0,0,0,1000,0,0]],
    }),"2026-09",pendencias);
    const ws = r.workbook.Sheets.CONSOLIDADO_GERAL;
    expect(ws.A4.v).toBe("UNIDADE");
    expect(ws.P4.v).toBe("TOTAL FINAL");
    // CPF de 10 dígitos completado para 11, como texto.
    expect(ws.C5).toMatchObject({t:"s", v:"01234567890"});
    // Zero = branco (H.E., AD.NOTURNO, PLANTÃO, GRAT., AUX.).
    for (const addr of ["H5","I5","J5","N5","O5"]) expect(ws[addr]?.v).toBeUndefined();
    expect(ws.K5.f).toBe("SUM(F5:J5)");
    expect(ws.K5.v).toBe(3500);
    expect(ws.L5.f).toBe("ROUND(K5*0.05,2)");
    expect(ws.L5.v).toBe(175);
    expect(ws.P5.f).toBe("H5+J5+M5+N5+O5");
    // Linha de totais logo após os dados.
    expect(ws.A6.v).toBe("TOTAL");
    expect(ws.K6.f).toBe("SUM(K5:K5)");
    expect(ws.P6.v).toBe(1000);
    const resumo = r.workbook.Sheets.RESUMO_UNIDADES;
    expect(resumo.A4.v).toBe("UNIDADE");
    // As 10 unidades constam no resumo + linha de total geral.
    expect(resumo.A15.v).toBe("TOTAL GERAL");
    expect(resumo.B15.v).toBe(1);
  });
  it("mantém fórmulas K/L/P mesmo com resultado zero, exibido em branco", () => {
    const pendencias:PendenciaPiso[]=[];
    const r=processarPrestadoresLote(dezArquivos({
      "TFD": [["Pessoa E","01234567890","TECNICO DE ENFERMAGEM",0,0,0,0,0,0,0,0,0]],
    }),"2026-09",pendencias);
    const ws = r.workbook.Sheets.CONSOLIDADO_GERAL;
    // Unidade com enfermagem gera aba; as demais, sem enfermagem, não.
    expect(r.workbook.SheetNames).toContain("TFD");
    expect(r.workbook.SheetNames).not.toContain("CAPS");
    for (const [addr,f] of [["K5","SUM(F5:J5)"],["L5","ROUND(K5*0.05,2)"],["P5","H5+J5+M5+N5+O5"]] as const) {
      expect(ws[addr].f).toBe(f);
      expect(ws[addr].v).toBe(0);
      // Formato esconde o zero: na tela a célula fica em branco.
      expect(ws[addr].z).toContain('""');
    }
  });
  it("bloqueia listando as unidades faltantes das 10 exigidas", () => {
    const pendencias:PendenciaPiso[]=[];
    const r=processarPrestadoresLote([
      arquivo("SAUDE-H.M.O.xlsx","Competência 09/2026",[["Pessoa A","01234567890","ENFERMEIRO",30,3000,500,100,200,300,2068.79,0,0]]),
    ],"2026-09",pendencias);
    expect(r.unidadesFaltantes).toHaveLength(9);
    expect(r.unidadesFaltantes).toContain("TFD");
    const bloqueio = pendencias.find(p=>p.tipo==="bloqueio" && p.mensagem.includes("Faltam 9 das 10"));
    expect(bloqueio?.mensagem).toContain("UBS'S");
    expect(bloqueio?.mensagem).toContain("CENTRO ESPECIALIZADO-CER");
    expect(bloqueio?.mensagem).toContain("SAMU I");
  });
  it("impede misturar títulos de agosto com competência setembro", () => {
    const pendencias:PendenciaPiso[]=[];
    processarPrestadoresLote(dezArquivos({
      "H.M.O.": [["Pessoa A","01234567890","ENFERMEIRO",30,3000,500,0,0,0,2068.79]],
    }, "AGOSTO 2026"),"2026-09",pendencias);
    expect(pendencias.some(p=>p.tipo==="bloqueio" && p.mensagem.includes("divergente"))).toBe(true);
  });
  it("bloqueia duplicação de unidade entre arquivos", () => {
    const pendencias:PendenciaPiso[]=[];
    const arquivos = dezArquivos({
      "H.M.O.": [["Pessoa A","01234567890","ENFERMEIRO",30,3000,500,0,0,0,2068.79]],
    });
    processarPrestadoresLote([...arquivos, arquivos[0]],"2026-09",pendencias);
    expect(pendencias.some(p=>p.mensagem.includes("mais de um arquivo"))).toBe(true);
  });
});
