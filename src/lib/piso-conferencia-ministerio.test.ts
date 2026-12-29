import { describe, expect, it } from "vitest";
import type { FopagExtracao } from "./piso-fopag-parser";
import * as XL from "xlsx-js-style";
import {
  auditarPiso, CADASTROS_FIXOS_PISO, DE_PARA_CPF_PISO, extrairFopagPlanilha,
  extrairFopagPdf, extrairPrestadores, exportarPisoConferido,
  type OrigemPiso, type PendenciaPiso,
} from "./piso-conferencia-ministerio";

function livro(nome: string, rows: unknown[][]) {
  const wb = XL.utils.book_new();
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet(rows), nome);
  return wb;
}
const cpf1 = "01234567890";
const cpf2 = "09876543210";
const cpf3 = "11122233344";
const fopag = () => livro("CALCULO_PISO_ENFERMAGEM", [
  ["CALCULO PISO ENFERMAGEM - Competência 09/2026"],
  [],
  [],
  ["CPF", "NOME DO PROFISSIONAL", "AUX. FINANC.", "TEMPO DE SERV.", "INSALUBRIDADE",
   "1/3 FÉRIAS", "FÉRIAS NORMAS", "HR. EX. 50%", "HR. EX.100%", "PLANTÃO",
   "SOBREAVISOS", "VALE TRANSP.", "GRAT. FUN VR", "GRAT. FUN %VB",
   "GRAT. NIVEL SUP.", "INCENTIVOS", "AUX. FIN. PISO", "TOTAL  POSITIVOS",
   "INSS", "IRRF", "TOTAL DESCONTO", "ADN"],
  [cpf1, "PROFISSIONAL FOPAG", 100, 20, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
   null, 30, 10, null, 15],
]);
const prest = () => livro("CONSOLIDADO_GERAL", [
  ["PRESTADORES DE SERVIÇO - Competência 09/2026"],
  [], [], ["UNIDADE", "NOME", "C.P.F.", "CARGO", "DIAS", "BASE", "INSALUBRIDADE",
    "H.E.", "AD.NOTURNO", "PLANTÃO", "BRUTO", "ISS (5%)", "INCENTIVO",
    "GRAT. INCENTIVO", "AUX. TRANSP.", "TOTAL FINAL"],
  ["UBS", "PROFISSIONAL UBS", cpf2, "ENFERMEIRO", 30, 3000, 500, 200, 100, 0,
   null, null, 2068.79, 50, 20, null],
]);
const CABECALHO_MODELO = ["CPF PROFISSIONAL", "CNES EMPREGADOR", "CBO", "JORNADA SEMANAL (CARGA HORARIA)",
   "SALÁRIO BASE (MENSAL)", "INSALUBRIDADE", "ADICIONAL NOTURNO", "ENCARGO PATRONAL",
   "ENCARGO TRABALHISTA", "VANTAGEM FIXA (VFPG)", "VANTAGEM VARIÁVEL (VPVT)"];
const ministerio = (id2 = cpf2, linhasExtras: unknown[][] = []) => livro("PisoEnfermagem", [
  CABECALHO_MODELO,
  [cpf1, "0123456", "322230", 40, 1600, 320, null, 250, null, null, null],
  [id2, "0999888", "223565", 40, 3000, 500, null, 480, null, null, null],
  ...linhasExtras,
]);

