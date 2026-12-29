import { describe, expect, it } from "vitest";
import { masterPodeEditarAprovada, linhaAprovadaEditavel, statusAprovado, statusArquivado } from "./edicao-folha-aprovada";
describe("edição de folha aprovada", () => {
  it("exige perfil MASTER e autorização validada", () => {
    expect(masterPodeEditarAprovada(true, "MASTER")).toBe(true);
    expect(masterPodeEditarAprovada(true, "GESTOR")).toBe(false);
    expect(masterPodeEditarAprovada(false, "MASTER")).toBe(false);
  });
  it("reconhece estados aprovados legados e diferenças de caixa/espaço", () => {
    expect(statusAprovado("APROVADO")).toBe(true);
    expect(statusAprovado(" Aprovadas ")).toBe(true);
    expect(statusAprovado("em_analise")).toBe(false);
    expect(statusArquivado(" ARQUIVADA ")).toBe(true);
  });

  it("corrige somente registros existentes em folha aprovada, inclusive pendentes históricos", () => {
    expect(linhaAprovadaEditavel(true, true, "aprovada", "aprovada")).toBe(true);
    expect(linhaAprovadaEditavel(true, true, "pendente", "aprovada")).toBe(true);
    expect(linhaAprovadaEditavel(false, true, "aprovada", "aprovada")).toBe(false);
    expect(linhaAprovadaEditavel(true, false, "pendente", "aprovada")).toBe(false);
    expect(linhaAprovadaEditavel(true, true, "aprovada", "em_analise")).toBe(false);
    expect(linhaAprovadaEditavel(true, true, "arquivada", "aprovada")).toBe(false);
    expect(linhaAprovadaEditavel(true, true, "aprovada", "aprovada", "arquivada")).toBe(false);
  });
});
