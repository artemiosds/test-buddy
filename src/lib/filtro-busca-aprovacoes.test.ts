import { describe, expect, it } from "vitest";
import type { FreqRow } from "@/components/aprovacoes/tipos";
import { correspondeBuscaAprovacao } from "./filtro-busca-aprovacoes";

const folhaConsolidada = {
  id: "folha-geral",
  tipo: "efetivos",
  status: "enviada",
  data_envio: null,
  total_profissionais: 5,
  competencia_unidade_id: "cu-1",
  setor_id: null,
  competencia_unidades: {
    unidade_id: "u-1",
    competencia_id: "c-1",
    unidades: { id: "u-1", nome: "Unidade de Saúde" },
    competencias: { ano: 2026, mes: 12 },
  },
  setores: null,
  consolidado: true,
  grupo_ids: ["folha-geral", "folha-setor-1", "folha-setor-2"],
} as FreqRow;

const setores = new Map([
  ["folha-setor-1", "Administração"],
  ["folha-setor-2", "Saúde da Família"],
]);

describe("busca textual da Central de Aprovações", () => {
  it("encontra setores pertencentes a uma folha consolidada", () => {
    expect(correspondeBuscaAprovacao(folhaConsolidada, "saude da familia", setores)).toBe(true);
    expect(correspondeBuscaAprovacao(folhaConsolidada, "administracao", setores)).toBe(true);
  });

  it("normaliza acentos ao pesquisar unidade e setor", () => {
    expect(correspondeBuscaAprovacao(folhaConsolidada, "unidade de saude", setores)).toBe(true);
    expect(correspondeBuscaAprovacao(folhaConsolidada, "familia", setores)).toBe(true);
  });

  it("mantém a busca por nome quando a consulta profissional encontra correspondência", () => {
    expect(correspondeBuscaAprovacao(folhaConsolidada, "maria", setores, true)).toBe(true);
  });

  it("não exibe folhas quando nenhum campo corresponde ao termo", () => {
    expect(correspondeBuscaAprovacao(folhaConsolidada, "odontologia", setores)).toBe(false);
  });

  it("considera o tipo de vínculo e permite termo vazio", () => {
    expect(correspondeBuscaAprovacao(folhaConsolidada, "efetivos", setores)).toBe(true);
    expect(correspondeBuscaAprovacao(folhaConsolidada, "   ", setores)).toBe(true);
  });
});
