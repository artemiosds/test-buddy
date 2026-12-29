import type { EventoCicloRetificacao } from "@/lib/frequencia-retificacao";
import type { FolhaEvolucaoRetificacao, PontoEvolucaoRetificacao } from "@/lib/retificacao-evolucao";

export type DirecaoTendenciaRetificacao =
  | "melhora"
  | "piora"
  | "estavel"
  | "dados_insuficientes";

export type IndicadorTendenciaRetificacao = {
  direcao: DirecaoTendenciaRetificacao;
  variacao: number | null;
  valorInicial: number | null;
  valorFinal: number | null;
  competenciaInicial: string | null;
  competenciaFinal: string | null;
};

export type GrupoRecorrenciaRetificacao = {
  id: string;
  nome: string;
  competenciasObservadas: number;
  competenciasComDevolucao: number;
  folhasEnviadas: number;
  folhasDevolvidas: number;
  percentualDevolucao: number;
};

export type AnaliseTendenciasRetificacao = {
  periodosObservados: number;
  taxaDevolucao: IndicadorTendenciaRetificacao;
  tempoCorrecao: IndicadorTendenciaRetificacao;
  tempoAnalise: IndicadorTendenciaRetificacao;
  unidadesRecorrentes: GrupoRecorrenciaRetificacao[];
  setoresRecorrentes: GrupoRecorrenciaRetificacao[];
};

type AcumuladoRecorrencia = {
  nome: string;
  competencias: Set<string>;
  competenciasDevolvidas: Set<string>;
  enviadas: Set<string>;
  devolvidas: Set<string>;
};

const STATUS_DEVOLUCAO = new Set(["devolvida", "com_pendencias"]);

function tendencia(
  pontos: readonly PontoEvolucaoRetificacao[],
  selecionar: (ponto: PontoEvolucaoRetificacao) => number | null,
  menorRepresentaMelhora: boolean,
  tolerancia: number,
  exigeFolhasEnviadas = false,
): IndicadorTendenciaRetificacao {
  const validos = pontos
    .filter((ponto) => !exigeFolhasEnviadas || ponto.folhasEnviadas > 0)
    .map((ponto) => ({ ponto, valor: selecionar(ponto) }))
    .filter((item): item is { ponto: PontoEvolucaoRetificacao; valor: number } =>
      typeof item.valor === "number" && Number.isFinite(item.valor),
    );

  if (validos.length < 2) {
    return {
      direcao: "dados_insuficientes",
      variacao: null,
      valorInicial: validos[0]?.valor ?? null,
      valorFinal: validos[0]?.valor ?? null,
      competenciaInicial: validos[0]?.ponto.competencia ?? null,
      competenciaFinal: validos[0]?.ponto.competencia ?? null,
    };
  }

  const primeiro = validos[0];
  const ultimo = validos[validos.length - 1];
  const variacao = ultimo.valor - primeiro.valor;
  const direcao = Math.abs(variacao) <= tolerancia
    ? "estavel"
    : (menorRepresentaMelhora
      ? (variacao < 0 ? "melhora" : "piora")
      : (variacao > 0 ? "melhora" : "piora"));

  return {
    direcao,
    variacao,
    valorInicial: primeiro.valor,
    valorFinal: ultimo.valor,
    competenciaInicial: primeiro.ponto.competencia,
    competenciaFinal: ultimo.ponto.competencia,
  };
}

function criarGrupo(nome: string): AcumuladoRecorrencia {
  return {
    nome,
    competencias: new Set<string>(),
    competenciasDevolvidas: new Set<string>(),
    enviadas: new Set<string>(),
    devolvidas: new Set<string>(),
  };
}

function finalizarGrupos(
  grupos: Map<string, AcumuladoRecorrencia>,
): GrupoRecorrenciaRetificacao[] {
  return [...grupos.entries()]
    .map(([id, grupo]) => ({
      id,
      nome: grupo.nome,
      competenciasObservadas: grupo.competencias.size,
      competenciasComDevolucao: grupo.competenciasDevolvidas.size,
      folhasEnviadas: grupo.enviadas.size,
      folhasDevolvidas: grupo.devolvidas.size,
      percentualDevolucao: grupo.enviadas.size
        ? (grupo.devolvidas.size / grupo.enviadas.size) * 100
        : 0,
    }))
    .filter((grupo) =>
      grupo.competenciasObservadas >= 2 && grupo.competenciasComDevolucao >= 2,
    )
    .sort((a, b) =>
      b.competenciasComDevolucao - a.competenciasComDevolucao ||
      b.folhasDevolvidas - a.folhasDevolvidas ||
      b.percentualDevolucao - a.percentualDevolucao ||
      a.nome.localeCompare(b.nome, "pt-BR"),
    )
    .slice(0, 5);
}

/**
 * Resume tendências entre competências e recorrências em grupos com devolução
 * observada em pelo menos duas competências distintas. Recebe somente dados
 * previamente filtrados pelo escopo e pelos filtros operacionais da tela.
 */
export function calcularAnaliseTendenciasRetificacao(
  pontos: readonly PontoEvolucaoRetificacao[],
  folhas: readonly FolhaEvolucaoRetificacao[],
  eventos: readonly EventoCicloRetificacao[],
): AnaliseTendenciasRetificacao {
  const idsComDevolucao = new Set(
    eventos
      .filter((evento) => STATUS_DEVOLUCAO.has(String(evento.status_novo ?? "").trim().toLowerCase()))
      .map((evento) => evento.frequencia_id),
  );
  const unidades = new Map<string, AcumuladoRecorrencia>();
  const setores = new Map<string, AcumuladoRecorrencia>();

  for (const folha of folhas) {
    if (!folha.id || !folha.competenciaId || !folha.unidadeId) continue;

    const devolvida = idsComDevolucao.has(folha.id);
    const nomeUnidade = folha.unidadeNome?.trim() || "Unidade sem nome";
    const unidade = unidades.get(folha.unidadeId) ?? criarGrupo(nomeUnidade);
    unidade.competencias.add(folha.competenciaId);
    unidade.enviadas.add(folha.id);
    if (devolvida) {
      unidade.devolvidas.add(folha.id);
      unidade.competenciasDevolvidas.add(folha.competenciaId);
    }
    unidades.set(folha.unidadeId, unidade);

    const idSetor = folha.setorId?.trim();
    const chaveSetor = idSetor || `sem-setor:${folha.unidadeId}`;
    const nomeSetor = folha.setorNome?.trim() ||
      (idSetor ? "Setor sem nome" : `Sem setor · ${nomeUnidade}`);
    const setor = setores.get(chaveSetor) ?? criarGrupo(nomeSetor);
    setor.competencias.add(folha.competenciaId);
    setor.enviadas.add(folha.id);
    if (devolvida) {
      setor.devolvidas.add(folha.id);
      setor.competenciasDevolvidas.add(folha.competenciaId);
    }
    setores.set(chaveSetor, setor);
  }

  return {
    periodosObservados: pontos.filter((ponto) => ponto.folhasEnviadas > 0).length,
    taxaDevolucao: tendencia(
      pontos, (ponto) => ponto.percentualDevolucao, true, 0.5, true,
    ),
    tempoCorrecao: tendencia(
      pontos, (ponto) => ponto.mediaDiasCorrecao, true, 0.5,
    ),
    tempoAnalise: tendencia(
      pontos, (ponto) => ponto.mediaDiasAnalise, true, 0.5,
    ),
    unidadesRecorrentes: finalizarGrupos(unidades),
    setoresRecorrentes: finalizarGrupos(setores),
  };
}
