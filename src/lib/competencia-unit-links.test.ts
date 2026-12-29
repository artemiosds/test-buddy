import { describe, expect, it } from "vitest";
import { classificarVinculosUnidade } from "./competencia-unit-links";

describe("vinculações de unidade à competência", () => {
  it("não recria nem altera vínculos que já estão ativos", () => {
    expect(classificarVinculosUnidade(["u1", "u1", "u2"], ["u1"], [])).toEqual({
      jaAtivas: ["u1"],
      restauradas: [],
      novas: ["u2"],
    });
  });

  it("identifica vínculos restaurados e novos sem duplicar unidades", () => {
    expect(classificarVinculosUnidade(
      ["u1", "u2", "u3", "u2"],
      ["u1"],
      ["u2"],
    )).toEqual({
      jaAtivas: ["u1"],
      restauradas: ["u2"],
      novas: ["u3"],
    });
  });

  it("prioriza vínculo ativo mesmo quando ele também aparece no conjunto restaurável", () => {
    expect(classificarVinculosUnidade(["u1"], ["u1"], ["u1"])).toEqual({
      jaAtivas: ["u1"],
      restauradas: [],
      novas: [],
    });
  });
});
