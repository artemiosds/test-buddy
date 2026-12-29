import { describe, expect, it } from "vitest";
import {
  resumirSnapshotFinanceiro,
  resumirSalariosSnapshot,
  resumoAuditoriaFinanceira,
  rotuloAuditoriaFinanceira,
} from "./financeiro-historico";

describe("histórico de regras financeiras", () => {
  it("resume apenas os valores realmente presentes no snapshot", () => {
    expect(resumirSnapshotFinanceiro({
      financeiro: {
        salario_minimo: 1600,
        modo_horas: "unitario",
        valor_he50: 15.5,
        divisor_modo: "fixo",
        divisor_fixo: 220,
        cargos: { a: {}, b: {} },
        inss_faixas: [{ pct: 7.5 }],
      },
    })).toEqual([
      { rotulo: "Salário mínimo", valor: "R$ 1.600,00" },
      { rotulo: "Hora extra 50%", valor: "R$ 15,50 / hora" },
      { rotulo: "Divisor de horas", valor: "Fixo: 220h" },
      { rotulo: "Cargos com regra própria", valor: "2" },
      { rotulo: "Faixas de INSS", valor: "1" },
    ]);
  });

  it("formata valores numéricos em formato pt-BR e decimal", () => {
    expect(resumirSnapshotFinanceiro({
      financeiro: { salario_minimo: "1.234,56", valor_he50: "15.5", modo_horas: "unitario" },
    })).toEqual([
      { rotulo: "Salário mínimo", valor: "R$ 1.234,56" },
      { rotulo: "Hora extra 50%", valor: "R$ 15,50 / hora" },
    ]);
  });

  it("resume os salários individuais exatamente como congelados na aprovação", () => {
    expect(resumirSalariosSnapshot({
      "profissional-2": { salario_base: "2.450,75", cargo_id: "cargo-2", carga: 30 },
      "profissional-1": { salario_base: null, cargo_id: null, carga: null },
    })).toEqual([
      {
        profissionalId: "profissional-1",
        salarioBase: "Não registrado",
        cargoId: "Não registrado",
        cargaSemanal: "Não registrada",
      },
      {
        profissionalId: "profissional-2",
        salarioBase: "R$ 2.450,75",
        cargoId: "cargo-2",
        cargaSemanal: "30h",
      },
    ]);
  });

  it("não inventa valores quando o snapshot está vazio", () => {
    expect(resumirSnapshotFinanceiro({ financeiro: {} })).toEqual([]);
  });

  it("rotula os tipos de trilha financeira", () => {
    expect(rotuloAuditoriaFinanceira("folha_financeira_parametros")).toBe("Parâmetros gerais da folha");
    expect(rotuloAuditoriaFinanceira("folha_financeira_nivel_cargo")).toBe("Nível de escolaridade do cargo");
  });

  it("resume parâmetros alterados e sincronização", () => {
    expect(resumoAuditoriaFinanceira("folha_financeira_parametros", {
      parametros_alterados: ["salario_minimo", "valor_he50", "modo_horas", "iss_pct", "cargos"],
    })).toBe("Salário mínimo, Hora extra 50%, Modo de cálculo das horas, ISS e mais 1");
    expect(resumoAuditoriaFinanceira("folha_financeira_sincronizacao", {
      profissionais_atualizados: 12,
    })).toBe("12 profissional(is) atualizado(s)");
  });
});
