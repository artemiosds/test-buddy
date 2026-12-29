import { describe, expect, it } from "vitest";
import {
  compararFolhaMesAnterior,
  compararPisoMesAnterior,
  rotuloMudancaFolha,
  rotuloProfissionalPiso,
  type LinhaFolhaComparativo,
  type LinhaPisoComparativo,
} from "./comparativo-piso-folha";

const piso = (
  nome: string,
  cpf: string,
  unidade: string,
  compl: number,
  final: number,
): LinhaPisoComparativo => ({
  nome,
  cpf,
  unidade,
  piso_complementacao: compl,
  valor_final: final,
});

describe("compararPisoMesAnterior", () => {
  const anterior = [
    piso("Ana", "111", "UBS A", 100, 1000),
    piso("Ana", "111", "UBS B", 50, 500), // segundo vínculo, mesmo profissional
    piso("Beto", "222", "UBS A", 0, 900),
    piso("Caio", "333", "UBS A", 200, 1200),
  ];
  const atual = [
    piso("Ana", "111", "UBS A", 120, 1020),
    piso("Ana", "111", "UBS B", 50, 500),
    piso("Beto", "222", "UBS A", 0, 900),
    piso("Dora", "444", "UBS B", 300, 1500),
  ];

  it("agrega registros, distintos e valores; entraram/saíram/mudaram por profissional", () => {
    const r = compararPisoMesAnterior(atual, anterior);
    const porRotulo = Object.fromEntries(r.linhas.map((l) => [l.rotulo, l]));
    expect(porRotulo["Profissionais (registros)"]).toMatchObject({ atual: 4, anterior: 4, diferenca: 0 });
    expect(porRotulo["Profissionais distintos"]).toMatchObject({ atual: 3, anterior: 3 });
    expect(porRotulo["Complementação total"]).toMatchObject({ atual: 470, anterior: 350, diferenca: 120 });
    expect(porRotulo["Complementação — UBS A"]).toMatchObject({ atual: 120, anterior: 300 });
    expect(porRotulo["Complementação — UBS B"]).toMatchObject({ atual: 350, anterior: 50 });
    expect(r.conjuntos.entraram.map((p) => p.nome)).toEqual(["Dora"]);
    expect(r.conjuntos.sairam.map((p) => p.nome)).toEqual(["Caio"]);
    expect(r.conjuntos.mudaram.map((m) => m.atual?.nome)).toEqual(["Ana"]);
    expect(r.conjuntos.semMudanca).toBe(1);
  });

  it("rótulo da lista não traz CPF nem valor individual", () => {
    const r = compararPisoMesAnterior(atual, anterior);
    const rotulo = rotuloProfissionalPiso(r.conjuntos.entraram[0]);
    expect(rotulo).toBe("Dora — UBS B");
    expect(rotulo).not.toContain("444");
    expect(rotulo).not.toContain("300");
  });

  it("mês anterior ausente é sem base, nunca zero nem 'entraram todos'", () => {
    const r = compararPisoMesAnterior(atual, null);
    expect(r.conjuntos.temAnterior).toBe(false);
    expect(r.conjuntos.entraram).toEqual([]);
    expect(r.linhas.every((l) => l.anterior === null && l.diferenca === null)).toBe(true);
  });

  it("unidade única no recorte não repete linha por unidade", () => {
    const r = compararPisoMesAnterior(
      [piso("Ana", "111", "UBS A", 100, 1000)],
      [piso("Ana", "111", "UBS A", 90, 990)],
    );
    expect(r.linhas.some((l) => l.rotulo.startsWith("Complementação —"))).toBe(false);
  });
});

const folha = (
  id: string,
  nome: string,
  unidade: string,
  dias: number,
  he: number,
  adn = 0,
): LinhaFolhaComparativo => ({
  tipo: "efetivos",
  profissional_id: id,
  profissional_nome: nome,
  unidade_nome: unidade,
  diasTrabalhados: dias,
  heTotal: he,
  adn,
});

describe("compararFolhaMesAnterior", () => {
  const totaisAtual = { folhas: 10, profissionais: 3, dias: 62, faltas: 2, horasExtras: 30, aprovadas: 8, pendentes: 2 };
  const totaisAnterior = { folhas: 9, profissionais: 3, dias: 60, faltas: 4, horasExtras: 25, aprovadas: 9, pendentes: 0 };
  const anterior = [folha("1", "Ana", "UBS A", 20, 10), folha("2", "Beto", "UBS A", 20, 5), folha("3", "Caio", "UBS B", 20, 10)];
  const atual = [folha("1", "Ana", "UBS A", 22, 10), folha("1", "Ana", "UBS B", 0, 2, 3), folha("2", "Beto", "UBS A", 20, 5), folha("4", "Dora", "UBS B", 20, 15)];

  it("totais e entraram/saíram/mudaram dias-horas somando unidades", () => {
    const r = compararFolhaMesAnterior(atual, anterior, totaisAtual, totaisAnterior);
    const porRotulo = Object.fromEntries(r.linhas.map((l) => [l.rotulo, l]));
    expect(porRotulo["Folhas"]).toMatchObject({ atual: 10, anterior: 9, diferenca: 1 });
    expect(porRotulo["Dias trabalhados"].variacaoPct).toBeCloseTo(3.333, 2);
    expect(r.conjuntos.entraram.map((p) => p.nome)).toEqual(["Dora"]);
    expect(r.conjuntos.sairam.map((p) => p.nome)).toEqual(["Caio"]);
    expect(r.conjuntos.mudaram.map((m) => m.atual?.nome)).toEqual(["Ana"]);
    expect(r.conjuntos.semMudanca).toBe(1);
    const mudanca = r.conjuntos.mudaram[0];
    expect(rotuloMudancaFolha(mudanca.atual!, mudanca.anterior!)).toBe(
      "Ana — UBS A, UBS B · dias 20 → 22 · horas 10 → 15",
    );
  });

  it("sem base: anterior null nas linhas e listas vazias", () => {
    const r = compararFolhaMesAnterior(atual, null, totaisAtual, null);
    expect(r.conjuntos.temAnterior).toBe(false);
    expect(r.conjuntos.entraram).toEqual([]);
    expect(r.linhas.every((l) => l.anterior === null)).toBe(true);
  });
});