describe("conciliação do modelo original do Ministério", () => {
  function analisar(modelo = ministerio(), competencia = "2026-09",
    extras: { prestadoresExtras?: OrigemPiso[];
      definicoesNovos?: Record<string, object> } = {}) {
    const pendencias: PendenciaPiso[] = [];
    const f = extrairFopagPlanilha(fopag(), pendencias);
    const p = extrairPrestadores(prest(), pendencias);
    const resultado = auditarPiso({ fopag: f.fontes,
      prestadores: [...p.fontes, ...(extras.prestadoresExtras ?? [])],
      modelo, competencia, competenciaFopag: f.competencia,
      competenciaPrestadores: p.competencia, pendencias,
      definicoesNovos: extras.definicoesNovos as never });
    return { resultado, modelo };
  }

  it("cruza por CPF, calcula G/I/K e fecha o checklist em R$ 0,00", () => {
    const { resultado } = analisar();
    expect(resultado.pendencias.filter(p => p.tipo === "bloqueio")).toHaveLength(0);
    expect(resultado.encontrados).toBe(2);
    expect(resultado.valores.get(2)).toEqual({ g: 15, i: 40, k: 170 });
    // Fórmula única H+J+M+N+O: 200 + 0 + 2068,79 + 50 + 20.
    expect(resultado.valores.get(3)).toEqual({ g: 100, i: 190, k: 2338.79 });
    // G = ADN FOPAG (15) + AD.NOTURNO Prestadores (100);
    // I = TOTAL DESCONTO FOPAG (40) + ISS Prestadores (190);
    // K = TOTAL POSITIVOS FOPAG (170) + TOTAL FINAL Prestadores (2338,79).
    expect(resultado.checklist).toEqual({
      g: { origem: 115, gravado: 115, diferenca: 0 },
      i: { origem: 230, gravado: 230, diferenca: 0 },
      k: { origem: 2508.79, gravado: 2508.79, diferenca: 0 },
      ok: true,
    });
    expect(resultado.entraSai).toEqual({
      entraram: 0, sairam: 0, fixosPreservados: 0, pendenciasNovos: [],
    });
  });

  it("preserva CPF, CNES, CBO, base e encargo patronal do modelo", () => {
    const { resultado, modelo } = analisar();
    const antes = ["A2", "B2", "C2", "D2", "E2", "F2", "H2", "J2"]
      .map(addr => modelo.Sheets.PisoEnfermagem[addr]?.v);
    const bytes = exportarPisoConferido(modelo, resultado);
    expect(bytes.byteLength).toBeGreaterThan(1000);
    const depois = ["A2", "B2", "C2", "D2", "E2", "F2", "H2", "J2"]
      .map(addr => modelo.Sheets.PisoEnfermagem[addr]?.v);
    expect(depois).toEqual(antes);
    expect(modelo.Sheets.PisoEnfermagem.A2).toMatchObject({ t: "s", v: cpf1 });
    expect(modelo.Sheets.PisoEnfermagem.G2.v).toBe(15);
    expect(modelo.Sheets.PisoEnfermagem.I3.v).toBe(190);
  });

  it("bloqueia competência divergente e não escreve o modelo", () => {
    const { resultado, modelo } = analisar(ministerio(), "2026-08");
    expect(resultado.pendencias.some(p => p.mensagem.includes("mas foi escolhida"))).toBe(true);
    expect(() => exportarPisoConferido(modelo, resultado)).toThrow(/Pendências/);
  });

  it("quem saiu do mês é removido; novo sem definição vira pendência clara e checklist não fecha", () => {
    const { resultado, modelo } = analisar(ministerio("09999999999"));
    // A linha do modelo sem origem sai; o prestador sem linha no modelo é
    // novo sem definição cadastral: pendência explicada, sem inclusão.
    expect(resultado.entraSai.sairam).toBe(1);
    expect(resultado.entraSai.entraram).toBe(0);
    expect(resultado.entraSai.pendenciasNovos).toHaveLength(1);
    expect(resultado.entraSai.pendenciasNovos[0]).toContain("faltam definições de CNES, CBO");
    expect(resultado.checklist.ok).toBe(false);
    expect(resultado.checklist.k.diferenca).toBe(-2338.79);
    expect(resultado.pendencias.some(p => p.mensagem.includes("Checklist de totais não fecha"))).toBe(true);
    expect(() => exportarPisoConferido(modelo, resultado)).toThrow();
  });

  it("inclui novo com CNES/CBO/carga/salário/insalubridade/encargo patronal definidos", () => {
    const novo: OrigemPiso = { cpf: cpf3, nome: "PROFISSIONAL NOVO",
      origem: "PRESTADORES", unidade: "CAPS",
      adicional: 10, encargo: 20, variavel: 300 };
    const { resultado, modelo } = analisar(ministerio(), "2026-09", {
      prestadoresExtras: [novo],
      definicoesNovos: { [cpf3]: { cnes: "1234567", cbo: "223565",
        cargaHoraria: 40, salarioBase: 3000, insalubridade: 600,
        encargoPatronal: 200 } },
    });
    expect(resultado.pendencias.filter(p => p.tipo === "bloqueio")).toHaveLength(0);
    expect(resultado.entraSai.entraram).toBe(1);
    expect(resultado.checklist.ok).toBe(true);
    exportarPisoConferido(modelo, resultado);
    const ws = modelo.Sheets.PisoEnfermagem;
    expect(ws.A4).toMatchObject({ t: "s", v: cpf3 });
    expect(ws.B4).toMatchObject({ t: "s", v: "1234567" });
    expect(ws.C4).toMatchObject({ t: "s", v: "223565" });
    expect(ws.D4.v).toBe(40);
    expect(ws.E4.v).toBe(3000);
    expect(ws.F4.v).toBe(600);
    expect(ws.G4.v).toBe(10);
    expect(ws.H4.v).toBe(200);
    expect(ws.I4.v).toBe(20);
    expect(ws.J4?.v).toBeUndefined(); // vantagem fixa ausente = branco
    expect(ws.K4.v).toBe(300);
  });

  it("remove do arquivo quem não está na FOPAG nem nos Prestadores do mês", () => {
    const { resultado, modelo } = analisar(ministerio(cpf2, [
      [cpf3, "1234567", "322230", 40, 2000, 400, 5, 100, 5, null, 5],
    ]));
    expect(resultado.entraSai.sairam).toBe(1);
    expect(resultado.checklist.ok).toBe(true);
    exportarPisoConferido(modelo, resultado);
    const ws = modelo.Sheets.PisoEnfermagem;
    expect(ws.A4?.v).toBeUndefined();
    expect(ws["!ref"]).toBe("A1:K3");
  });

  it("preserva cadastros fixos sem bloquear, com CNES/CBO definidos e G/I/J/K em branco no INSS", () => {
    const [denilza, luciene, teresinha] = CADASTROS_FIXOS_PISO;
    const { resultado, modelo } = analisar(ministerio(cpf2, [
      [denilza.cpf, "0000000", "000000", 40, 3000, 600, 1, 200, 1, 1, 1],
      [luciene.cpf, null, null, 40, 2000, 400, 1, 100, 1, 1, 1],
      [teresinha.cpf, "1234567", "322230", 40, 2000, 400, 9, 100, 9, 9, 9],
    ]));
    expect(resultado.pendencias.filter(p => p.tipo === "bloqueio")).toHaveLength(0);
    expect(resultado.entraSai).toMatchObject({ sairam: 0, fixosPreservados: 3 });
    expect(resultado.checklist.ok).toBe(true);
    exportarPisoConferido(modelo, resultado);
    const ws = modelo.Sheets.PisoEnfermagem;
    expect(ws.B4).toMatchObject({ t: "s", v: "cnes" in denilza ? denilza.cnes : "" });
    expect(ws.C4).toMatchObject({ t: "s", v: "cbo" in denilza ? denilza.cbo : "" });
    expect(ws.B5).toMatchObject({ t: "s", v: "cnes" in luciene ? luciene.cnes : "" });
    expect(ws.C5).toMatchObject({ t: "s", v: "cbo" in luciene ? luciene.cbo : "" });
    // Sem origem no mês, G/I/K antigos dos fixos saem (J preservado);
    // no cadastro INSS, G/I/J/K ficam em branco.
    for (const addr of ["G4", "I4", "K4", "G5", "I5", "K5"]) expect(ws[addr]?.v).toBeUndefined();
    expect(ws.J4.v).toBe(1);
    for (const addr of ["G6", "I6", "J6", "K6"]) expect(ws[addr]?.v).toBeUndefined();
    expect(ws.E6.v).toBe(2000); // demais colunas preservadas
  });

  it("aplica o de-para auditável de CPF das origens antes do cruzamento", () => {
    const [errado, correto] = Object.entries(DE_PARA_CPF_PISO)[0];
    const modelo = ministerio(cpf2, [
      [correto, "1234567", "223565", 40, 3000, 600, null, 200, null, null, null],
    ]);
    const { resultado } = analisar(modelo, "2026-09", {
      prestadoresExtras: [{ cpf: errado, nome: "PROFISSIONAL DE-PARA",
        origem: "PRESTADORES", unidade: "CER",
        adicional: 7, encargo: 8, variavel: 90 }],
    });
    expect(resultado.pendencias.filter(p => p.tipo === "bloqueio")).toHaveLength(0);
    expect(resultado.valores.get(4)).toEqual({ g: 7, i: 8, k: 90 });
    expect(resultado.pendencias.some(p => p.mensagem.includes("De-para de CPF aplicado"))).toBe(true);
    expect(resultado.checklist.ok).toBe(true);
  });

  it("valida a aba PisoEnfermagem e os cabeçalhos A–K", () => {
    const semAba = livro("Planilha1", [CABECALHO_MODELO,
      [cpf1, "0123456", "322230", 40, 1600, 320, null, 250, null, null, null]]);
    const a = analisar(semAba);
    expect(a.resultado.pendencias.some(p =>
      p.mensagem.includes('aba "PisoEnfermagem" não encontrada'))).toBe(true);
    const cabecalhoErrado = ministerio();
    cabecalhoErrado.Sheets.PisoEnfermagem.K1.v = "OUTRA COLUNA";
    const b = analisar(cabecalhoErrado);
    expect(b.resultado.pendencias.some(p =>
      p.mensagem.includes("cabeçalhos A–K incompatíveis"))).toBe(true);
    expect(() => exportarPisoConferido(cabecalhoErrado, b.resultado)).toThrow();
  });

  it("grava códigos como texto e zero como branco no modelo", () => {
    const modelo = ministerio();
    modelo.Sheets.PisoEnfermagem.B3 = { t: "n", v: 999888 };
    modelo.Sheets.PisoEnfermagem.J3 = { t: "n", v: 0 };
    const { resultado } = analisar(modelo);
    exportarPisoConferido(modelo, resultado);
    const ws = modelo.Sheets.PisoEnfermagem;
    expect(ws.B3).toMatchObject({ t: "s", v: "0999888" });
    expect(ws.J3?.v).toBeUndefined();
  });

  it("prestadores do consolidado usam a fórmula única em qualquer unidade, sem incentivo padrão", () => {
    const pendencias: PendenciaPiso[] = [];
    const wb = livro("CONSOLIDADO_GERAL", [
      ["PRESTADORES - Competência 09/2026"], [], [],
      ["UNIDADE", "NOME", "C.P.F.", "CARGO", "DIAS", "BASE", "INSALUBRIDADE",
        "H.E.", "AD.NOTURNO", "PLANTÃO", "BRUTO", "ISS (5%)", "INCENTIVO",
        "GRAT. INCENTIVO", "AUX. TRANSP.", "TOTAL FINAL"],
      ["H.M.S.D.S.", "PROFISSIONAL HMSDS", cpf2, "ENFERMEIRO", 30, 3000, 500,
        100, 200, 300, null, null, null, 50, 20, null],
    ]);
    const r = extrairPrestadores(wb, pendencias);
    // H100 + J300 + M0 (sem padrão) + N50 + O20; ISS 5% de 4100.
    expect(r.fontes[0]).toMatchObject({ adicional: 200, encargo: 205, variavel: 470 });
  });
});

