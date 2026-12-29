import { describe, expect, it } from "vitest";
import { linhaPossuiLancamentoQueEvitaAlertaDias } from "./frequencia-pre-envio";

describe("linhaPossuiLancamentoQueEvitaAlertaDias", () => {
  it.each([
    "atestado",
    "faltas_injustificadas",
    "dias_falta",
    "ferias",
    "licenca_premio",
    "ferias_integral",
    "plantoes_extras",
    "plantoes",
    "sobreaviso",
  ])("reconhece lançamento positivo na coluna %s", (campo) => {
    expect(linhaPossuiLancamentoQueEvitaAlertaDias({ [campo]: "30" })).toBe(true);
  });

  it("aceita valores numéricos com vírgula decimal", () => {
    expect(linhaPossuiLancamentoQueEvitaAlertaDias({ ferias: "30,0" })).toBe(true);
  });

  it("não considera zero, vazio ou valor inválido como lançamento", () => {
    expect(linhaPossuiLancamentoQueEvitaAlertaDias({
      ferias: "0",
      licenca_premio: "",
      ferias_integral: null,
      plantoes_extras: "texto",
      sobreaviso: "-1",
    })).toBe(false);
  });

  it("trata linha ausente com segurança", () => {
    expect(linhaPossuiLancamentoQueEvitaAlertaDias(null)).toBe(false);
  });
});
