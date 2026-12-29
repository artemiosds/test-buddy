import { describe, expect, it } from "vitest";
import { calcularEvolucaoRetificacao, type FolhaEvolucaoRetificacao } from "@/lib/retificacao-evolucao";
import type { EventoCicloRetificacao } from "@/lib/frequencia-retificacao";

const competencias = [
  { id: "comp-1", label: "10/2026" },
  { id: "comp-2", label: "11/2026" },
];

const folhas: FolhaEvolucaoRetificacao[] = [
  { id: "a1", competenciaId: "comp-1", competenciaLabel: "10/2026", unidadeId: "u1", unidadeNome: "UBS A", tipo: "efetivos", status: "aprovada", etapa: "retificacao_concluida" },
  { id: "a2", competenciaId: "comp-1", competenciaLabel: "10/2026", unidadeId: "u1", unidadeNome: "UBS A", tipo: "contratados", status: "aprovada", etapa: "retificacao_concluida" },
  { id: "b1", competenciaId: "comp-2", competenciaLabel: "11/2026", unidadeId: "u1", unidadeNome: "UBS A", tipo: "efetivos", status: "aprovada", etapa: "retificacao_concluida" },
  { id: "b2", competenciaId: "comp-2", competenciaLabel: "11/2026", unidadeId: "u1", unidadeNome: "UBS A", tipo: "efetivos", status: "aprovada", etapa: "retificacao_concluida" },
  { id: "b3", competenciaId: "comp-2", competenciaLabel: "11/2026", unidadeId: "u1", unidadeNome: "UBS A", tipo: "contratados", status: "aprovada", etapa: "retificacao_concluida" },
  { id: "b4", competenciaId: "comp-2", competenciaLabel: "11/2026", unidadeId: "u1", unidadeNome: "UBS A", tipo: "contratados", status: "aprovada", etapa: "retificacao_concluida" },
];

const eventos: EventoCicloRetificacao[] = [
  { frequencia_id: "a1", status_novo: "devolvida", created_at: "2026-10-01T00:00:00Z" },
  { frequencia_id: "a1", status_novo: "enviada", created_at: "2026-10-03T00:00:00Z" },
  { frequencia_id: "a1", status_novo: "aprovada", created_at: "2026-10-04T00:00:00Z" },
  { frequencia_id: "b1", status_novo: "devolvida", created_at: "2026-11-01T00:00:00Z" },
  { frequencia_id: "b1", status_novo: "enviada", created_at: "2026-11-05T00:00:00Z" },
  { frequencia_id: "b1", status_novo: "aprovada", created_at: "2026-11-07T00:00:00Z" },
  { frequencia_id: "fora-do-escopo", status_novo: "devolvida", created_at: "2026-11-02T00:00:00Z" },
];

describe("evolução histórica das retificações", () => {
  it("compara taxa, volume, tempo de correção e tempo de análise por competência", () => {
    const resultado = calcularEvolucaoRetificacao(
      competencias,
      folhas,
      eventos,
      new Date("2026-11-10T00:00:00Z"),
    );

    expect(resultado).toHaveLength(2);
    expect(resultado[0]).toMatchObject({
      competencia: "10/2026",
      folhasEnviadas: 2,
      folhasDevolvidas: 1,
      percentualDevolucao: 50,
      mediaDiasCorrecao: 2,
      ciclosComReenvio: 1,
      mediaDiasAnalise: 1,
    });
    expect(resultado[1]).toMatchObject({
      competencia: "11/2026",
      folhasEnviadas: 4,
      folhasDevolvidas: 1,
      percentualDevolucao: 25,
      variacaoPontosPercentuais: -25,
      mediaDiasCorrecao: 4,
      mediaDiasAnalise: 2,
    });
  });

  it("não inventa percentual quando a competência não tem folhas enviadas", () => {
    const resultado = calcularEvolucaoRetificacao(
      [{ id: "comp-vazia", label: "12/2026" }],
      [],
      eventos,
      new Date("2026-12-01T00:00:00Z"),
    );

    expect(resultado[0].folhasEnviadas).toBe(0);
    expect(resultado[0].percentualDevolucao).toBeNull();
    expect(resultado[0].mediaDiasCorrecao).toBeNull();
    expect(resultado[0].mediaDiasAnalise).toBeNull();
  });

  it("isola folhas e eventos pela competência recebida", () => {
    const resultado = calcularEvolucaoRetificacao(
      [{ id: "comp-1", label: "10/2026" }],
      folhas,
      eventos,
      new Date("2026-10-10T00:00:00Z"),
    );

    expect(resultado).toHaveLength(1);
    expect(resultado[0].folhasEnviadas).toBe(2);
    expect(resultado[0].folhasDevolvidas).toBe(1);
  });
});
