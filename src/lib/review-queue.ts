const STATUS_PENDENTES = new Set(["enviada", "em_analise"]);
const STATUS_DEVOLVIDOS = new Set(["devolvida", "com_pendencias"]);
const STATUS_TERMINAIS = new Set(["aprovada", "rejeitada"]);

export type EventoFilaRevisao = {
  frequencia_id: string;
  status_anterior?: unknown;
  status_novo?: unknown;
  created_at?: string | null;
};

function statusNormalizado(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function timestampValido(value: string | null | undefined): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Retorna a data do reenvio somente quando o status atual continua pendente
 * e existe uma devolução anterior seguida por um novo envio. Eventos podem
 * vir do histórico moderno ou do fallback legado.
 */
export function dataReenvioPendenteRH(
  statusAtual: unknown,
  eventos: readonly EventoFilaRevisao[],
  dataEnvioFallback?: string | null,
): string | null {
  if (!STATUS_PENDENTES.has(statusNormalizado(statusAtual))) return null;

  const ordenados = eventos
    .map((evento, indice) => ({ evento, indice, timestamp: timestampValido(evento.created_at) }))
    .sort((a, b) => {
      if (a.timestamp !== null && b.timestamp !== null) return a.timestamp - b.timestamp || a.indice - b.indice;
      if (a.timestamp !== null) return -1;
      if (b.timestamp !== null) return 1;
      return a.indice - b.indice;
    });

  let houveDevolucao = false;
  let dataReenvio: string | null = null;
  for (const { evento } of ordenados) {
    const novo = statusNormalizado(evento.status_novo);
    const anterior = statusNormalizado(evento.status_anterior);
    if (STATUS_DEVOLVIDOS.has(novo)) {
      houveDevolucao = true;
      dataReenvio = null;
      continue;
    }
    if (STATUS_TERMINAIS.has(novo)) {
      houveDevolucao = false;
      dataReenvio = null;
      continue;
    }
    if (novo === "enviada" && (houveDevolucao || STATUS_DEVOLVIDOS.has(anterior))) {
      dataReenvio = timestampValido(evento.created_at) !== null
        ? evento.created_at!
        : (dataEnvioFallback ?? null);
      houveDevolucao = false;
    }
  }
  if (!dataReenvio || timestampValido(dataReenvio) === null) return null;
  return dataReenvio;
}

/** Ordena primeiro os reenvios mais antigos; preserva a ordem original nos demais. */
export function ordenarFilaRevisao<T extends { id: string; reenvioEm?: string | null }>(items: readonly T[]): T[] {
  return items
    .map((item, indice) => ({ item, indice, timestamp: timestampValido(item.reenvioEm) }))
    .sort((a, b) => {
      if (a.timestamp !== null && b.timestamp !== null) return a.timestamp - b.timestamp || a.indice - b.indice;
      if (a.timestamp !== null) return -1;
      if (b.timestamp !== null) return 1;
      return a.indice - b.indice;
    })
    .map(({ item }) => item);
}

/** Formata o tempo decorrido desde o reenvio. */
export function formatarTempoEsperaReanalise(data: string, agora = Date.now()): string {
  const inicio = timestampValido(data);
  if (inicio === null) return "tempo indisponível";
  const minutos = Math.max(0, Math.floor((agora - inicio) / 60_000));
  if (minutos < 1) return "há menos de 1 min";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  const horasRestantes = horas % 24;
  const unidadeDia = dias === 1 ? "dia" : "dias";
  return horasRestantes > 0 ? `há ${dias} ${unidadeDia} e ${horasRestantes} h` : `há ${dias} ${unidadeDia}`;
}

/** One decision at a time: this only chooses the next confirmation, never approves it. */
export function nextReviewItem<T extends { id: string; status: string; grupo_ids?: string[]; reenvioEm?: string | null }>(items: T[], currentId: string): T | undefined {
  const fila = ordenarFilaRevisao(items);
  const index = fila.findIndex(item => item.id === currentId);
  if (index < 0) return undefined;
  const excluded = new Set([currentId, ...(fila[index].grupo_ids ?? [])]);
  return fila.slice(index + 1).find(item =>
    (item.status === "enviada" || item.status === "em_analise") &&
    ![item.id, ...(item.grupo_ids ?? [])].some(id => excluded.has(id)));
}
