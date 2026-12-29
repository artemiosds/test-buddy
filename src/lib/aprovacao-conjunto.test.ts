import { describe, expect, it } from "vitest";
import { validarConjuntoAprovacao, type FolhaAprovacaoConjunto } from "./aprovacao-conjunto";

const grupo = (status = "enviada"): FolhaAprovacaoConjunto[] => [
  { id: "geral", tipo: "efetivos", status, setor_id: null, competencia_unidade_id: "cu-1" },
  { id: "setor-a", tipo: "efetivos", status, setor_id: "s-a", competencia_unidade_id: "cu-1" },
  { id: "setor-b", tipo: "efetivos", status, setor_id: "s-b", competencia_unidade_id: "cu-1" },
];

describe("validação de ações em envio consolidado", () => {
  it("aceita aprovação do grupo completo e homogêneo", () => {
    expect(validarConjuntoAprovacao(grupo("em_analise"), "aprovada")).toEqual({
      base: grupo("em_analise")[0],
      statusAnterior: "em_analise",
      ids: ["geral", "setor-a", "setor-b"],
    });
  });

  it("permite colocar em análise somente um conjunto enviado", () => {
    expect(validarConjuntoAprovacao(grupo(), "em_analise").statusAnterior).toBe("enviada");
    expect(() => validarConjuntoAprovacao(grupo("em_analise"), "em_analise")).toThrow(/Somente folhas enviadas/);
  });

  it("rejeita conjunto misto, unidade/tipo diferentes e ausência de folha geral", () => {
    const misto = grupo();
    misto[2] = { ...misto[2], status: "aprovada" };
    expect(() => validarConjuntoAprovacao(misto, "aprovada")).toThrow(/situações diferentes/);

    const outraUnidade = grupo();
    outraUnidade[2] = { ...outraUnidade[2], competencia_unidade_id: "cu-2" };
    expect(() => validarConjuntoAprovacao(outraUnidade, "aprovada")).toThrow(/unidades, competências ou tipos/);

    expect(() => validarConjuntoAprovacao(grupo().filter(row => row.setor_id), "aprovada")).toThrow(/folha geral/);
  });

  it("rejeita decisão parcial quando faltam folhas ativas da unidade", () => {
    const folhasParciais = grupo().slice(0, 2);
    expect(() => validarConjuntoAprovacao(folhasParciais, "aprovada", [
      "geral", "setor-a", "setor-b",
    ])).toThrow(/todas as folhas ativas/);
  });

  it("rejeita duplicidade de setor e estados finais", () => {
    const duplicado = grupo();
    duplicado[2] = { ...duplicado[2], setor_id: "s-a" };
    expect(() => validarConjuntoAprovacao(duplicado, "aprovada")).toThrow(/mesmo setor/);
    expect(() => validarConjuntoAprovacao(grupo("aprovada"), "rejeitada")).toThrow(/não está mais pendente/);
  });

  it("não permite reabrir, arquivar ou enviar um conjunto pela ação de decisão", () => {
    for (const status of ["rascunho", "enviada", "arquivada", "com_pendencias"]) {
      expect(() => validarConjuntoAprovacao(grupo(), status)).toThrow(/Ação não permitida/);
    }
  });
});
