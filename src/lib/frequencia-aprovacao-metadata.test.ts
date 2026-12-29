import { describe, expect, it } from "vitest";
import { reconciliarAprovacaoPorLinhas } from "./frequencia-aprovacao-metadata";

describe("reconciliação dos carimbos de aprovação do cabeçalho", () => {
  it("promove quando todas as linhas estão aprovadas e herda a última decisão real", () => {
    expect(reconciliarAprovacaoPorLinhas({
      statusAtual: "rascunho",
      emRetificacao: false,
      evento: "LINHA_ATUALIZADA",
      dataAprovacaoAtual: null,
      aprovadoPorAtual: null,
      linhas: [
        { status_linha: "aprovada", analisado_em: "2026-10-06T20:10:00Z", analisado_por: "user-a" },
        { status_linha: "aprovada", analisado_em: "2026-10-06T20:15:00Z", analisado_por: "user-b" },
        { status_linha: "aprovada", analisado_em: "2026-10-06T20:12:00Z", analisado_por: "user-c" },
      ],
    })).toEqual({
      status: "aprovada",
      dataAprovacao: "2026-10-06T20:15:00Z",
      aprovadoPor: "user-b",
    });
  });

  it("preserva carimbos já registrados no cabeçalho", () => {
    expect(reconciliarAprovacaoPorLinhas({
      statusAtual: "aprovada",
      emRetificacao: false,
      evento: "FOLHA_APROVADA",
      dataAprovacaoAtual: "2026-10-06T19:00:00Z",
      aprovadoPorAtual: "user-original",
      linhas: [{ status_linha: "aprovada", analisado_em: "2026-10-06T20:15:00Z", analisado_por: "user-line" }],
    })).toEqual({
      status: "aprovada",
      dataAprovacao: "2026-10-06T19:00:00Z",
      aprovadoPor: "user-original",
    });
  });

  it("não promove conjunto com linhas pendentes ou sem linhas", () => {
    const base = {
      statusAtual: "rascunho",
      emRetificacao: false,
      evento: "LINHA_ATUALIZADA",
      dataAprovacaoAtual: null,
      aprovadoPorAtual: null,
    };
    expect(reconciliarAprovacaoPorLinhas({
      ...base,
      linhas: [{ status_linha: "aprovada" }, { status_linha: "pendente" }],
    })).toEqual({ status: "rascunho", dataAprovacao: null, aprovadoPor: null });
    expect(reconciliarAprovacaoPorLinhas({ ...base, linhas: [] })).toEqual({
      status: "rascunho", dataAprovacao: null, aprovadoPor: null,
    });
  });

  it("respeita o bloqueio de retificação fora do evento de aprovação", () => {
    expect(reconciliarAprovacaoPorLinhas({
      statusAtual: "devolvida",
      emRetificacao: true,
      evento: "LINHA_ATUALIZADA",
      dataAprovacaoAtual: null,
      aprovadoPorAtual: null,
      linhas: [{ status_linha: "aprovada", analisado_em: "2026-10-06T20:15:00Z", analisado_por: "user-a" }],
    })).toEqual({ status: "devolvida", dataAprovacao: null, aprovadoPor: null });
  });

  it("não inventa data ou autor quando o legado não gravou carimbos", () => {
    expect(reconciliarAprovacaoPorLinhas({
      statusAtual: "rascunho",
      emRetificacao: false,
      evento: "LINHA_ATUALIZADA",
      dataAprovacaoAtual: null,
      aprovadoPorAtual: null,
      linhas: [{ status_linha: "aprovada" }],
    })).toEqual({ status: "aprovada", dataAprovacao: null, aprovadoPor: null });
  });
});
