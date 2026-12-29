import { describe, expect, it } from "vitest";
import {
  buscaCorresponde,
  competenciaAnterior,
  DIAS_MES_COMERCIAL,
  diasNoMes,
  limiteDiasCompetencia,
  planBulkLaunch,
  planCopyPreviousMonth,
  resolverAtalhoGrade,
  segmentosDestaque,
  valorZerado,
} from "./frequency-grid-bulk";

describe("busca por nome com destaque", () => {
  it("corresponde sem acento nem caixa", () => {
    expect(buscaCorresponde("jose", "José Ávila")).toBe(true);
    expect(buscaCorresponde("ÁVILA", "José Ávila")).toBe(true);
    expect(buscaCorresponde("maria", "José Ávila")).toBe(false);
    expect(buscaCorresponde("", "José Ávila")).toBe(true);
  });

  it("destaca a ocorrência mantendo o texto original acentuado", () => {
    expect(segmentosDestaque("José Ávila", "jose")).toEqual([
      { texto: "José", destaque: true },
      { texto: " Ávila", destaque: false },
    ]);
    expect(segmentosDestaque("Ana Ana", "ana")).toEqual([
      { texto: "Ana", destaque: true },
      { texto: " ", destaque: false },
      { texto: "Ana", destaque: true },
    ]);
    expect(segmentosDestaque("Ana", "zzz")).toEqual([{ texto: "Ana", destaque: false }]);
    expect(segmentosDestaque("Ana", "")).toEqual([{ texto: "Ana", destaque: false }]);
  });
});

describe("competência anterior", () => {
  const competencias = [
    { id: "jan27", ano: 2027, mes: 1 },
    { id: "dez26", ano: 2026, mes: 12 },
    { id: "out26", ano: 2026, mes: 10 },
  ];

  it("encontra o mês-calendário anterior, inclusive na virada de ano", () => {
    expect(competenciaAnterior(competencias, competencias[0])?.id).toBe("dez26");
  });

  it("não pula mês ausente fingindo ser o anterior", () => {
    expect(competenciaAnterior(competencias, competencias[1])).toBeNull();
    expect(competenciaAnterior([], competencias[0])).toBeNull();
    expect(competenciaAnterior(competencias, null)).toBeNull();
  });

  it("conta os dias do mês", () => {
    expect(diasNoMes(2026, 12)).toBe(31);
    expect(diasNoMes(2027, 2)).toBe(28);
    expect(diasNoMes(2028, 2)).toBe(29);
  });

  it("limite de dias da competência usa mês comercial de 30 dias, até 31", () => {
    expect(DIAS_MES_COMERCIAL).toBe(30);
    expect(limiteDiasCompetencia(2027, 2)).toBe(30);
    expect(limiteDiasCompetencia(2028, 2)).toBe(30);
    expect(limiteDiasCompetencia(2026, 4)).toBe(30);
    expect(limiteDiasCompetencia(2026, 12)).toBe(31);
  });
});

describe("valorZerado", () => {
  it("trata vazio, zero e texto como não lançado", () => {
    for (const valor of [null, undefined, "", "0", "0,0", 0, "Férias"]) {
      expect(valorZerado(valor)).toBe(true);
    }
    for (const valor of ["1", "0,5", 30]) {
      expect(valorZerado(valor)).toBe(false);
    }
  });
});

describe("preenchimento em lote", () => {
  const rows = {
    a: { dias_trabalhados: "0", dias_falta: "0" },
    b: { dias_trabalhados: "30", dias_falta: "1" },
    c: { dias_trabalhados: "10", dias_falta: "0" },
  };

  it("lança o mesmo valor nos selecionados editáveis e conta os demais", () => {
    const plano = planBulkLaunch({
      context: "ctx",
      rowIds: ["a", "b", "c", "sumido"],
      field: "dias_trabalhados",
      value: "30",
      rows,
      editable: (id) => id !== "c",
    });
    expect(plano.changes).toEqual([
      { rowId: "a", field: "dias_trabalhados", before: "0", value: "30" },
    ]);
    expect(plano.inalterados).toBe(1);
    expect(plano.skipped).toBe(2);
  });
});

describe("cópia do mês anterior", () => {
  const fields = ["dias_trabalhados", "he_50"];
  const rows = {
    zerado: { dias_trabalhados: "0", he_50: "0" },
    lancado: { dias_trabalhados: "20", he_50: "0" },
    pendente: { dias_trabalhados: "0", he_50: "0", _dirty: true },
    bloqueado: { dias_trabalhados: "0", he_50: "0" },
    semOrigem: { dias_trabalhados: "0", he_50: "0" },
  };
  const source = new Map([
    ["zerado", { dias_trabalhados: 30, he_50: 4 }],
    ["lancado", { dias_trabalhados: 30, he_50: 0 }],
    ["pendente", { dias_trabalhados: 30, he_50: 0 }],
    ["bloqueado", { dias_trabalhados: 30, he_50: 0 }],
  ]);
  const plano = planCopyPreviousMonth({
    context: "ctx",
    rowIds: Object.keys(rows),
    fields,
    rows,
    source,
    editable: (id) => id !== "bloqueado",
  });

  it("modo seguro só copia para quem está zerado", () => {
    expect(plano.seguro.changes).toEqual([
      { rowId: "zerado", field: "dias_trabalhados", before: "0", value: 30 },
      { rowId: "zerado", field: "he_50", before: "0", value: 4 },
    ]);
  });

  it("modo completo inclui a sobrescrita, mas nunca edição pendente nem bloqueado", () => {
    expect(plano.completo.changes.map((c) => c.rowId)).toEqual(["zerado", "zerado", "lancado"]);
    expect(plano.jaLancados).toBe(1);
    expect(plano.comEdicaoPendente).toBe(1);
    expect(plano.bloqueados).toBe(1);
    expect(plano.semOrigem).toBe(1);
    expect(plano.comOrigem).toBe(4);
  });
});

describe("atalhos de lançamento", () => {
  it("resolve Alt+D, Alt+F e Ctrl+Enter", () => {
    expect(resolverAtalhoGrade({ key: "d", altKey: true })).toBe("dias-do-mes");
    expect(resolverAtalhoGrade({ key: "F", altKey: true })).toBe("falta-mais-um");
    expect(resolverAtalhoGrade({ key: "Enter", ctrlKey: true })).toBe("copiar-acima");
    expect(resolverAtalhoGrade({ key: "Enter", metaKey: true })).toBe("copiar-acima");
  });

  it("não intercepta digitação nem atalhos do navegador", () => {
    expect(resolverAtalhoGrade({ key: "d" })).toBeNull();
    expect(resolverAtalhoGrade({ key: "Enter" })).toBeNull();
    expect(resolverAtalhoGrade({ key: "d", ctrlKey: true })).toBeNull();
    expect(resolverAtalhoGrade({ key: "Enter", altKey: true })).toBeNull();
  });
});
