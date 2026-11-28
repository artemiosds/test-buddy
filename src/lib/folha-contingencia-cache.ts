/** Contingência por usuário, secretaria, folha e escopo exato. Nunca contém
 * nomes, CPF, credenciais ou status de tramitação. Não é fonte oficial de dados. */
export type AlteracaoContingencia = {
  profissionalId: string;
  campo: string;
  anterior: string;
  valor: string;
  em: number;
  revisao: string;
};
export type RascunhoContingencia = { versao: 1; alteracoes: AlteracaoContingencia[] };
type StorageContingencia = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const VALIDADE = 7 * 24 * 60 * 60 * 1000;
export const valorContingencia = (valor: unknown, campo: string) =>
  valor == null ? (campo === "observacoes" ? "" : "0") : String(valor);

export function chaveContingencia(input: {
  usuario?: string; secretaria?: string | null; tipo: "contratados" | "efetivos";
  competencia: string; unidade: string; setores: readonly string[];
}): string | null {
  if (!input.usuario || !input.competencia || !input.unidade || input.unidade === "__all__") return null;
  const setor = [...new Set(input.setores)].sort().join(",") || "geral";
  return "rascunho_folha_" + [input.tipo, input.competencia, input.unidade, setor,
    input.secretaria || "global", input.usuario].map(encodeURIComponent).join("_");
}
function armazenamento(): StorageContingencia | null {
  try { return typeof window === "undefined" ? null : window.localStorage; }
  catch { return null; }
}
function valida(a: unknown, agora: number): a is AlteracaoContingencia {
  if (!a || typeof a !== "object") return false;
  const r = a as Partial<AlteracaoContingencia>;
  return typeof r.profissionalId === "string" && typeof r.campo === "string"
    && typeof r.anterior === "string" && typeof r.valor === "string"
    && typeof r.revisao === "string" && typeof r.em === "number"
    && Number.isFinite(r.em) && r.em <= agora && agora - r.em <= VALIDADE;
}
export function lerContingencia(chave: string | null, storage = armazenamento(), agora = Date.now()): AlteracaoContingencia[] {
  if (!chave || !storage) return [];
  try {
    const bruto = storage.getItem(chave);
    if (!bruto) return [];
    const r = JSON.parse(bruto) as Partial<RascunhoContingencia>;
    if (r?.versao !== 1 || !Array.isArray(r.alteracoes)) return [];
    const vigentes = r.alteracoes.filter(a => valida(a, agora));
    if (!vigentes.length) storage.removeItem(chave);
    return vigentes;
  } catch { return []; }
}
function gravar(chave: string | null, alteracoes: AlteracaoContingencia[], storage: StorageContingencia | null): boolean {
  if (!chave || !storage) return false;
  try {
    if (alteracoes.length) storage.setItem(chave, JSON.stringify({ versao: 1, alteracoes } satisfies RascunhoContingencia));
    else storage.removeItem(chave);
    return true;
  } catch { return false; }
}
export function registrarContingencia(
  chave: string | null,
  mudancas: { profissionalId: string; campo: string; anterior: unknown; valor: unknown }[],
  storage = armazenamento(),
  agora = Date.now(),
): boolean {
  if (!chave || !storage) return false;
  const alteracoes = lerContingencia(chave, storage, agora);
  for (const m of mudancas) {
    const idx = alteracoes.findIndex(a => a.profissionalId === m.profissionalId && a.campo === m.campo);
    const anterior = idx >= 0 ? alteracoes[idx].anterior : valorContingencia(m.anterior, m.campo);
    const valor = valorContingencia(m.valor, m.campo);
    const nova = { profissionalId: m.profissionalId, campo: m.campo, anterior, valor, em: agora,
      revisao: globalThis.crypto?.randomUUID?.() ?? String(agora) + "-" + Math.random().toString(36).slice(2) };
    if (idx >= 0) alteracoes[idx] = nova;
    else alteracoes.push(nova);
  }
  return gravar(chave, alteracoes, storage);
}
/** Remove apenas a revisão capturada no pedido confirmado, não a digitação posterior. */
export function confirmarContingencia(
  chave: string | null, snapshot: readonly AlteracaoContingencia[],
  linhas: readonly Record<string, unknown>[], storage = armazenamento(),
): boolean {
  const porId = new Map(linhas.map(l => [String(l.profissional_id), l]));
  const confirmadas = new Map(snapshot.filter(a => {
    const l = porId.get(a.profissionalId);
    return l && Object.hasOwn(l, a.campo) && valorContingencia(l[a.campo], a.campo) === a.valor;
  }).map(a => [a.profissionalId + ":" + a.campo, a]));
  if (!confirmadas.size) return true;
  const restantes = lerContingencia(chave, storage).flatMap(a => {
    const salva = confirmadas.get(a.profissionalId + ":" + a.campo);
    if (!salva) return [a];
    if (salva.revisao === a.revisao) return [];
    // Uma edição posterior da mesma célula continua pendente, com a base já confirmada.
    return [a.anterior === salva.anterior ? { ...a, anterior: salva.valor } : a];
  });
  return gravar(chave, restantes, storage);
}
export function descartarContingencia(chave: string | null, snapshot: readonly AlteracaoContingencia[], storage = armazenamento()): boolean {
  const ids = new Set(snapshot.map(a => a.revisao));
  return gravar(chave, lerContingencia(chave, storage).filter(a => !ids.has(a.revisao)), storage);
}
export function avaliarRecuperacao(
  alteracoes: readonly AlteracaoContingencia[],
  servidor: ReadonlyMap<string, { linha: Record<string, unknown> | null; editavel: boolean }>,
  campos: ReadonlySet<string>,
) {
  const restauraveis: AlteracaoContingencia[] = [];
  const confirmadas: AlteracaoContingencia[] = [];
  const conflitos: AlteracaoContingencia[] = [];
  for (const a of alteracoes) {
    const row = servidor.get(a.profissionalId);
    if (!row || !campos.has(a.campo)) { conflitos.push(a); continue; }
    const atual = valorContingencia(row.linha?.[a.campo], a.campo);
    if (atual === a.valor) { confirmadas.push(a); continue; }
    const updated = Date.parse(String(row.linha?.updated_at ?? ""));
    // Nunca sobrepor um valor do servidor que divergiu ou foi gravado após o rascunho.
    if (!row.editavel || atual !== a.anterior || (Number.isFinite(updated) && updated > a.em)) {
      conflitos.push(a); continue;
    }
    restauraveis.push(a);
  }
  return { restauraveis, confirmadas, conflitos };
}
