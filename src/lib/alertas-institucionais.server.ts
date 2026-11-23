import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { logger } from "./logger";
import { notificarUsuarios } from "./notificar.server";
import { aniversarioNaData, dataCivilOriximina, eventoAniversario } from "./aniversariantes-notificacoes";

/**
 * Aviso institucional diário, sem alteração de profissionais.
 * A entrega in-app/e-mail utiliza a outbox idempotente já existente.
 * Não executa ao carregar o dashboard nem a partir do cliente.
 */
export async function avisarAniversariosMaster(agora: Date) {
  const { data, mes, dia } = dataCivilOriximina(agora);
  const { data: perfis, error: perfisError } = await supabaseAdmin
    .from("perfis").select("id").in("codigo", ["MASTER", "ADMINISTRADOR_MASTER"]);
  if (perfisError) throw new Error("Perfis Master: " + perfisError.message);
  if (!perfis?.length) return { aniversariantes: 0, usuarios: 0, notificacoes: 0, emails: 0, falhas: 0 };

  const { data: masters, error: mastersError } = await supabaseAdmin
    .from("usuarios").select("id")
    .in("perfil_id", perfis.map(p => p.id))
    .eq("status", "ativo").is("deleted_at", null);
  if (mastersError) throw new Error("Destinatários Master: " + mastersError.message);
  const destinatarios = [...new Set((masters ?? []).map(m => m.id))];
  if (!destinatarios.length) return { aniversariantes: 0, usuarios: 0, notificacoes: 0, emails: 0, falhas: 0 };

  // A comparação é por dia/mês de DATE (sem conversão de fuso).
  // A filtragem da tabela permanece restrita a ativos não excluídos.
  const { data: profissionais, error: profissionaisError } = await supabaseAdmin
    .from("profissionais").select("id, nome_completo, nome_social, data_nascimento")
    .eq("status", "ativo").is("deleted_at", null)
    .not("data_nascimento", "is", null);
  if (profissionaisError) throw new Error("Profissionais aniversariantes: " + profissionaisError.message);

  let aniversariantes = 0, notificacoes = 0, emails = 0, falhas = 0;
  for (const p of profissionais ?? []) {
    if (!aniversarioNaData(p.data_nascimento, dia, mes)) continue;
    aniversariantes++;
    const nome = p.nome_social || p.nome_completo || "Profissional";
    const retorno = await notificarUsuarios({
      client: supabaseAdmin,
      destinatarios,
      titulo: "🎉 Aniversariante de hoje — " + nome,
      mensagem: `Hoje (${dia.toString().padStart(2, "0")}/${mes.toString().padStart(2, "0")}), o(a) profissional ${nome} faz aniversário.`,
      tipo: "info", prioridade: "normal", canal: "interno",
      link: "/", eventoId: eventoAniversario(p.id, data),
      entidade_tipo: "profissional", entidade_id: p.id, email: true,
      emailAssunto: "[Saúde] Aniversariante de hoje — " + nome,
    });
    notificacoes += retorno.notificacoes;
    emails += retorno.emails;
    falhas += retorno.notificacoes_falhas + retorno.emails_falhos;
    if (retorno.erro) logger.warn("aniversario.notificar_erro", { profissionalId: p.id, erro: retorno.erro });
  }
  return { aniversariantes, usuarios: destinatarios.length, notificacoes, emails, falhas };
}

/** Recupera somente aberturas recentes, com proteção por evento/usuário/canal. */
export async function recuperarAberturasCompetencia(agora: Date) {
  const desde = new Date(agora.getTime() - 7 * 86400000).toISOString();
  const { data: competencias, error } = await supabaseAdmin
    .from("competencias")
    .select("id")
    .is("deleted_at", null)
    .in("status", ["aberta", "em_processamento"])
    .gte("created_at", desde)
    .order("created_at", { ascending: false })
    .limit(15);
  if (error) throw new Error("Competências recentes: " + error.message);
  const { notificarNovaCompetencia } = await import("./notificar-competencia.server");
  let notificacoes = 0, emails = 0, falhas = 0;
  for (const competencia of competencias ?? []) {
    const resultado = await notificarNovaCompetencia(competencia.id);
    notificacoes += resultado.notificacoes;
    emails += resultado.emails;
    falhas += resultado.notificacoes_falhas + resultado.emails_falhos;
    if (resultado.erro) {
      falhas++;
      logger.warn("competencia.recuperacao_notificar_erro", { competenciaId: competencia.id, erro: resultado.erro });
    }
  }
  return { competencias: competencias?.length ?? 0, notificacoes, emails, falhas };
}
