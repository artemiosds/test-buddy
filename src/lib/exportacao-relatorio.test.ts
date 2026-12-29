import { describe, expect, it } from "vitest";
import { avisoExportacaoParcial, podeExportarRelatorio } from "./exportacao-relatorio";

describe("exportação de relatório", () => {
  it("exige relatorio.exportar próprio; visualizar não basta", () => {
    expect(podeExportarRelatorio({ isMaster: true, has: () => false })).toBe(true);
    expect(podeExportarRelatorio({ has: (c) => c === "relatorio.exportar" })).toBe(true);
    expect(podeExportarRelatorio({ has: (c) => c === "relatorio.visualizar" })).toBe(false);
    expect(podeExportarRelatorio({})).toBe(false);
  });

  it("avisa página × total só quando parcial", () => {
    expect(avisoExportacaoParcial({ exportados: 50, total: 132 }))
      .toBe("A exportação leva só os 50 registro(s) nesta página, de 132 no total do filtro.");
    expect(avisoExportacaoParcial({ exportados: 20, total: 35, rotuloParcial: "já carregados" }))
      .toContain("já carregados");
    expect(avisoExportacaoParcial({ exportados: 132, total: 132 })).toBeNull();
    expect(avisoExportacaoParcial({ exportados: 10, total: null })).toBeNull();
    expect(avisoExportacaoParcial({ exportados: 10 })).toBeNull();
  });
});
