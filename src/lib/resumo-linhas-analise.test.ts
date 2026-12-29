import { describe, expect, it } from "vitest";
import { resumirLinhasAnalise } from "./resumo-linhas-analise";

describe("resumo da análise individual de frequências", () => {
  it("conta todas as situações de linha e exceções", () => {
    expect(resumirLinhasAnalise([
      { status_linha: "pendente", excecao: true },
      { status_linha: "aprovada" },
      { status_linha: "rejeitada", excecao: true },
      { status_linha: "pendente" },
    ])).toEqual({
      total: 4,
      pendentes: 2,
      aprovadas: 1,
      rejeitadas: 1,
      excecoes: 2,
    });
  });

  it("trata status desconhecido ou ausente como pendente, conforme o filtro atual", () => {
    expect(resumirLinhasAnalise([
      { status_linha: null },
      { status: "em_analise" },
      {},
    ])).toEqual({
      total: 3,
      pendentes: 3,
      aprovadas: 0,
      rejeitadas: 0,
      excecoes: 0,
    });
  });

  it("prioriza status_linha quando os dois campos estão presentes", () => {
    expect(resumirLinhasAnalise([
      { status_linha: "aprovada", status: "rejeitada" },
    ])).toMatchObject({ total: 1, aprovadas: 1, rejeitadas: 0, pendentes: 0 });
  });

  it("retorna totais zerados sem linhas", () => {
    expect(resumirLinhasAnalise([])).toEqual({
      total: 0,
      pendentes: 0,
      aprovadas: 0,
      rejeitadas: 0,
      excecoes: 0,
    });
  });
});
