import { describe, expect, it } from "vitest";
import { transicaoCompetenciaPermitida } from "./competencia-status";

describe("ciclo de vida da competência", () => {
  it("permite encerrar competências em elaboração e em processamento", () => {
    expect(transicaoCompetenciaPermitida("aberta", "encerrada")).toBe(true);
    expect(transicaoCompetenciaPermitida("em_processamento", "encerrada")).toBe(true);
  });

  it("permite arquivar somente uma competência encerrada", () => {
    expect(transicaoCompetenciaPermitida("encerrada", "arquivada")).toBe(true);
    expect(transicaoCompetenciaPermitida("aberta", "arquivada")).toBe(false);
    expect(transicaoCompetenciaPermitida("arquivada", "arquivada")).toBe(false);
  });

  it("permite restaurar uma competência encerrada ou arquivada com reabertura", () => {
    expect(transicaoCompetenciaPermitida("encerrada", "aberta")).toBe(true);
    expect(transicaoCompetenciaPermitida("arquivada", "aberta")).toBe(true);
  });

  it("permite retornar de processamento para aberta, mas não arquivar diretamente", () => {
    expect(transicaoCompetenciaPermitida("em_processamento", "aberta")).toBe(true);
    expect(transicaoCompetenciaPermitida("em_processamento", "arquivada")).toBe(false);
    expect(transicaoCompetenciaPermitida("aberta", "aberta")).toBe(false);
  });
});
