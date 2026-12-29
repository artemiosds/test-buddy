import { describe, expect, it } from "vitest";
import {
  dataReenvioPendenteRH,
  formatarTempoEsperaReanalise,
  nextReviewItem,
  ordenarFilaRevisao,
  type EventoFilaRevisao,
} from "./review-queue";

describe("fila inteligente de reanálise do RH", () => {
  const devolucaoEReenvio: EventoFilaRevisao[] = [
    { frequencia_id: "a", status_anterior: "em_analise", status_novo: "devolvida", created_at: "2026-12-20T08:00:00.000Z" },
    { frequencia_id: "a", status_anterior: "devolvida", status_novo: "enviada", created_at: "2026-12-21T08:00:00.000Z" },
    { frequencia_id: "a", status_anterior: "enviada", status_novo: "em_analise", created_at: "2026-12-21T09:00:00.000Z" },
  ];

  it("identifica reenvio após devolução e mantém a data do reenvio ao entrar em análise", () => {
    expect(dataReenvioPendenteRH("enviada", devolucaoEReenvio)).toBe("2026-12-21T08:00:00.000Z");
    expect(dataReenvioPendenteRH("em_analise", devolucaoEReenvio)).toBe("2026-12-21T08:00:00.000Z");
  });

  it("não classifica o primeiro envio nem folhas que já saíram da fila de análise", () => {
    expect(dataReenvioPendenteRH("enviada", [
      { frequencia_id: "b", status_anterior: "rascunho", status_novo: "enviada", created_at: "2026-12-21T08:00:00.000Z" },
    ])).toBeNull();
    expect(dataReenvioPendenteRH("devolvida", devolucaoEReenvio)).toBeNull();
    expect(dataReenvioPendenteRH("aprovada", devolucaoEReenvio)).toBeNull();
  });

  it("considera a devolução mais recente e somente a submissão posterior a ela", () => {
    const eventos = [
      ...devolucaoEReenvio,
      { frequencia_id: "a", status_anterior: "em_analise", status_novo: "com_pendencias", created_at: "2026-12-22T08:00:00.000Z" },
      { frequencia_id: "a", status_anterior: "devolvida", status_novo: "enviada", created_at: "2026-12-22T10:00:00.000Z" },
    ];
    expect(dataReenvioPendenteRH("enviada", eventos)).toBe("2026-12-22T10:00:00.000Z");
  });

  it("usa a data atual da folha somente quando o evento de reenvio não tem data", () => {
    expect(dataReenvioPendenteRH("enviada", [
      { frequencia_id: "c", status_anterior: "devolvida", status_novo: "enviada", created_at: null },
    ], "2026-12-22T10:00:00.000Z")).toBe("2026-12-22T10:00:00.000Z");
  });

  it("ordena reenvios do mais antigo para o mais recente sem reordenar a fila comum", () => {
    const items = [
      { id: "normal-1" },
      { id: "novo", reenvioEm: "2026-12-22T10:00:00.000Z" },
      { id: "normal-2" },
      { id: "antigo", reenvioEm: "2026-12-20T10:00:00.000Z" },
    ];
    expect(ordenarFilaRevisao(items).map(item => item.id))
      .toEqual(["antigo", "novo", "normal-1", "normal-2"]);
  });

  it("usa a mesma prioridade na ação de abrir próxima folha", () => {
    const items = [
      { id: "normal", status: "enviada" },
      { id: "mais-recente", status: "em_analise", reenvioEm: "2026-12-22T10:00:00.000Z" },
      { id: "mais-antiga", status: "enviada", reenvioEm: "2026-12-20T10:00:00.000Z" },
    ];
    expect(nextReviewItem(items, "mais-antiga")?.id).toBe("mais-recente");
    expect(nextReviewItem(items, "normal")).toBeUndefined();
  });

  it("formata o tempo de espera e trata data inválida", () => {
    const now = Date.parse("2026-12-22T12:00:00.000Z");
    expect(formatarTempoEsperaReanalise("2026-12-22T11:30:00.000Z", now)).toBe("há 30 min");
    expect(formatarTempoEsperaReanalise("2026-12-20T10:00:00.000Z", now)).toBe("há 2 dias e 2 h");
    expect(formatarTempoEsperaReanalise("data-invalida", now)).toBe("tempo indisponível");
  });
});
