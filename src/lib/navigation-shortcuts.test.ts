import { describe, expect, it } from "vitest";
import { matchesNavigationSearch } from "./navigation-shortcuts";

describe("busca do menu e dos acessos rápidos", () => {
  it("encontra nomes sem exigir acentos ou diferença entre maiúsculas e minúsculas", () => {
    expect(matchesNavigationSearch("Sala de Situação", "Gestão da Saúde", "sala situacao")).toBe(true);
    expect(matchesNavigationSearch("Sala de Situação", "Gestão da Saúde", "situacao   sala")).toBe(true);
    expect(matchesNavigationSearch("Dashboard Executivo", "Gestão da Saúde", "DASHBOARD EXECUTIVO")).toBe(true);
  });

  it("também considera o grupo e não retorna resultados para termos diferentes", () => {
    expect(matchesNavigationSearch("Quadro de Lotação", "Gestão da Saúde", "gestao da saude")).toBe(true);
    expect(matchesNavigationSearch("Quadro de Lotação", "Gestão da Saúde", "folha de pagamento")).toBe(false);
  });

  it("trata consulta vazia como ausência de filtro", () => {
    expect(matchesNavigationSearch("Qualquer acesso", "Operação", "  ")).toBe(true);
  });
});
