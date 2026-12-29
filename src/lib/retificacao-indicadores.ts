import type { EtapaCicloRetificacao } from "@/lib/frequencia-retificacao";
export type EventoIndicadorRetificacao = { frequencia_id: string; status_novo?: unknown; created_at?: string | null };
export type FolhaIndicadorRetificacao = { id: string; unidadeId: string; unidadeNome: string; etapa: EtapaCicloRetificacao; setorNome?: string };
export type GrupoIndicadorRetificacao = { nome: string; folhas: number };
export type IndicadoresCicloRetificacao = {
  folhasDevolvidas: number; folhasReenviadas: number; aguardandoReenvio: number;
  mediaDias: number | null; medianaDias: number | null;
  unidades: GrupoIndicadorRetificacao[]; setores: GrupoIndicadorRetificacao[];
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
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
/** Pareia cada devolução ao primeiro reenvio posterior, sem consultar folhas fora do escopo recebido. */
export function calcularIndicadoresCicloRetificacao(
  folhas: readonly FolhaIndicadorRetificacao[],
  eventos: readonly EventoIndicadorRetificacao[],
): IndicadoresCicloRetificacao {
  const bySheet = new Map<string, Array<{ status: string; data: number | null }>>();
  for (const event of eventos) {
    const list = bySheet.get(event.frequencia_id) ?? [];
    list.push({ status: String(event.status_novo ?? "").trim().toLowerCase(), data: timestamp(event.created_at) });
    bySheet.set(event.frequencia_id, list);
  }
  const devolvidas = new Set<string>(), reenviadas = new Set<string>();
  const durations: number[] = [];
  const units = new Map<string, { nome: string; ids: Set<string> }>(), sectors = new Map<string, Set<string>>();
  for (const sheet of folhas) {
    const history = [...(bySheet.get(sheet.id) ?? [])]
      .sort((a, b) => (a.data ?? Infinity) - (b.data ?? Infinity));
    let pendingReturn: number | null = null, hasReturn = false, hasResend = false;
    for (const event of history) {
      if (DEVOLUCOES.has(event.status)) { hasReturn = true; pendingReturn = event.data; }
      else if (REENVIOS.has(event.status) && pendingReturn !== null) {
        hasResend = true;
        if (event.data !== null && event.data >= pendingReturn) durations.push((event.data - pendingReturn) / DAY_MS);
        pendingReturn = null;
      }
    }
    if (hasReturn) {
      devolvidas.add(sheet.id);
      const unit = units.get(sheet.unidadeId) ?? { nome: sheet.unidadeNome?.trim() || "Unidade sem nome", ids: new Set<string>() }; unit.ids.add(sheet.id); units.set(sheet.unidadeId, unit);
      const sectorName = sheet.setorNome?.trim() || "Sem setor";
      const sector = sectors.get(sectorName) ?? new Set<string>(); sector.add(sheet.id); sectors.set(sectorName, sector);
    }
    if (hasResend) reenviadas.add(sheet.id);
  }
  const groups = (map: Map<string, Set<string>>) => [...map.entries()]
    .map(([nome, ids]) => ({ nome, folhas: ids.size }))
    .sort((a, b) => b.folhas - a.folhas || a.nome.localeCompare(b.nome, "pt-BR"));
  const unitGroups = [...units.values()]
    .map(({ nome, ids }) => ({ nome, folhas: ids.size }))
    .sort((a, b) => b.folhas - a.folhas || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    folhasDevolvidas: devolvidas.size, folhasReenviadas: reenviadas.size,
    aguardandoReenvio: folhas.filter(s => devolvidas.has(s.id) && ["aguardando_correcao", "nova_devolucao"].includes(s.etapa)).length,
    mediaDias: durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : null,
    medianaDias: mediana(durations), unidades: unitGroups, setores: groups(sectors),
  };
}
