import type { EtapaCicloRetificacao, EventoCicloRetificacao } from "@/lib/frequencia-retificacao";
import { calcularIndicadoresCicloRetificacao } from "@/lib/retificacao-indicadores";
import { calcularTempoAnaliseRetificacao } from "@/lib/retificacao-tempo-analise";
import { calcularProporcoesDevolucaoRetificacao } from "@/lib/retificacao-proporcoes";

export type CompetenciaEvolucaoRetificacao = {
  id: string;
  label: string;
};

export type FolhaEvolucaoRetificacao = {
  id: string;
  competenciaId: string;
  competenciaLabel: string;
  unidadeId: string;
  unidadeNome: string;
  tipo: "efetivos" | "contratados";
  status: string;
  etapa: EtapaCicloRetificacao;
  setorId?: string | null;
  setorNome?: string;
};

export type PontoEvolucaoRetificacao = {
  competenciaId: string;
  competencia: string;
  folhasEnviadas: number;
  folhasDevolvidas: number;
  percentualDevolucao: number | null;
  ciclosComReenvio: number;
  mediaDiasCorrecao: number | null;
  ciclosAnalisados: number;
  mediaDiasAnalise: number | null;
  variacaoPontosPercentuais: number | null;
};

/**
 * Compara até seis competências usando somente folhas e eventos já filtrados
 * pelo escopo autorizado. Volumes e percentuais ficam sempre lado a lado.
 */
export function calcularEvolucaoRetificacao(
  competencias: readonly CompetenciaEvolucaoRetificacao[],
  folhas: readonly FolhaEvolucaoRetificacao[],
  eventos: readonly EventoCicloRetificacao[],
  agora: Date = new Date(),
): PontoEvolucaoRetificacao[] {
  let percentualAnterior: number | null = null;

  return competencias.map((competencia) => {
    const folhasDaCompetencia = folhas.filter((folha) => folha.competenciaId === competencia.id);
    const idsDaCompetencia = new Set(folhasDaCompetencia.map((folha) => folha.id));
    const eventosDaCompetencia = eventos.filter((evento) => idsDaCompetencia.has(evento.frequencia_id));
    const proporcoes = calcularProporcoesDevolucaoRetificacao(
      folhasDaCompetencia.map((folha) => ({
        id: folha.id,
        unidadeId: folha.unidadeId,
        unidadeNome: folha.unidadeNome,
        tipo: folha.tipo,
      })),
      eventosDaCompetencia,
    );
    const ciclos = calcularIndicadoresCicloRetificacao(
      folhasDaCompetencia.map((folha) => ({
        id: folha.id,
        unidadeId: folha.unidadeId,
        unidadeNome: folha.unidadeNome,
        etapa: folha.etapa,
        setorNome: folha.setorNome,
      })),
      eventosDaCompetencia,
    );
    const analise = calcularTempoAnaliseRetificacao(
      folhasDaCompetencia.map((folha) => ({ id: folha.id, etapa: folha.etapa })),
      eventosDaCompetencia,
      agora,
    );
    const percentual = proporcoes.percentualGeral;
    const variacao = percentual !== null && percentualAnterior !== null
      ? percentual - percentualAnterior
      : null;
    percentualAnterior = percentual;

    return {
      competenciaId: competencia.id,
      competencia: competencia.label,
      folhasEnviadas: proporcoes.folhasEnviadas,
      folhasDevolvidas: proporcoes.folhasDevolvidas,
      percentualDevolucao: percentual,
      ciclosComReenvio: ciclos.folhasReenviadas,
      mediaDiasCorrecao: ciclos.mediaDias,
      ciclosAnalisados: analise.ciclosAnalisados,
      mediaDiasAnalise: analise.mediaDias,
      variacaoPontosPercentuais: variacao,
    };
  });
}
