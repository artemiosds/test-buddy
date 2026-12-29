import { describe, expect, it } from "vitest";
import { calcularTempoAnaliseRetificacao } from "@/lib/retificacao-tempo-analise";
import type { EventoCicloRetificacao } from "@/lib/frequencia-retificacao";
import type { ItemTempoAnaliseRetificacao } from "@/lib/retificacao-tempo-analise";

const items: ItemTempoAnaliseRetificacao[] = [
  { id: "aprovada", etapa: "retificacao_concluida" },
  { id: "devolvida-novamente", etapa: "nova_devolucao" },
  {
    id: "aguardando",
    etapa: "reenviada_aguardando_rh",
    ultimaMovimentacao: { data: "2026-12-12T00:00:00.000Z" },
  },
];

const eventos: EventoCicloRetificacao[] = [
  { frequencia_id: "aprovada", status_novo: "devolvida", created_at: "2026-12-01T00:00:00.000Z" },
  { frequencia_id: "aprovada", status_novo: "enviada", created_at: "2026-12-03T00:00:00.000Z" },
  { frequencia_id: "aprovada", status_novo: "em_analise", created_at: "2026-12-03T02:00:00.000Z" },
  { frequencia_id: "aprovada", status_novo: "aprovada", created_at: "2026-12-05T00:00:00.000Z" },
  { frequencia_id: "devolvida-novamente", status_novo: "com_pendencias", created_at: "2026-12-01T00:00:00.000Z" },
  { frequencia_id: "devolvida-novamente", status_novo: "enviada", created_at: "2026-12-02T00:00:00.000Z" },
  { frequencia_id: "devolvida-novamente", status_novo: "com_pendencias", created_at: "2026-12-06T00:00:00.000Z" },
  { frequencia_id: "aguardando", status_novo: "devolvida", created_at: "2026-12-10T00:00:00.000Z" },
  { frequencia_id: "aguardando", status_novo: "enviada", created_at: "2026-12-12T00:00:00.000Z" },
  { frequencia_id: "aguardando", status_novo: "em_analise", created_at: "2026-12-12T01:00:00.000Z" },
  // Primeiro envio, sem devolução prévia, não pode ser medido como retificação.
  { frequencia_id: "fora-do-ciclo", status_novo: "enviada", created_at: "2026-12-01T00:00:00.000Z" },
  { frequencia_id: "fora-do-ciclo", status_novo: "aprovada", created_at: "2026-12-02T00:00:00.000Z" },
];

describe("tempo de análise do RH após reenvio", () => {
  it("mede ciclos concluídos, conserva o primeiro reenvio e identifica a fila atual", () => {
    const resultado = calcularTempoAnaliseRetificacao(
      items,
      eventos,
      new Date("2026-12-14T00:00:00.000Z"),
    );

    expect(resultado.ciclosAnalisados).toBe(2);
    expect(resultado.mediaDias).toBe(3);
    expect(resultado.medianaDias).toBe(3);
    expect(resultado.aguardandoAnalise).toBe(1);
    expect(resultado.maiorEsperaAtualDias).toBe(2);
  });

  it("ignora durações com datas inválidas, negativas e eventos fora do escopo", () => {
    const resultado = calcularTempoAnaliseRetificacao(
      [{ id: "f1", etapa: "retificacao_concluida" }],
      [
        { frequencia_id: "f1", status_novo: "devolvida", created_at: "2026-12-04T00:00:00.000Z" },
        { frequencia_id: "f1", status_novo: "enviada", created_at: "data-invalida" },
        { frequencia_id: "f1", status_novo: "aprovada", created_at: "2026-12-03T00:00:00.000Z" },
        { frequencia_id: "outra", status_novo: "devolvida", created_at: "2026-12-01T00:00:00.000Z" },
      ],
      new Date("2026-12-10T00:00:00.000Z"),
    );

    expect(resultado.ciclosAnalisados).toBe(0);
    expect(resultado.mediaDias).toBeNull();
    expect(resultado.medianaDias).toBeNull();
    expect(resultado.aguardandoAnalise).toBe(0);
    expect(resultado.maiorEsperaAtualDias).toBeNull();
  });

  it("usa a data já exibida no cartão como fallback para fila sem evento de reenvio", () => {
    const resultado = calcularTempoAnaliseRetificacao(
      [{
        id: "fallback",
        etapa: "reenviada_aguardando_rh",
        ultimaMovimentacao: { data: "2026-12-13T00:00:00.000Z" },
      }],
      [
        { frequencia_id: "fallback", status_novo: "devolvida", created_at: "2026-12-10T00:00:00.000Z" },
      ],
      new Date("2026-12-14T00:00:00.000Z"),
    );

    expect(resultado.aguardandoAnalise).toBe(1);
    expect(resultado.maiorEsperaAtualDias).toBe(1);
  });
});
