import { describe, expect, it } from "vitest";
import {
  contarBreakdownPorGrupo,
  kpisDeProfissionais,
  kpisDoBreakdown,
} from "./kpis-forca-trabalho";

describe("kpis-forca-trabalho", () => {
  it("mantém ativos, disponíveis, afastados e desligados coerentes no breakdown", () => {
    const result = kpisDoBreakdown({
      ativo: 12,
      ferias: 2,
      licenca_premio: 3,
      licenca_maternidade: 4,
      disposicao: 5,
      exoneracao_pedido: 6,
      afastado_laudo: 1,
    });

    expect(result).toEqual({
      total: 33,
      ativos: 17,
      disponiveis: 12,
      feriasLicencaPremio: 5,
      licencas: 4,
      afastados: 10,
      desligados: 6,
    });
  });

  it("agrupa situações detalhadas sem perder a distinção entre vínculo e disponibilidade", () => {
    expect(contarBreakdownPorGrupo({
      ativo: 12,
      ferias: 2,
      licenca_premio: 3,
      licenca_maternidade: 4,
      disposicao: 5,
      exoneracao_pedido: 6,
    })).toEqual({
      ativo: 12,
      ferias: 2,
      licenca: 4,
      afastado: 5,
      desligado: 6,
      feriasLicencaPremio: 3,
    });
  });

  it("prioriza situacao_funcional e usa status quando o campo está vazio", () => {
    expect(kpisDeProfissionais([
      { status: "ativo", situacao_funcional: "ferias" },
      { status: "desligado", situacao_funcional: " " },
      { status: "afastado", situacao_funcional: "" },
    ])).toEqual({
      total: 3,
      ativos: 1,
      disponiveis: 0,
      feriasLicencaPremio: 1,
      licencas: 0,
      afastados: 1,
      desligados: 1,
    });
  });
});
