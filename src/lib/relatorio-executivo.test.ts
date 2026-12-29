import { describe, expect, it } from "vitest";
import { resumirSlaPendencias, taxaAprovacaoFolhas } from "./relatorio-executivo";

describe("relatório executivo", () => {
  it("taxa de aprovação é folhas aprovadas sobre total de folhas", () => {
    expect(taxaAprovacaoFolhas(7, 10)).toBe(70);
    expect(taxaAprovacaoFolhas(10, 10)).toBe(100);
    expect(taxaAprovacaoFolhas(0, 10)).toBe(0);
    expect(taxaAprovacaoFolhas(0, 0)).toBeNull();
    expect(taxaAprovacaoFolhas(undefined, 10)).toBeNull();
  });

  it("SLA conta abertas/resolvidas/atrasadas e TMR sobre todas as linhas", () => {
    const agora = new Date("2026-12-28T12:00:00-03:00");
    const r = resumirSlaPendencias(
      [
        { status: "resolvida", categoria: "folha", aberta_em: "2026-12-20T12:00:00-03:00", resolvida_em: "2026-12-21T12:00:00-03:00", prazo: "2026-12-22T12:00:00-03:00" },
        { status: "resolvida", categoria: "folha", aberta_em: "2026-12-20T12:00:00-03:00", resolvida_em: "2026-12-23T12:00:00-03:00", prazo: "2026-12-22T12:00:00-03:00" },
        { status: "aberta", categoria: "cadastro", aberta_em: "2026-12-27T12:00:00-03:00", prazo: "2026-12-28T00:00:00-03:00" },
        { status: "cancelada", categoria: "cadastro", aberta_em: "2026-12-27T12:00:00-03:00" },
      ],
      agora,
    );
    expect(r.total).toBe(4);
    expect(r.resolvidas).toBe(2);
    expect(r.abertas).toBe(1);
    expect(r.atrasadas).toBe(2);
    expect(r.noPrazo).toBe(1);
    expect(r.tmr).toBe(48);
    expect(r.porCategoria).toEqual([
      { name: "folha", value: 2 },
      { name: "cadastro", value: 2 },
    ]);
  });
});
