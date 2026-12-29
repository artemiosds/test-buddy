import { describe, expect, it } from "vitest";
import {
  compararConjuntos,
  compararLinhas,
  compararValor,
  competenciaAnteriorDe,
  formatarVariacaoPct,
  linhasExportacaoComparativo,
  parseCompetencia,
  rotuloMesAnterior,
} from "./comparativo-relatorios";

describe("compararValor", () => {
  it("calcula diferença e variação", () => {
    expect(compararValor(110, 100)).toEqual({
      atual: 110, anterior: 100, diferenca: 10, variacaoPct: 10,
    });
    expect(compararValor(90, 100).variacaoPct).toBe(-10);
  });
  it("anterior zero: variação indefinida, nunca infinita", () => {
    expect(compararValor(5, 0).variacaoPct).toBeNull();
    expect(compararValor(5, 0).diferenca).toBe(5);
  });
  it("anterior ausente não vira zero", () => {
    expect(compararValor(5, null)).toEqual({
      atual: 5, anterior: null, diferenca: null, variacaoPct: null,
    });
  });
});

describe("compararConjuntos", () => {
  const atual = [{ id: "1", v: 10 }, { id: "2", v: 20 }, { id: "3", v: 30 }];
  const anterior = [{ id: "1", v: 10 }, { id: "2", v: 25 }, { id: "4", v: 40 }];
  it("entraram, saíram, mudaram e sem mudança", () => {
    const r = compararConjuntos(atual, anterior, (i) => i.id, (a, b) => a.v !== b.v);
    expect(r.temAnterior).toBe(true);
    expect(r.entraram.map((i) => i.id)).toEqual(["3"]);
    expect(r.sairam.map((i) => i.id)).toEqual(["4"]);
    expect(r.mudaram.map((i) => i.atual?.id)).toEqual(["2"]);
    expect(r.semMudanca).toBe(1);
    expect(r.totalAtual).toBe(3);
    expect(r.totalAnterior).toBe(3);
  });
  it("sem mês anterior não presume que todos entraram", () => {
    const r = compararConjuntos(atual, null, (i) => i.id);
    expect(r.temAnterior).toBe(false);
    expect(r.entraram).toEqual([]);
    expect(r.totalAnterior).toBeNull();
  });
});

describe("competência anterior", () => {
  it("janeiro volta para dezembro do ano anterior", () => {
    expect(competenciaAnteriorDe(1, 2027)).toEqual({ mes: 12, ano: 2026 });
    expect(competenciaAnteriorDe(12, 2026)).toEqual({ mes: 11, ano: 2026 });
  });
  it("reconhece os formatos do sistema", () => {
    expect(parseCompetencia("2026-12")).toEqual({ mes: 12, ano: 2026 });
    expect(parseCompetencia("12/2026")).toEqual({ mes: 12, ano: 2026 });
    expect(parseCompetencia("Dezembro/2026")).toEqual({ mes: 12, ano: 2026 });
    expect(parseCompetencia("julho 2026")).toEqual({ mes: 7, ano: 2026 });
    expect(parseCompetencia("sem data")).toBeNull();
    expect(rotuloMesAnterior("01/2027")).toBe("dezembro/2026");
  });
});

describe("apresentação e exportação", () => {
  it("formata variação com sinal pt-BR", () => {
    expect(formatarVariacaoPct(12.5)).toBe("+12,5%");
    expect(formatarVariacaoPct(-3)).toBe("−3,0%");
    expect(formatarVariacaoPct(null)).toBe("—");
  });
  it("linhas de exportação na ordem da tela, sem base declarada", () => {
    const linhas = compararLinhas([
      { rotulo: "Ativos", atual: 886, anterior: 883 },
      { rotulo: "Piso", atual: 10, anterior: null, formato: "moeda" },
    ]);
    const exp = linhasExportacaoComparativo(linhas, "dezembro/2026", "novembro/2026");
    expect(exp[0]).toEqual({
      Indicador: "Ativos", "dezembro/2026": 886, "novembro/2026": 883,
      "Diferença": 3, "Variação %": 0.3,
    });
    expect(exp[1]["novembro/2026"]).toBe("sem base");
  });
});
