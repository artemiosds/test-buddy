import { describe, expect, it } from "vitest";
import { caixaAlta, caixaAltaOuNull } from "./caixa-alta";

describe("caixaAlta", () => {
  it("padroniza nome/cargo com acento e espaços", () => {
    expect(caixaAlta("  técnico  de enfermagem ")).toBe("TÉCNICO DE ENFERMAGEM");
    expect(caixaAlta("UBS Central")).toBe("UBS CENTRAL");
    expect(caixaAlta(null)).toBe("");
    expect(caixaAltaOuNull("  ")).toBeNull();
  });
});
