import { describe, it, expect } from "vitest";
import { validarEnvioColetivo, folhaFinal } from "./folha-protecao-operacional";
describe("proteção de envio e escrita", () => {
  it("exige confirmação explícita do lote exato", () => {
    expect(() => validarEnvioColetivo(undefined, ["a", "b"])).toThrow();
    expect(() => validarEnvioColetivo(["a"], ["a", "b"])).toThrow();
    expect(() => validarEnvioColetivo(["a", "b"], ["a"])).toThrow();
    expect(() => validarEnvioColetivo(["b", "a"], ["a", "b"])).not.toThrow();
  });
  it("reconhece estados finais, sem bloquear reabertura legítima", () => {
    expect(folhaFinal("aprovada")).toBe(true);
    expect(folhaFinal("arquivada")).toBe(true);
    expect(folhaFinal("em_analise")).toBe(false);
    expect(folhaFinal("devolvida")).toBe(false);
  });
});
