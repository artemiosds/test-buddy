import type { EtapaCicloRetificacao, EventoCicloRetificacao } from "@/lib/frequencia-retificacao";

export type ItemTempoAnaliseRetificacao = {
  id: string;
  etapa: EtapaCicloRetificacao;
  ultimaMovimentacao?: { data: string | null } | null;
};

export type IndicadoresTempoAnaliseRetificacao = {
  ciclosAnalisados: number;
  mediaDias: number | null;
  medianaDias: number | null;
  aguardandoAnalise: number;
  maiorEsperaAtualDias: number | null;
};

const DEVOLUCOES = new Set(["devolvida", "com_pendencias"]);
const REENVIOS = new Set(["enviada", "em_analise"]);
const DAY_MS = 86_400_000;

function timestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function mediana(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Mede o intervalo entre um reenvio posterior à devolução e a decisão seguinte
 * do RH. Usa somente as folhas e os eventos recebidos do escopo atual.
 */
export function calcularTempoAnaliseRetificacao(
  items: readonly ItemTempoAnaliseRetificacao[],
  eventos: readonly EventoCicloRetificacao[],
  agora: Date = new Date(),
): IndicadoresTempoAnaliseRetificacao {
  const eventosPorFolha = new Map<string, Array<{ status: string; data: number | null }>>();
  for (const evento of eventos) {
    const atuais = eventosPorFolha.get(evento.frequencia_id) ?? [];
    atuais.push({
      status: String(evento.status_novo ?? "").trim().toLowerCase(),
      data: timestamp(evento.created_at),
    });
    eventosPorFolha.set(evento.frequencia_id, atuais);
  }

  const duracoesConcluidas: number[] = [];
  const esperasAtuais: number[] = [];
  const agoraMs = agora.getTime();

  for (const item of items) {
    const historico = [...(eventosPorFolha.get(item.id) ?? [])]
      .sort((a, b) => (a.data ?? Infinity) - (b.data ?? Infinity));
    let aguardandoReenvio = false;
    let reenvioAtivo: { data: number | null } | null = null;

    for (const evento of historico) {
      if (DEVOLUCOES.has(evento.status)) {
        if (reenvioAtivo && reenvioAtivo.data !== null &&
            evento.data !== null && evento.data >= reenvioAtivo.data) {
          duracoesConcluidas.push((evento.data - reenvioAtivo.data) / DAY_MS);
        }
        reenvioAtivo = null;
        aguardandoReenvio = true;
        continue;
      }

      if (REENVIOS.has(evento.status)) {
        // "Em análise" costuma suceder "Enviada"; conserva-se o primeiro
        // timestamp do reenvio para não encurtar artificialmente a espera.
        if (!reenvioAtivo && aguardandoReenvio) {
          reenvioAtivo = { data: evento.data };
          aguardandoReenvio = false;
        }
        continue;
      }

      if (evento.status === "aprovada" && reenvioAtivo) {
        if (reenvioAtivo.data !== null && evento.data !== null &&
            evento.data >= reenvioAtivo.data) {
          duracoesConcluidas.push((evento.data - reenvioAtivo.data) / DAY_MS);
        }
        reenvioAtivo = null;
        aguardandoReenvio = false;
      }
    }

    if (item.etapa === "reenviada_aguardando_rh") {
      const fallback = timestamp(item.ultimaMovimentacao?.data);
      const inicio = reenvioAtivo?.data ?? fallback;
      if (inicio !== null && inicio !== undefined && Number.isFinite(agoraMs) && agoraMs >= inicio) {
        esperasAtuais.push((agoraMs - inicio) / DAY_MS);
      }
    }
  }

  return {
    ciclosAnalisados: duracoesConcluidas.length,
    mediaDias: duracoesConcluidas.length
      ? duracoesConcluidas.reduce((total, dias) => total + dias, 0) / duracoesConcluidas.length
      : null,
    medianaDias: mediana(duracoesConcluidas),
    aguardandoAnalise: items.filter((item) => item.etapa === "reenviada_aguardando_rh").length,
    maiorEsperaAtualDias: esperasAtuais.length ? Math.max(...esperasAtuais) : null,
  };
}
