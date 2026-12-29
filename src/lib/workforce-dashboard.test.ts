import { describe, expect, it } from "vitest";
import { buildWorkforceDashboardDistributions, formatWorkforceCompetenciaLabel, mapWorkforceDashboardIndicators } from "./workforce-dashboard";

describe("formatWorkforceCompetenciaLabel", () => {
  it("formats the selected competence as MM/YYYY", () => {
    expect(
      formatWorkforceCompetenciaLabel("comp-dec", [
        { id: "comp-dec", mes: 12, ano: 2026 },
      ]),
    ).toBe("12/2026");
  });

  it("uses the active competence when it matches the effective id", () => {
    expect(
      formatWorkforceCompetenciaLabel("comp-active", undefined, {
        id: "comp-active",
        mes: 1,
        ano: 2027,
      }),
    ).toBe("01/2027");
  });

  it("does not mislabel a missing selected lookup as the active period", () => {
    expect(formatWorkforceCompetenciaLabel("comp-unknown", [], {
      id: "comp-active",
      mes: 12,
      ano: 2026,
    })).toBe("Competência selecionada");
  });

  it("reports an undefined period when no competence is available", () => {
    expect(formatWorkforceCompetenciaLabel(null)).toBe("Não definida");
  });
});

describe("mapWorkforceDashboardIndicators", () => {
  it("maps the institutional KPI contract without recalculating values or replacing zero", () => {
    const indicators = mapWorkforceDashboardIndicators({
      total: 884,
      ativos: 884,
      disponiveis: 814,
      feriasLicencaPremio: 0,
      licencas: 0,
      afastados: 0,
      desligados: 0,
    });

    expect(indicators.map(({ key, value }) => [key, value])).toEqual([
      ["total", 884],
      ["ativos", 884],
      ["disponiveis", 814],
      ["afastados", 0],
    ]);
  });
});

describe("buildWorkforceDashboardDistributions", () => {
  it("groups the current census by unit, sector and vínculo", () => {
    const result = buildWorkforceDashboardDistributions(
      [
        { unidade_id: "u1", setor_id: "s1", unidades: { id: "u1", nome: "Unidade A", sigla: "UA" }, setores: { id: "s1", nome: "Setor 1" } },
        { unidade_id: "u1", setor_id: null, unidades: { id: "u1", nome: "Unidade A", sigla: "UA" }, setores: null },
        { unidade_id: "u2", setor_id: "s2", unidades: { id: "u2", nome: "Unidade B", sigla: null }, setores: { id: "s2", nome: "Setor 2" } },
      ],
      { Efetivos: 2, Temporários: 1, "Sem Vínculo": 0 },
    );

    expect(result.totalProfissionaisComUnidade).toBe(3);
    expect(result.porUnidade).toEqual([
      { id: "u1", label: "UA — Unidade A", total: 2 },
      { id: "u2", label: "Unidade B", total: 1 },
    ]);
    expect(result.porSetor).toEqual([
      { id: "s1", label: "Setor 1", total: 1 },
      { id: "s2", label: "Setor 2", total: 1 },
      { id: "__sem_setor__", label: "Sem setor", total: 1 },
    ]);
    expect(result.porVinculo).toEqual([
      { id: "Efetivos", label: "Efetivos", total: 2 },
      { id: "Temporários", label: "Temporários", total: 1 },
    ]);
  });

  it("handles unknown relations and empty breakdowns", () => {
    const result = buildWorkforceDashboardDistributions(
      [{ unidade_id: "u9", setor_id: null, unidades: null, setores: null }],
      {},
    );
    expect(result.porUnidade).toEqual([{ id: "u9", label: "Unidade sem identificação", total: 1 }]);
    expect(result.porSetor).toEqual([{ id: "__sem_setor__", label: "Sem setor", total: 1 }]);
    expect(result.porVinculo).toEqual([]);
  });
});
