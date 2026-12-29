import { describe, expect, it } from "vitest";
import {
  devolucaoGuiadaValida,
  extrairMotivosDevolucao,
  montarTextoDevolucao,
} from "./devolucao-guiada";

describe("montarTextoDevolucao", () => {
  it("monta motivo, o que corrigir e detalhe no texto que a unidade recebe", () => {
    const texto = montarTextoDevolucao(
      ["falta_justificativa_anexo", "dias_incorretos"],
      "Maria Silva — 22 dias, conferir escala e anexar atestado.",
    );
    // Ordem estável da lista oficial, não a ordem do clique.
    expect(texto.split("\n")[0]).toBe(
      "MOTIVO DA DEVOLUÇÃO: Dias trabalhados incorretos; Falta justificativa ou documento anexo",
    );
    expect(texto).toContain("O QUE CORRIGIR:");
    expect(texto).toContain("dias trabalhados dos profissionais citados");
    expect(texto).toContain("Anexar o documento de justificativa que falta");
    expect(texto).toContain(
      "DETALHE DO RH: Maria Silva — 22 dias, conferir escala e anexar atestado.",
    );
    expect(texto).toContain("reenvie a folha para nova análise");
  });

  it("ignora motivo desconhecido/repetido e sem motivo devolve só o detalhe", () => {
    expect(montarTextoDevolucao(["x", "x"], "  Corrigir a linha 3. ")).toBe(
      "Corrigir a linha 3.",
    );
    const texto = montarTextoDevolucao(["outro", "outro"], "Detalhe.");
    expect(texto.match(/Outro motivo/g)).toHaveLength(1);
  });
});

describe("devolucaoGuiadaValida", () => {
  it("exige motivo conhecido e detalhe", () => {
    expect(devolucaoGuiadaValida(["dias_incorretos"], "Ana, dias.")).toBe(true);
    expect(devolucaoGuiadaValida([], "Ana, dias.")).toBe(false);
    expect(devolucaoGuiadaValida(["desconhecido"], "Ana, dias.")).toBe(false);
    expect(devolucaoGuiadaValida(["dias_incorretos"], "  ")).toBe(false);
  });
});

describe("extrairMotivosDevolucao", () => {
  it("lê os motivos do texto gravado e ignora texto livre antigo", () => {
    const texto = montarTextoDevolucao(["duplicidade"], "Linha repetida.");
    expect(extrairMotivosDevolucao(texto)).toEqual(["Lançamento duplicado"]);
    expect(extrairMotivosDevolucao("Corrigir os dias da Maria.")).toEqual([]);
    expect(extrairMotivosDevolucao(null)).toEqual([]);
    expect(extrairMotivosDevolucao("MOTIVO DA DEVOLUÇÃO: inventado")).toEqual([]);
  });
});
