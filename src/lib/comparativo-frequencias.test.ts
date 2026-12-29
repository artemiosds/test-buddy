import { describe, expect, it } from "vitest";
import {
  agruparPresencas,
  compararPresencas,
  linhasPresencaPorGrupo,
  resolverCompetenciasComparativo,
  type LinhaPresencaBruta,
} from "./comparativo-frequencias";

const linha = (p: Partial<LinhaPresencaBruta>): LinhaPresencaBruta => ({
  profissionalId: "p1",
  nome: "ANA",
  unidadeId: "u1",
  unidadeNome: "UBS CENTRO",
  cargoId: "c1",
  cargoNome: "ENFERMEIRO",
  fonte: "efetivos",
  ...p,
});

describe("comparativo de frequências", () => {
  it("agrupa profissional em duas folhas sem duplicar", () => {
    const presencas = agruparPresencas([
      linha({}),
      linha({ unidadeId: "u2", unidadeNome: "HMO" }),
      linha({ profissionalId: "p2", nome: "BETO", fonte: "contratados" }),
    ]);
    expect(presencas).toHaveLength(2);
    expect(presencas[0].unidades).toEqual(["HMO", "UBS CENTRO"]);
  });

  it("entraram/saíram/mudaram por unidade e cargo da folha", () => {
    const anteriores = agruparPresencas([
      linha({}),
      linha({ profissionalId: "p2", nome: "BETO" }),
      linha({ profissionalId: "p3", nome: "CAIO" }),
    ]);
    const atuais = agruparPresencas([
      linha({ cargoId: "c2", cargoNome: "TECNICO" }),
      linha({ profissionalId: "p3", nome: "CAIO" }),
      linha({ profissionalId: "p4", nome: "DORA", fonte: "contratados" }),
    ]);
    const comp = compararPresencas(atuais, anteriores);
    expect(comp.conjuntos.entraram.map((p) => p.nome)).toEqual(["DORA"]);
    expect(comp.conjuntos.sairam.map((p) => p.nome)).toEqual(["BETO"]);
    expect(comp.conjuntos.mudaram.map((m) => m.atual?.nome)).toEqual(["ANA"]);
    expect(comp.linhas[0]).toMatchObject({ atual: 3, anterior: 3, diferenca: 0 });
  });

  it("mês anterior ausente é sem base, ninguém 'entrou'", () => {
    const comp = compararPresencas(agruparPresencas([linha({})]), null);
    expect(comp.conjuntos.temAnterior).toBe(false);
    expect(comp.conjuntos.entraram).toEqual([]);
    expect(comp.linhas[0].anterior).toBeNull();
    expect(comp.listas).toEqual([]);
  });

  it("presença por unidade conta profissional nas duas unidades", () => {
    const atuais = agruparPresencas([linha({}), linha({ unidadeId: "u2", unidadeNome: "HMO" })]);
    const linhas = linhasPresencaPorGrupo(atuais, [], "unidade");
    expect(linhas.map((l) => [l.rotulo, l.atual, l.anterior])).toEqual([
      ["Na folha — HMO", 1, 0],
      ["Na folha — UBS CENTRO", 1, 0],
    ]);
  });

  it("resolve competência atual/anterior sem pular mês inexistente", () => {
    const comps = [
      { id: "dez", mes: 12, ano: 2026 },
      { id: "nov", mes: 11, ano: 2026 },
      { id: "set", mes: 9, ano: 2026 },
    ];
    expect(resolverCompetenciasComparativo(comps, null)).toEqual({
      atual: comps[0],
      anterior: comps[1],
    });
    expect(resolverCompetenciasComparativo(comps, "nov").anterior).toBeNull();
    expect(resolverCompetenciasComparativo([], null).atual).toBeNull();
  });
});
