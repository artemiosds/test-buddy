export type LinhaComApontamento = {
  status_linha?: unknown;
  status?: unknown;
  observacao_analise?: unknown;
  justificativa_devolucao?: unknown;
  frequencia_status?: unknown;
};

/**
 * Identifica somente apontamentos reais da análise.
 * Linhas comuns pendentes não entram no filtro: o status precisa indicar
 * rejeição/devolução ou existir justificativa explícita do avaliador.
 */
export function linhaTemApontamento(linha: unknown): boolean {
  if (!linha || typeof linha !== "object") return false;

  const registro = linha as LinhaComApontamento;
  const statusValues = [registro.status_linha, registro.status, registro.frequencia_status]
    .map((value) => String(value ?? "").trim().toLowerCase());
  if (statusValues.some((value) => ["aprovada", "aprovado", "aprovadas"].includes(value))) {
    return false;
  }
  const status = String(registro.status_linha ?? registro.status ?? "")
    .trim()
    .toLowerCase();
  return ["rejeitada", "devolvida", "com_pendencias"].includes(status) ||
    obterMotivoApontamento(registro) !== null;
}

export function contarLinhasComApontamento(linhas: readonly unknown[]): number {
  return linhas.filter(linhaTemApontamento).length;
}

/** Retorna o motivo efetivamente registrado pelo RH, sem espaços residuais. */
export function obterMotivoApontamento(linha: unknown): string | null {
  if (!linha || typeof linha !== "object") return null;

  const registro = linha as LinhaComApontamento;
  const justificativa = String(registro.justificativa_devolucao ?? "").trim();
  if (justificativa) return justificativa;

  const observacao = String(registro.observacao_analise ?? "").trim();
  return observacao || null;
}

/** Rótulos estáveis para acompanhar devolução, reenvio e resultado da nova análise. */
export function rotuloEventoRetificacao(status: unknown, statusAnterior?: unknown): string {
  const atual = String(status ?? "").trim().toLowerCase();
  const anterior = String(statusAnterior ?? "").trim().toLowerCase();
  switch (atual) {
    case "devolvida":
      return "Folha devolvida para correção";
    case "com_pendencias":
      return "Folha devolvida com pendências";
    case "enviada":
      return ["devolvida", "com_pendencias"].includes(anterior)
        ? "Folha reenviada para análise"
        : "Folha enviada para análise";
    case "em_analise":
      return "Folha em nova análise";
    case "aprovada":
      return "Nova análise concluída: folha aprovada";
    case "rejeitada":
      return "Nova análise concluída: folha rejeitada";
    default:
      return "Atualização da folha";
  }
}

/**
 * Impede o reenvio enquanto houver qualquer alteração sem confirmação real.
 * O autosave continua responsável pela fila serial e pelo retry offline.
 */
export async function confirmarPersistenciaAntesDoReenvio(
  temPendencias: () => boolean,
  flush: () => Promise<boolean>,
  filaPendente: () => boolean = temPendencias,
  // Edição _dirty fora da fila: flush() retornaria true sem rodar o
  // autosave. saveNow() força a rodada na mesma fila serial.
  saveNow?: () => Promise<boolean>,
): Promise<void> {
  if (!temPendencias()) return;

  const persistido = saveNow ? await saveNow() : await flush();
  // Depois do flush validamos a fila serial, não o snapshot visual _dirty,
  // que pode aguardar o próximo render do React para refletir a confirmação.
  if (!persistido || filaPendente()) {
    throw new Error(
      "Existem alterações que ainda não foram confirmadas no servidor. A folha não foi reenviada.",
    );
  }
}


/** Progresso da revisão calculado somente para os apontamentos do contexto atual. */
export function calcularProgressoRetificacao(
  linhasApontadasIds: readonly string[],
  linhasRevisadas: ReadonlySet<string>,
): { total: number; revisadas: number; pendentes: number } {
  const total = linhasApontadasIds.length;
  const revisadas = linhasApontadasIds.filter((id) => linhasRevisadas.has(id)).length;
  return { total, revisadas, pendentes: total - revisadas };
}

/** Navegação circular entre apontamentos visíveis; retorna null quando não há itens. */
export function indiceProximaPendencia(
  total: number,
  indiceAtual: number,
  direcao: -1 | 1,
): number | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  const quantidade = Math.floor(total);
  if (quantidade <= 0) return null;
  if (!Number.isInteger(indiceAtual) || indiceAtual < 0 || indiceAtual >= quantidade) {
    return direcao === 1 ? 0 : quantidade - 1;
  }
  return (indiceAtual + direcao + quantidade) % quantidade;
}


export type EtapaCicloRetificacao =
  | "aguardando_correcao"
  | "reenviada_aguardando_rh"
  | "nova_devolucao"
  | "retificacao_concluida";

export type EventoCicloRetificacao = {
  id?: string;
  frequencia_id: string;
  acao?: string | null;
  status_anterior?: unknown;
  status_novo?: unknown;
  observacao?: string | null;
  created_at?: string | null;
  autor?: string | null;
  perfil?: string | null;
};

/**
 * Classifica uma folha que já passou por devolução usando apenas o status
 * atual e os eventos persistidos. Não cria nem altera status de tramitação.
 */
export function classificarEtapaCicloRetificacao(
  statusAtual: unknown,
  eventos: readonly EventoCicloRetificacao[],
): EtapaCicloRetificacao | null {
  const status = String(statusAtual ?? "").trim().toLowerCase();
  const devolucoes = eventos.filter((evento) =>
    ["devolvida", "com_pendencias"].includes(
      String(evento.status_novo ?? "").trim().toLowerCase(),
    ),
  );

  if (devolucoes.length === 0) return null;

  if (["devolvida", "com_pendencias"].includes(status)) {
    return devolucoes.length > 1 ? "nova_devolucao" : "aguardando_correcao";
  }
  if (["enviada", "em_analise"].includes(status)) {
    return "reenviada_aguardando_rh";
  }
  if (status === "aprovada") return "retificacao_concluida";

  return null;
}
