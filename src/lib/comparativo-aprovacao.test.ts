import { describe, expect, it } from "vitest";
import { competenciaAnterior, compararComMesAnterior } from "./comparativo-aprovacao";

const linha = (id: string, nome: string, dias: number, he50 = 0) => ({
  profissional_id: id, nome, matricula: id, dias_trabalhados: dias, he_50: he50, he_100: 0, adicional_noturno: 0,
});

describe("compararComMesAnterior", () => {
  it("separa quem entrou, saiu, mudou dias/horas e quem não mudou", () => {
    const r = compararComMesAnterior(
      [linha("1", "Ana", 20), linha("2", "Beto", 18, 4), linha("3", "Cida", 22)],
      [linha("1", "Ana", 20), linha("2", "Beto", 20), linha("4", "Davi", 15)],
    );
    expect(r.temAnterior).toBe(true);
    expect(r.entraram.map((p) => p.nome)).toEqual(["Cida"]);
    expect(r.sairam.map((p) => p.nome)).toEqual(["Davi"]);
    expect(r.mudaram).toHaveLength(1);
    expect(r.mudaram[0]).toMatchObject({ nome: "Beto", diasAnterior: 20, diasAtual: 18, horasAnterior: 0, horasAtual: 4 });
    expect(r.semMudanca).toBe(1);
    expect(r.totalAtual).toBe(3);
    expect(r.totalAnterior).toBe(3);
    expect(r.diasAtual).toBe(60);
    expect(r.diasAnterior).toBe(55);
  });

  it("sem competência anterior não inventa entrada de todo mundo", () => {
    const r = compararComMesAnterior([linha("1", "Ana", 20)], null);
    expect(r.temAnterior).toBe(false);
    expect(r.entraram).toEqual([]);
    expect(r.totalAtual).toBe(1);
  });

  it("duplicado na mesma folha conta uma vez (última linha)", () => {
    const r = compararComMesAnterior([linha("1", "Ana", 10), linha("1", "Ana", 20)], [linha("1", "Ana", 20)]);
    expect(r.totalAtual).toBe(1);
    expect(r.semMudanca).toBe(1);
  });

  it("marca delta de dias/horas, total de diferenças e ordena pela maior mudança", () => {
    const r = compararComMesAnterior(
      [linha("1", "Ana", 21), linha("2", "Beto", 10, 8), linha("3", "Cida", 22)],
      [linha("1", "Ana", 20), linha("2", "Beto", 20), linha("4", "Davi", 15)],
    );
    expect(r.totalDiferencas).toBe(4); // Cida entrou, Davi saiu, Ana e Beto mudaram
    expect(r.mudaram.map((p) => p.nome)).toEqual(["Beto", "Ana"]);
    expect(r.mudaram[0]).toMatchObject({
      diasDelta: -10, horasDelta: 8, mudouDias: true, mudouHoras: true,
    });
    expect(r.mudaram[1]).toMatchObject({
      diasDelta: 1, horasDelta: 0, mudouDias: true, mudouHoras: false,
    });
    expect(r.entraram[0]).toMatchObject({ diasDelta: null, mudouDias: false });
    expect(r.sairam[0]).toMatchObject({ horasDelta: null, mudouHoras: false });
  });

  it("adn de contratados entra nas horas", () => {
    const r = compararComMesAnterior(
      [{ profissional_id: "1", nome: "Ana", dias_trabalhados: 20, he_50: 0, he_100: 0, adn: 6 }],
      [{ profissional_id: "1", nome: "Ana", dias_trabalhados: 20, he_50: 0, he_100: 0, adn: 0 }],
    );
    expect(r.mudaram[0]).toMatchObject({ horasAnterior: 0, horasAtual: 6 });
  });
});

describe("competenciaAnterior", () => {
  it("janeiro volta para dezembro do ano anterior", () => {
    expect(competenciaAnterior(1, 2027)).toEqual({ mes: 12, ano: 2026 });
    expect(competenciaAnterior(12, 2026)).toEqual({ mes: 11, ano: 2026 });
  });
});
