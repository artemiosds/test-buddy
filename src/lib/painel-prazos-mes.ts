/**
 * Semáforo do painel de prazos do mês (módulo puro, somente leitura).
 *
 * Prazos usados são apenas os já cadastrados na competência:
 * `prazo_envio` (envio das folhas) e `prazo_analise` (análise/aprovação),
 * com corte às 23:59:59 de Brasília — mesma regra de prazo-envio-etapas.
 * O Piso da Enfermagem não tem prazo cadastrado no sistema: o semáforo dele
 * mostra somente o progresso de importação/consolidação da competência,
 * sem inventar vencimento e sem expor valores individuais.
 */
import { resumirContagemPrazo, type FaixaContagemPrazo } from "./prazo-envio-etapas";
import type { ResumoUnidade } from "./central-comando-resumo";

export type Semaforo = "verde" | "amarelo" | "vermelho" | "neutro";

export type EtapaPainel = {
  semaforo: Semaforo;
  rotulo: string;
  detalhe: string;
  /** 0–100, ou null quando não há base para progresso (ex.: sem folhas/elegíveis). */
  progresso: number | null;
};

export type PisoUnidadeResumo = {
  unidade_id: string;
  elegiveis: number;
  importados: number;
  pendentes: number;
  divergentes: number;
};

export type LinhaPainelPrazos = {
  unidadeId: string;
  nome: string;
  sigla: string | null;
  envio: EtapaPainel;
  aprovacao: EtapaPainel;
  piso: EtapaPainel | null;
  folhas: number;
  folhasAguardandoAnalise: number;
  folhasCorrecao: number;
  folhasAprovadas: number;
  pisoPendentes: number;
  pisoDivergentes: number;
  pendenciasAbertas: number | null;
  /** Menor é mais urgente; usado só para ordenar a lista. */
  urgencia: number;
};

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/** Competência do Piso é textual no banco (ex.: "Julho 2026"). */
export function competenciaTextoPiso(mes: number, ano: number): string {
  return `${MESES[mes - 1] ?? mes} ${ano}`;
}

const faixaUrgente = (faixa: FaixaContagemPrazo) =>
  faixa === "critico" || faixa === "atencao" || faixa === "proximo";

function etapaEnvio(
  u: ResumoUnidade,
  prazoEnvio: string | null,
  competenciaAberta: boolean,
  agora: Date,
): EtapaPainel {
  const progresso = u.folhas > 0 ? Math.round((u.folhasEnviadas / u.folhas) * 100) : null;
  const contagem = resumirContagemPrazo(prazoEnvio, agora);
  if (!u.pendente) {
    return {
      semaforo: "verde",
      rotulo: "Envio concluído",
      detalhe: u.folhas > 0 ? `${u.folhasEnviadas} de ${u.folhas} folha(s) enviada(s)` : "Sem folhas nesta competência",
      progresso,
    };
  }
  const base = u.folhas === 0
    ? "Nenhuma folha lançada"
    : `${u.folhasEnviadas} de ${u.folhas} folha(s) enviada(s)`;
  const correcao = u.folhasCorrecao > 0 ? ` · ${u.folhasCorrecao} em correção` : "";
  if (!competenciaAberta) {
    return { semaforo: "vermelho", rotulo: "Não enviado", detalhe: `${base}${correcao} · competência encerrada`, progresso };
  }
  if (contagem.faixa === "vencido") {
    return { semaforo: "vermelho", rotulo: "Envio em atraso", detalhe: `${base}${correcao} · ${contagem.texto.toLowerCase()}`, progresso };
  }
  if (u.folhasCorrecao > 0) {
    return { semaforo: "amarelo", rotulo: "Correção pendente", detalhe: `${base}${correcao} · ${contagem.texto.toLowerCase()}`, progresso };
  }
  if (faixaUrgente(contagem.faixa)) {
    return { semaforo: "amarelo", rotulo: "Aguardando envio", detalhe: `${base} · ${contagem.texto.toLowerCase()}`, progresso };
  }
  return {
    semaforo: "neutro",
    rotulo: "Aguardando envio",
    detalhe: contagem.faixa === "sem_prazo" ? `${base} · prazo de envio não definido` : `${base} · ${contagem.texto.toLowerCase()}`,
    progresso,
  };
}

