import { describe, expect, it } from "vitest";
import {
  agruparResultadosBusca,
  correspondeBuscaTela,
  escaparTermoIlike,
  termoBuscaValido,
  type ResultadoBuscaGlobal,
} from "./busca-global";

describe("busca global — regras puras", () => {
  it("só consulta registros com pelo menos 2 caracteres úteis", () => {
    expect(termoBuscaValido("a")).toBe(false);
    expect(termoBuscaValido("  ")).toBe(false);
    expect(termoBuscaValido("an")).toBe(true);
    expect(termoBuscaValido(" UBS ")).toBe(true);
  });

  it("escapa curingas e separadores do ilike/or", () => {
    expect(escaparTermoIlike("100%_a,b(c)")).toBe("100 a b c");
    expect(escaparTermoIlike("  Maria   Silva ")).toBe("Maria Silva");
  });

  it("acha a tela pelo nome simples e também pelo nome antigo", () => {
    expect(correspondeBuscaTela("/competencias", "Meses da folha", "Dia a dia", "competencia")).toBe(true);
    expect(correspondeBuscaTela("/competencias", "Meses da folha", "Dia a dia", "mes folha")).toBe(true);
    expect(correspondeBuscaTela("/", "Início", "Dia a dia", "resumo estrutural")).toBe(true);
    expect(correspondeBuscaTela("/administracao", "Administração do sistema", "Administração", "governanca")).toBe(true);
    expect(correspondeBuscaTela("/frequencias", "Folhas de frequência", "Dia a dia", "piso")).toBe(false);
  });

  it("agrupa resultados na ordem profissionais, unidades, setores, cargos, funções, documentos", () => {
    const resultados: ResultadoBuscaGlobal[] = [
      { tipo: "documento", id: "1", titulo: "Ofício", detalhe: "", to: "/documentos-emitidos" },
      { tipo: "profissional", id: "2", titulo: "Ana", detalhe: "", to: "/profissionais/$id" },
      { tipo: "unidade", id: "3", titulo: "UBS Centro", detalhe: "", to: "/unidades/$id" },
    ];
    expect(agruparResultadosBusca(resultados).map((g) => g.tipo)).toEqual([
      "profissional",
      "unidade",
      "documento",
    ]);
  });
});
