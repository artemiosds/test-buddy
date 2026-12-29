import { describe, expect, it } from "vitest";
import { calcularAnaliseTendenciasRetificacao } from "@/lib/retificacao-tendencias";
import type { FolhaEvolucaoRetificacao, PontoEvolucaoRetificacao } from "@/lib/retificacao-evolucao";
import type { EventoCicloRetificacao } from "@/lib/frequencia-retificacao";

const pontos: PontoEvolucaoRetificacao[] = [
  { competenciaId: "c1", competencia: "10/2026", folhasEnviadas: 10, folhasDevolvidas: 1, percentualDevolucao: 10, ciclosComReenvio: 1, mediaDiasCorrecao: 4, ciclosAnalisados: 1, mediaDiasAnalise: 3, variacaoPontosPercentuais: null },
  { competenciaId: "c2", competencia: "11/2026", folhasEnviadas: 10, folhasDevolvidas: 2, percentualDevolucao: 20, ciclosComReenvio: 1, mediaDiasCorrecao: 3, ciclosAnalisados: 1, mediaDiasAnalise: 2, variacaoPontosPercentuais: 10 },
  { competenciaId: "c3", competencia: "12/2026", folhasEnviadas: 10, folhasDevolvidas: 4, percentualDevolucao: 40, ciclosComReenvio: 1, mediaDiasCorrecao: 2, ciclosAnalisados: 1, mediaDiasAnalise: 1, variacaoPontosPercentuais: 20 },
];

const folhas: FolhaEvolucaoRetificacao[] = [
  { id: "f1", competenciaId: "c1", competenciaLabel: "10/2026", unidadeId: "u1", unidadeNome: "UBS Norte", tipo: "efetivos", status: "aprovada", etapa: "retificacao_concluida", setorId: "s1", setorNome: "Enfermagem" },
  { id: "f2", competenciaId: "c2", competenciaLabel: "11/2026", unidadeId: "u1", unidadeNome: "UBS Norte", tipo: "efetivos", status: "aprovada", etapa: "retificacao_concluida", setorId: "s1", setorNome: "Enfermagem" },
  { id: "f3", competenciaId: "c3", competenciaLabel: "12/2026", unidadeId: "u1", unidadeNome: "UBS Norte", tipo: "efetivos", status: "aprovada", etapa: "retificacao_concluida", setorId: "s1", setorNome: "Enfermagem" },
  { id: "f4", competenciaId: "c1", competenciaLabel: "10/2026", unidadeId: "u2", unidadeNome: "UBS Sul", tipo: "contratados", status: "aprovada", etapa: "retificacao_concluida", setorId: "s2", setorNome: "Recepção" },
];

const eventos: EventoCicloRetificacao[] = [
  { frequencia_id: "f1", status_novo: "devolvida", created_at: "2026-10-01T00:00:00Z" },
  { frequencia_id: "f1", status_novo: "com_pendencias", created_at: "2026-10-02T00:00:00Z" },
  { frequencia_id: "f3", status_novo: "devolvida", created_at: "2026-12-01T00:00:00Z" },
  { frequencia_id: "f4", status_novo: "devolvida", created_at: "2026-10-03T00:00:00Z" },
  { frequencia_id: "fora-do-escopo", status_novo: "devolvida", created_at: "2026-11-03T00:00:00Z" },
];

describe("tendências e recorrência das retificações", () => {
  it("classifica a direção da taxa e dos tempos usando os períodos com dados válidos", () => {
    const resultado = calcularAnaliseTendenciasRetificacao(pontos, folhas, eventos);

    expect(resultado.taxaDevolucao).toMatchObject({
      direcao: "piora",
      variacao: 30,
      competenciaInicial: "10/2026",
      competenciaFinal: "12/2026",
    });
    expect(resultado.tempoCorrecao).toMatchObject({ direcao: "melhora", variacao: -2 });
    expect(resultado.tempoAnalise).toMatchObject({ direcao: "melhora", variacao: -2 });
  });

  it("identifica recorrência por unidade e setor sem duplicar devoluções nem incluir eventos fora do escopo", () => {
    const resultado = calcularAnaliseTendenciasRetificacao(pontos, folhas, eventos);

    expect(resultado.unidadesRecorrentes).toHaveLength(1);
    expect(resultado.unidadesRecorrentes[0]).toMatchObject({
      id: "u1",
      nome: "UBS Norte",
      competenciasObservadas: 3,
      competenciasComDevolucao: 2,
      folhasEnviadas: 3,
      folhasDevolvidas: 2,
      percentualDevolucao: (2 / 3) * 100,
    });
    expect(resultado.setoresRecorrentes).toHaveLength(1);
    expect(resultado.setoresRecorrentes[0].nome).toBe("Enfermagem");
  });

  it("não classifica tendência com uma única competência comparável ou sem denominador", () => {
    const semBase = calcularAnaliseTendenciasRetificacao(
      [{ ...pontos[0], folhasEnviadas: 0, percentualDevolucao: null }],
      [],
      [],
    );

    expect(semBase.periodosObservados).toBe(0);
    expect(semBase.taxaDevolucao.direcao).toBe("dados_insuficientes");
    expect(semBase.tempoCorrecao.direcao).toBe("dados_insuficientes");
  });

  it("não chama uma ocorrência isolada de recorrência", () => {
    const resultado = calcularAnaliseTendenciasRetificacao(
      pontos.slice(0, 1),
      folhas.slice(0, 1),
      eventos,
    );

    expect(resultado.unidadesRecorrentes).toHaveLength(0);
    expect(resultado.setoresRecorrentes).toHaveLength(0);
  });
});
