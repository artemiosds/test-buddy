import { describe, expect, it } from "vitest";
import { applyFrequencyPaste, planFrequencyPaste } from "./frequency-paste";

const base = { A: { profissional_id: "A", dias: "0", he: "1", status: "rascunho", _dirty: false }, B: { profissional_id: "B", dias: "5", he: "0", status: "aprovada", _dirty: false } };
const options = { context: "mes:unidade:setor", rowId: "A", field: "dias", rowIds: ["A", "B"], fields: ["dias", "he"], rows: base,
  editable: (id: string) => id === "A", normalize: (value: string) => Number(value.replace(/\./g, "").replace(",", ".")) };

describe("prévia de colagem de frequências", () => {
  it("gera prévia sem modificar a folha e ignora linhas bloqueadas", () => {
    const plan = planFrequencyPaste({ ...options, matrix: [["20", "1,5"], ["30", "10"]] });
    expect(plan.changes).toHaveLength(2);
    expect(plan.skipped).toBe(2);
    expect(base.A.dias).toBe("0");
    const next = applyFrequencyPaste(plan, options.context, base, options.editable);
    expect(next.A).toMatchObject({ dias: 20, he: 1.5, _dirty: true, status: "rascunho" });
    expect(next.B).toBe(base.B);
  });
  it("recusa o lote inteiro após troca de competência/unidade/setores", () => {
    const plan = planFrequencyPaste({ ...options, matrix: [["20"]] });
    expect(() => applyFrequencyPaste(plan, "outro-contexto", base, options.editable)).toThrow("mudou");
    expect(base.A.dias).toBe("0");
  });
  it("recusa o lote se um valor ou uma permissão mudou desde a prévia", () => {
    const plan = planFrequencyPaste({ ...options, matrix: [["20", "10"]] });
    expect(() => applyFrequencyPaste(plan, options.context, { ...base, A: { ...base.A, he: "2" } }, options.editable)).toThrow("alterados");
    expect(() => applyFrequencyPaste(plan, options.context, base, () => false)).toThrow("alterados");
  });
  it("mantém a normalização numérica existente e marcações textuais", () => {
    const plan = planFrequencyPaste({ ...options, matrix: [["1.234", "Férias"]] });
    expect(plan.changes.map(change => change.value)).toEqual([1234, "Férias"]);
  });
  it("não inventa colunas nem linhas fora da seleção", () => {
    const plan = planFrequencyPaste({ ...options, matrix: [["1", "2", "aprovada"], ["3"], ["4"]] });
    expect(plan.changes.map(change => change.field)).toEqual(["dias", "he"]);
    expect(plan.skipped).toBe(3);
  });
});
