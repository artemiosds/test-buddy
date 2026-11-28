/**
 * Regra de negócio do prazo de envio das folhas de frequência.
 *
 * O bloqueio por prazo vencido atinge EXCLUSIVAMENTE o Diretor de Unidade.
 * Administrador Master e Gestor têm bypass total (editam/enviam a qualquer momento).
 */

import { normalizarPerfil, PERFIS } from "@/lib/auth-helpers";

export const MSG_PRAZO_ENCERRADO =
  "Prazo de envio encerrado. A edição desta folha está bloqueada. Solicite a extensão do prazo à Gestão.";

/** true quando "agora" já passou de prazo_envio às 23:59:59 (UTC-3). */
export function prazoEnvioExpirado(prazo?: string | null, agora: Date = new Date()): boolean {
  if (!prazo) return false;
  const base = String(prazo).slice(0, 10);
  const limite = new Date(`${base}T23:59:59-03:00`);
  if (Number.isNaN(limite.getTime())) return false;
  return agora.getTime() > limite.getTime();
}

/** Perfis que nunca são bloqueados pelo prazo. */
export function temBypassPrazo(perfilCodigo?: string | null, isMaster?: boolean): boolean {
  if (isMaster === true) return true;
  const p = normalizarPerfil(perfilCodigo);
  return (
    p === PERFIS.MASTER ||
    p === PERFIS.ADMINISTRADOR_MASTER ||
    p === PERFIS.GESTOR ||
    p === PERFIS.ADMIN_SMS
  );
}

export const STATUS_RETIFICACAO = ["devolvida", "com_pendencias", "rejeitada"] as const;
export const MSG_RETIFICACAO = "Esta folha foi devolvida pela Gestão para retificação de pendências. A edição e o reenvio estão liberados para a sua unidade.";

export function emRetificacao(status?: string | null): boolean {
  return (STATUS_RETIFICACAO as readonly string[]).includes(String(status ?? "").toLowerCase());
}

/** Bloqueio efetivo: diretor de unidade (sem bypass) com prazo vencido. */
export function bloqueadoPorPrazo(opts: {
  prazo?: string | null;
  perfilCodigo?: string | null;
  isMaster?: boolean;
  agora?: Date;
  statusFolha?: string | null;
}): boolean {
  if (temBypassPrazo(opts.perfilCodigo, opts.isMaster)) return false;
  if (normalizarPerfil(opts.perfilCodigo) === PERFIS.DIRETOR_UNIDADE && emRetificacao(opts.statusFolha)) return false;
  return prazoEnvioExpirado(opts.prazo, opts.agora ?? new Date());
}

/**
 * Validação server-side. Lança erro de permissão quando o requisitante é
 * Diretor de Unidade e o prazo de envio já expirou.
 */
export async function politicaPrazoEnvio(
  supabase: any,
  userId: string,
  competenciaId: string,
): Promise<"livre" | "retificacao" | "bloqueado"> {
  if (!competenciaId) return "bloqueado";

  const { data: comp, error: compErr } = await supabase
    .from("competencias")
    .select("prazo_envio")
    .eq("id", competenciaId)
    .maybeSingle();

  if (compErr) throw new Error(compErr.message);
  if (!comp) throw new Error("Competência não encontrada.");
  const prazo = (comp as any)?.prazo_envio as string | null | undefined;
  if (!prazoEnvioExpirado(prazo)) return "livre";

  const { data: isMasterRPC } = await supabase.rpc("is_master", { _user_id: userId });
  const { data: usuario } = await supabase
    .from("usuarios")
    .select("perfil:perfis(codigo)")
    .eq("id", userId)
    .maybeSingle();
  const codigo = ((usuario as any)?.perfil as any)?.codigo as string | undefined;

  if (temBypassPrazo(codigo, isMasterRPC === true)) return "livre";
  return normalizarPerfil(codigo) === PERFIS.DIRETOR_UNIDADE ? "retificacao" : "bloqueado";
}

export async function assertPrazoEnvio(
  supabase: any, userId: string, competenciaId: string, frequenciaId?: string,
): Promise<void> {
  const politica = await politicaPrazoEnvio(supabase, userId, competenciaId);
  if (politica === "livre") return;
  if (politica === "retificacao" && frequenciaId) {
    const { data: freq, error } = await supabase.from("frequencias")
      .select("status, competencia_unidades(competencia_id)")
      .eq("id", frequenciaId).is("deleted_at", null).maybeSingle();
    if (error) throw new Error(error.message);
    if (freq?.competencia_unidades?.competencia_id === competenciaId && emRetificacao(freq.status)) return;
  }
  throw new Error(MSG_PRAZO_ENCERRADO);
}

/** Lê somente cabeçalhos reais; nunca cria rascunhos para liberar o prazo. */
export async function folhasEmRetificacao(
  supabase: any, competenciaId: string, unidadeId: string, tipo: "efetivos" | "contratados",
): Promise<{ id: string; setor_id: string | null; status: string }[]> {
  const { data: cu, error: cuErr } = await supabase.from("competencia_unidades")
    .select("id").eq("competencia_id", competenciaId).eq("unidade_id", unidadeId)
    .is("deleted_at", null).maybeSingle();
  if (cuErr) throw new Error(cuErr.message);
  if (!cu) return [];
  const { data, error } = await supabase.from("frequencias")
    .select("id, setor_id, status").eq("competencia_unidade_id", cu.id).eq("tipo", tipo)
    .is("deleted_at", null).in("status", [...STATUS_RETIFICACAO]);
  if (error) throw new Error(error.message);
  return data ?? [];

}

/** Mesma validação a partir de uma frequência (rota genérica). */
export async function assertPrazoEnvioPorFrequencia(
  supabase: any,
  userId: string,
  frequenciaId: string,
  permitirRetificacao = true,
): Promise<void> {
  const { data: freq, error } = await supabase
    .from("frequencias")
    .select("competencia_unidades(competencia_id)")
    .eq("id", frequenciaId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const competenciaId = (freq as any)?.competencia_unidades?.competencia_id as string | undefined;
  if (!competenciaId) throw new Error("Frequência não encontrada.");
  await assertPrazoEnvio(supabase, userId, competenciaId, permitirRetificacao ? frequenciaId : undefined);
}