function etapaAprovacao(
  u: ResumoUnidade,
  prazoAnalise: string | null,
  competenciaAberta: boolean,
  agora: Date,
): EtapaPainel {
  const progresso = u.folhas > 0 ? Math.round((u.folhasAprovadas / u.folhas) * 100) : null;
  const contagem = resumirContagemPrazo(prazoAnalise, agora);
  if (u.folhas > 0 && u.folhasAprovadas === u.folhas) {
    return { semaforo: "verde", rotulo: "Aprovação concluída", detalhe: `${u.folhasAprovadas} de ${u.folhas} folha(s) aprovada(s)`, progresso };
  }
  const base = u.folhas === 0
    ? "Sem folhas nesta competência"
    : `${u.folhasAprovadas} de ${u.folhas} folha(s) aprovada(s)`;
  if (u.folhasCorrecao > 0) {
    return {
      semaforo: "vermelho",
      rotulo: "Devolvida / em correção",
      detalhe: `${base} · ${u.folhasCorrecao} aguardando correção da unidade`,
      progresso,
    };
  }
  if (u.folhasAguardandoAnalise > 0) {
    const aguardando = `${u.folhasAguardandoAnalise} aguardando análise`;
    if (competenciaAberta && contagem.faixa === "vencido") {
      return { semaforo: "vermelho", rotulo: "Análise em atraso", detalhe: `${base} · ${aguardando} · prazo de análise vencido`, progresso };
    }
    if (competenciaAberta && faixaUrgente(contagem.faixa)) {
      return { semaforo: "amarelo", rotulo: "Aguardando aprovação", detalhe: `${base} · ${aguardando} · ${contagem.texto.toLowerCase()}`, progresso };
    }
    return {
      semaforo: "neutro",
      rotulo: "Aguardando aprovação",
      detalhe: contagem.faixa === "sem_prazo"
        ? `${base} · ${aguardando} · prazo de análise não definido`
        : `${base} · ${aguardando}`,
      progresso,
    };
  }
  if (!competenciaAberta && u.folhas > 0) {
    return { semaforo: "vermelho", rotulo: "Não aprovada", detalhe: `${base} · competência encerrada`, progresso };
  }
  return { semaforo: "neutro", rotulo: "Aguardando envio", detalhe: base, progresso };
}

function etapaPiso(piso: PisoUnidadeResumo | undefined): EtapaPainel {
  if (!piso || piso.elegiveis === 0) {
    return { semaforo: "neutro", rotulo: "Sem elegíveis", detalhe: "Nenhum profissional elegível nesta unidade", progresso: null };
  }
  const progresso = Math.round((piso.importados / piso.elegiveis) * 100);
  const base = `${piso.importados} de ${piso.elegiveis} elegível(is) importado(s)`;
  if (piso.importados === piso.elegiveis && piso.divergentes === 0) {
    return { semaforo: "verde", rotulo: "Piso consolidado", detalhe: base, progresso };
  }
  if (piso.divergentes > 0) {
    return { semaforo: "amarelo", rotulo: "Divergência a conferir", detalhe: `${base} · ${piso.divergentes} divergente(s)`, progresso };
  }
  if (piso.importados > 0) {
    return { semaforo: "amarelo", rotulo: "Importação parcial", detalhe: `${base} · ${piso.pendentes} pendente(s)`, progresso };
  }
  return { semaforo: "amarelo", rotulo: "Sem importação no mês", detalhe: `${base} · ${piso.pendentes} pendente(s)`, progresso };
}

const PESO: Record<Semaforo, number> = { vermelho: 0, amarelo: 1, neutro: 2, verde: 3 };

export function montarLinhasPainelPrazos(params: {
  unidades: readonly { id: string; nome: string; sigla: string | null }[];
  porUnidade: readonly ResumoUnidade[];
  pisoPorUnidade: ReadonlyMap<string, PisoUnidadeResumo> | null;
  pendenciasAbertasPorUnidade: ReadonlyMap<string, number> | null;
  prazoEnvio: string | null;
  prazoAnalise: string | null;
  competenciaStatus: string | null;
  agora?: Date;
}): LinhaPainelPrazos[] {
  const agora = params.agora ?? new Date();
  const aberta = params.competenciaStatus === "aberta" || params.competenciaStatus === "em_processamento";
  const resumoPorId = new Map(params.porUnidade.map((u) => [u.unidadeId, u]));
  const linhas = params.unidades.map((unidade) => {
    const u = resumoPorId.get(unidade.id) ?? {
      unidadeId: unidade.id, pendente: true, correcao: false, paraAprovacao: false, aprovada: false,
      folhas: 0, folhasEnviadas: 0, folhasAguardandoAnalise: 0, folhasAprovadas: 0, folhasCorrecao: 0,
    };
    const envio = etapaEnvio(u, params.prazoEnvio, aberta, agora);
    const aprovacao = etapaAprovacao(u, params.prazoAnalise, aberta, agora);
    const pisoResumo = params.pisoPorUnidade?.get(unidade.id);
    const piso = params.pisoPorUnidade ? etapaPiso(pisoResumo) : null;
    const urgencia = Math.min(PESO[envio.semaforo], PESO[aprovacao.semaforo], piso ? PESO[piso.semaforo] : 3);
    return {
      unidadeId: unidade.id,
      nome: unidade.nome,
      sigla: unidade.sigla,
      envio,
      aprovacao,
      piso,
      folhas: u.folhas,
      folhasAguardandoAnalise: u.folhasAguardandoAnalise,
      folhasCorrecao: u.folhasCorrecao,
      folhasAprovadas: u.folhasAprovadas,
      pisoPendentes: pisoResumo?.pendentes ?? 0,
      pisoDivergentes: pisoResumo?.divergentes ?? 0,
      pendenciasAbertas: params.pendenciasAbertasPorUnidade
        ? (params.pendenciasAbertasPorUnidade.get(unidade.id) ?? 0)
        : null,
      urgencia,
    };
  });
  return linhas.sort((a, b) => a.urgencia - b.urgencia || a.nome.localeCompare(b.nome, "pt-BR"));
}