describe("PDF complementar da FOPAG", () => {
  function documento(adn: number): FopagExtracao {
    return {
      competencia: "2026-06", rubricasNaoReconhecidas: [], comDivergencia: 0,
      cpfInvalido: 0, funcionarios: [{
        cpf: "12345678909", nome: "SERVIDOR EXEMPLO", divergencias: [],
        rubricas: { adicional_noturno: adn, inss: 20, irrf: 10, insalubridade: 50 },
      }],
    } as unknown as FopagExtracao;
  }

  it("não soma duas vezes o mesmo CPF e valores idênticos em PDF complementar", () => {
    const pendencias: PendenciaPiso[] = [];
    const resultado = extrairFopagPdf([documento(15), documento(15)], pendencias);
    expect(resultado.fontes).toHaveLength(1);
    expect(resultado.fontes[0].adicional).toBe(15);
    expect(pendencias.some(p => p.tipo === "bloqueio")).toBe(false);
    expect(pendencias.some(p => p.mensagem.includes("considerado apenas uma vez"))).toBe(true);
  });

  it("bloqueia divergência financeira do mesmo CPF em documentos diferentes", () => {
    const pendencias: PendenciaPiso[] = [];
    const resultado = extrairFopagPdf([documento(15), documento(200)], pendencias);
    expect(resultado.fontes).toHaveLength(1);
    expect(pendencias.some(p => p.tipo === "bloqueio" &&
      p.mensagem.includes("dados divergentes"))).toBe(true);
  });

  it("inclui 1/3 de férias, férias normais e auxílio financeiro do piso nas positivas", () => {
    const pendencias: PendenciaPiso[] = [];
    const doc = documento(15);
    Object.assign(doc.funcionarios[0].rubricas, {
      ferias_terco: 100, ferias_normais: 300, aux_fin_piso: 40,
    });
    const resultado = extrairFopagPdf([doc], pendencias);
    // insalubridade 50 + férias 100 + 300 + aux. fin. piso 40.
    expect(resultado.fontes[0].variavel).toBe(490);
  });
});
