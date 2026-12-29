import { describe, expect, it } from "vitest";
import { correspondeStatusAprovacao } from "./filtros-aprovacao";

describe("filtros da lista de Aprovações", () => {
  it("reconhece status aprovados novos e legados sem diferenciar maiúsculas", () => {
    expect(correspondeStatusAprovacao("aprovada", "aprovada")).toBe(true);
    expect(correspondeStatusAprovacao("APROVADO", "aprovada")).toBe(true);
    expect(correspondeStatusAprovacao("Aprovadas", "aprovada")).toBe(true);
  });

  it("mantém o filtro de pendentes alinhado ao status do cabeçalho", () => {
    expect(correspondeStatusAprovacao("ENVIADA", "pendentes")).toBe(true);
    expect(correspondeStatusAprovacao("Em_Analise", "pendentes")).toBe(true);
    expect(correspondeStatusAprovacao("rascunho", "pendentes")).toBe(false);
  });

  it("reconhece todas as correções e preserva o filtro mais restrito de pendências", () => {
    expect(correspondeStatusAprovacao("Devolvida", "correcoes")).toBe(true);
    expect(correspondeStatusAprovacao("REJEITADA", "correcoes")).toBe(true);
    expect(correspondeStatusAprovacao("com_pendencias", "com_pendencias")).toBe(true);
    expect(correspondeStatusAprovacao("rejeitada", "com_pendencias")).toBe(false);
  });

  it("mantém filtros específicos e todas as opções", () => {
    expect(correspondeStatusAprovacao(" ENVIADA ", "enviada")).toBe(true);
    expect(correspondeStatusAprovacao("qualquer", "todas")).toBe(true);
  });
});
