import { describe, expect, it } from "vitest";
import {
  indicadoresMesPendencias,
  limitesMesSaoPaulo,
  mesCorrenteSaoPaulo,
  montarComparativoPendencias,
  type HistoricoComparativoRow,
  type PendenciaComparativoRow,
} from "./pendencias-comparativo";

const AGORA = new Date("2026-12-28T15:00:00-03:00");

function pendencia(
  parcial: Partial<PendenciaComparativoRow> & { id: string },
): PendenciaComparativoRow {
  return {
    numero: parcial.id,
    titulo: `Pendência ${parcial.id}`,
    unidade_id: "unidade-1",
    status: "aberta",
    prioridade: "media",
    prazo: null,
    aberta_em: "2026-11-10T12:00:00-03:00",
    resolvida_em: null,
    cancelada_em: null,
    ...parcial,
  };
}

const ROWS: PendenciaComparativoRow[] = [
  // Criada em novembro, resolvida em dezembro (saiu no mês corrente).
  pendencia({ id: "a", status: "resolvida", resolvida_em: "2026-12-05T12:00:00-03:00", prazo: "2026-11-20" }),
  // Criada e resolvida em novembro.
  pendencia({ id: "b", status: "resolvida", resolvida_em: "2026-11-15T12:00:00-03:00" }),
  // Criada em dezembro, ainda aberta e atrasada (entrou).
  pendencia({ id: "c", aberta_em: "2026-12-02T12:00:00-03:00", prazo: "2026-12-10" }),
  // Antiga, aberta, prazo vencido em novembro (mudou de prioridade em dezembro).
  pendencia({ id: "d", aberta_em: "2026-10-05T12:00:00-03:00", prazo: "2026-11-30" }),
  // Resolvida em dezembro e reaberta: resolvida_em limpo, histórico guarda.
  pendencia({ id: "e", status: "reaberta", aberta_em: "2026-11-01T12:00:00-03:00" }),
];

const HISTORICO: HistoricoComparativoRow[] = [
  { pendencia_id: "a", acao: "resolver", status_anterior: "aberta", status_novo: "resolvida", created_at: "2026-12-05T12:00:00-03:00" },
  { pendencia_id: "d", acao: "alterar_prioridade", status_anterior: "aberta", status_novo: "aberta", created_at: "2026-12-10T12:00:00-03:00" },
  { pendencia_id: "e", acao: "resolver", status_anterior: "aberta", status_novo: "resolvida", created_at: "2026-12-08T12:00:00-03:00" },
  { pendencia_id: "e", acao: "reabrir", status_anterior: "resolvida", status_novo: "reaberta", created_at: "2026-12-09T12:00:00-03:00" },
];

describe("mesCorrenteSaoPaulo e limitesMesSaoPaulo", () => {
  it("usa o fuso de São Paulo na virada do mês", () => {
    // 01/01/2027 01:00 UTC ainda é 31/12/2026 em São Paulo.
    expect(mesCorrenteSaoPaulo(new Date("2027-01-01T01:00:00Z"))).toEqual({ mes: 12, ano: 2026 });
  });
  it("limites [início, fim) com deslocamento -03:00", () => {
    const { inicio, fim } = limitesMesSaoPaulo(12, 2026);
    expect(inicio.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(fim.toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});

describe("indicadoresMesPendencias", () => {
  it("dezembro/2026 (mês corrente, referência agora)", () => {
    expect(indicadoresMesPendencias(ROWS, HISTORICO, 12, 2026, AGORA)).toEqual({
      novas: 1,
      resolvidas: 2, // "a" pelo campo e "e" pelo histórico
      emAberto: 3, // c, d, e
      atrasadas: 2, // c e d
    });
  });
  it("novembro/2026 (estoque reconstruído ao fim do mês)", () => {
    expect(indicadoresMesPendencias(ROWS, HISTORICO, 11, 2026, AGORA)).toEqual({
      novas: 3, // a, b, e
      resolvidas: 1, // b
      emAberto: 3, // a, d, e
      atrasadas: 2, // a (prazo 20/11) e d (prazo 30/11 vencido até o fim do mês)
    });
  });
});

describe("montarComparativoPendencias", () => {
  it("linhas atual × anterior e listas entraram/saíram/mudaram", () => {
    const comp = montarComparativoPendencias(ROWS, HISTORICO, AGORA);
    expect(comp.rotuloAtual).toBe("dezembro/2026");
    expect(comp.rotuloAnterior).toBe("novembro/2026");
    expect(comp.linhas.map((l) => [l.atual, l.anterior, l.diferenca])).toEqual([
      [3, 3, 0],
      [1, 3, -2],
      [2, 1, 1],
      [2, 2, 0],
    ]);
    expect(comp.listas.entraram.map((i) => i.id)).toEqual(["c"]);
    expect(comp.listas.sairam.map((i) => i.id)).toEqual(["a", "e"]);
    // "e" saiu (resolvida) e não entra também em mudaram; só "d" mudou.
    expect(comp.listas.mudaram.map((i) => [i.id, i.detalhe])).toEqual([
      ["d", "prioridade alterada"],
    ]);
  });
});
