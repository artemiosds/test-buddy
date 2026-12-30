import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACOES, EVENTOS, ensurePermission, emitEvento } from "./authz.server";
import { ehExclusaoAdministrativa } from "./frequencia-exclusoes";
import { orquestrarSincronizacao } from "./frequencia-sincronizacao.functions";
import { ANEXO_MIMES_ACEITOS, ANEXO_TAMANHO_MAX } from "./anexos-linha";
import { logger } from "./logger";
import { TIPOS_ANEXO_FOLHA, calcularPurgaApos } from "./frequencias-retencao";
import { sendEmail, generateEmailTemplate } from "./email.server";
import { obterAssinaturaInstitucionalAtual } from "./pdf-pipeline";
import { assinarUrlDocumento } from "./storage-r2.server";
import { assertPrazoEnvioPorFrequencia } from "./prazo-envio";
import { validarConjuntoAprovacao } from "./aprovacao-conjunto";
import type { Database } from "@/integrations/supabase/types";

const NUM = z.union([z.number(), z.string()]).default(0);

const LinhaSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  _new: z.boolean().optional(),
  _dirty: z.boolean().optional(),
  profissional_id: z.string().uuid(),
  dias_trabalhados: NUM,
  faltas_justificadas: NUM,
  faltas_injustificadas: NUM,
  ferias: NUM,
  licencas: NUM,
  afastamentos: NUM,
  horas_extras: NUM,
  plantoes_extras: NUM,
  adicional_noturno: NUM,
  atestado: NUM,
  he_50: NUM,
  he_100: NUM,
  sobreaviso: NUM,
  incentivo: NUM,
  licenca_premio: NUM,
  ferias_terco: NUM,
  ferias_integral: NUM,
  sal_sub_h: NUM,
  aulas_suplementares: NUM,
  observacoes: z.string().nullable().optional(),
});

const SalvarSchema = z.object({
  frequencia_id: z.string().uuid(),
  observacoes: z.string().nullable().optional(),
  linhas: z.array(LinhaSchema),
  // Compatibilidade com clientes antigos: aceito, mas IGNORADO.
  // Salvar nunca apaga linha ausente da lista (ver handler).
  ids_manter: z.array(z.string().uuid()).optional(),
});

const PAYLOAD_FIELDS = [
  "dias_trabalhados",
  "faltas_justificadas",
  "faltas_injustificadas",
  "ferias",
  "licencas",
  "afastamentos",
  "horas_extras",
  "plantoes_extras",
  "adicional_noturno",
  "atestado",
  "he_50",
  "he_100",
  "sobreaviso",
  "incentivo",
  "licenca_premio",
  "ferias_terco",
  "ferias_integral",
  "sal_sub_h",
  "aulas_suplementares",
  "observacoes",
] as const;

export const salvarLinhasFrequencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof SalvarSchema>) => SalvarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_EDITAR);
    await assertPrazoEnvioPorFrequencia(supabase, userId, data.frequencia_id, false);

    const dirty = data.linhas.filter((l) => l._dirty);
    
    // Validação de segurança: total de dias
    const { data: freqInfo } = await supabase
      .from("frequencias")
      .select("competencia_unidade_id, competencia_unidades(competencia_id, competencias(ano, mes))")
      .eq("id", data.frequencia_id)
      .single();
    
    const comp = (freqInfo?.competencia_unidades as any)?.competencias;
    if (comp) {
      const limiteDias = Math.max(30, new Date(Number(comp.ano), Number(comp.mes), 0).getDate());
      for (const l of dirty) {
        const total = Number(l.dias_trabalhados ?? 0) + Number(l.faltas_injustificadas ?? 0) + 
                      Number(l.faltas_justificadas ?? 0) + Number(l.atestado ?? 0) + 
                      Number(l.ferias ?? 0) + Number(l.licencas ?? 0) + Number(l.licenca_premio ?? 0);
        if (total > limiteDias) {
          throw new Error(`O total de dias (${total}) para o profissional excede o limite de ${limiteDias} dias da competência.`);
        }
      }
    }

    const toInsert = dirty
      .filter((l) => l._new)
      .map((l) => {
        const row: Record<string, unknown> = {
          frequencia_id: data.frequencia_id,
          profissional_id: l.profissional_id,
          created_by: userId,
        };
        for (const f of PAYLOAD_FIELDS) row[f] = (l as any)[f];
        return row;
      });
    const toUpdate = dirty.filter((l) => !l._new && l.id);

    // Linhas ativas já gravadas nesta frequência.
    // REGRA (não apagar dados): salvar NUNCA soft-deleta linha ausente da
    // lista enviada pelo cliente. Linha criada por outro usuário após o
    // carregamento, ou fora do filtro da tela, é preservada. Exclusão de
    // linha só pela função explícita de exclusão administrativa (Master,
    // com motivo e restauração) — nunca como efeito colateral do salvar.
    const { data: existentes, error: exErr } = await supabase
      .from("frequencia_profissional")
      .select("id, profissional_id")
      .eq("frequencia_id", data.frequencia_id)
      .is("deleted_at", null);
    if (exErr) throw new Error(exErr.message);
    const idsExistentes = new Set((existentes ?? []).map(r => r.id));
    if (toUpdate.some(l => !idsExistentes.has(l.id!))) throw new Error("Linha não pertence à frequência informada.");

    // Sinalização de duplicado (antes de qualquer gravação): inserir linha
    // de profissional que já tem linha ativa nesta frequência, ou repetir o
    // mesmo profissional no lote, é erro claro — nada é apagado nem gravado.
    const profissionaisAtivos = new Set((existentes ?? []).map((r) => r.profissional_id));
    const vistosNoLote = new Set<string>();
    for (const l of dirty) {
      if (vistosNoLote.has(l.profissional_id)) {
        throw new Error("Profissional repetido na mesma folha. Recarregue a frequência e salve novamente — nenhuma linha foi alterada.");
      }
      vistosNoLote.add(l.profissional_id);
    }
    if (toInsert.some((r) => profissionaisAtivos.has(r.profissional_id as string))) {
      throw new Error("Profissional já possui linha ativa nesta frequência. Recarregue a folha para ver o lançamento existente — nenhuma linha foi apagada ou duplicada.");
    }
    const idsEnviados = new Set(data.linhas.flatMap((l) => (l.id ? [l.id] : [])));
    const linhasPreservadas = (existentes ?? []).filter((r) => !idsEnviados.has(r.id)).length;

    if (toInsert.length) {
      const { error } = await supabase.from("frequencia_profissional").insert(toInsert as never);
      if (error) throw new Error(error.message);
    }
    if (toUpdate.length) {
      const updates = toUpdate.map((l) => {
        const patch: Record<string, unknown> = { id: l.id!, updated_by: userId };
        for (const f of PAYLOAD_FIELDS) patch[f] = (l as any)[f];
        return patch;
      });

      const { error } = await supabase
        .from("frequencia_profissional")
        .upsert(updates as never);
      if (error) throw new Error(error.message);
    }
    const { error: fErr } = await supabase
      .from("frequencias")
      .update({ observacoes: data.observacoes ?? null, updated_by: userId } as never)
      .eq("id", data.frequencia_id);
    if (fErr) throw new Error(fErr.message);
    return { ok: true, processadas: dirty.length, linhas_preservadas: linhasPreservadas };
  });

const StatusEnum = z.enum([
  "rascunho",
  "enviada",
  "em_analise",
  "com_pendencias",
  "devolvida",
  "aprovada",
  "rejeitada",
  "arquivada",
]);

const AlterarStatusSchema = z.object({
  frequencia_id: z.string().uuid(),
  status: StatusEnum,
  observacoes: z.string().nullable().optional(),
  updated_at_check: z.string().nullable().optional(),
});

const PERM_STATUS: Record<string, string> = {
  enviada: ACOES.FREQUENCIA_ENVIAR,
  em_analise: ACOES.FREQUENCIA_ANALISAR,
  aprovada: ACOES.FREQUENCIA_APROVAR,
  rejeitada: ACOES.FREQUENCIA_REJEITAR,
  com_pendencias: ACOES.FREQUENCIA_REJEITAR,
  devolvida: ACOES.FREQUENCIA_REJEITAR,
  arquivada: ACOES.FREQUENCIA_ARQUIVAR,
  rascunho: ACOES.FREQUENCIA_REABRIR,
};

const EVENTO_STATUS: Record<string, string> = {
  enviada: EVENTOS.FREQUENCIA_ENVIADA,
  em_analise: EVENTOS.FREQUENCIA_EM_ANALISE,
  aprovada: EVENTOS.FREQUENCIA_APROVADA,
  rejeitada: EVENTOS.FREQUENCIA_REJEITADA,
  com_pendencias: EVENTOS.FREQUENCIA_COM_PENDENCIAS,
  devolvida: "frequencia.devolvida",
  arquivada: EVENTOS.FREQUENCIA_ARQUIVADA,
  rascunho: EVENTOS.FREQUENCIA_REABERTA,
};

const ACAO_LABEL: Record<string, string> = {
  enviada: "Envio para análise",
  em_analise: "Colocada em análise",
  aprovada: "Aprovação",
  com_pendencias: "Retorno com pendências",
  devolvida: "Devolvida para correção",
  rejeitada: "Rejeição",
  arquivada: "Arquivada",
  rascunho: "Reabertura",
};

export const alterarStatusFrequencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof AlterarStatusSchema>) => AlterarStatusSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const perm = PERM_STATUS[data.status];
    if (perm) await ensurePermission(supabase, userId, perm);
    if (data.status === "enviada" || data.status === "rascunho") {
      await assertPrazoEnvioPorFrequencia(supabase, userId, data.frequencia_id, data.status === "enviada");
    }

    // Recupera perfil para auditoria rica (usando 'nome' e 'codigo' como substituto de role)
    const { data: perfil } = await supabase
      .from("perfis")
      .select("nome, codigo")
      .eq("id", (context as any).user?.user_metadata?.perfil_id || "")
      .maybeSingle();

    const { data: freq, error: fErr } = await supabase
      .from("frequencias")
      .select(
        "id, tipo, status, updated_at, setor_id, competencia_unidade_id, competencia_unidades(competencia_id, unidades(id), competencias(prazo_envio))",
      )
      .eq("id", data.frequencia_id)
      .maybeSingle();
    if (fErr) throw new Error(fErr.message);
    if (!freq) throw new Error("Frequência não encontrada");
    const anterior = (freq as any).status;

    // Guarda de transição no servidor (mesmo padrão do fluxo em conjunto):
    // a tela já restringe, mas a API não pode aprovar rascunho nem
    // devolver folha já aprovada. Transição inválida não altera o banco.
    const transicaoValida =
      data.status === "em_analise"
        ? anterior === "enviada"
        : ["aprovada", "rejeitada", "devolvida", "com_pendencias"].includes(data.status)
          ? ["enviada", "em_analise"].includes(anterior)
          : data.status === "enviada"
            ? ["rascunho", "devolvida", "com_pendencias", "rejeitada"].includes(anterior)
            : data.status === "rascunho"
              ? anterior !== "arquivada"
              : true;
    if (!transicaoValida) {
      throw new Error(
        `Transição de status inválida: a folha está como "${anterior}" e não pode ir para "${data.status}". Atualize a tela e tente novamente.`,
      );
    }
    const updatedAt = (freq as any).updated_at;

    // Detectar alteração concorrente
    if (data.updated_at_check && updatedAt) {
      if (new Date(updatedAt).getTime() > new Date(data.updated_at_check).getTime()) {
        console.warn(`[Concurrency] Frequência ${data.frequencia_id} alterada desde a abertura.`);
      }
    }

    // Guard: aprovar bloqueado se houver pendências
    if (data.status === "aprovada") {
      const { count } = await supabase
        .from("frequencia_pendencias")
        .select("id", { count: "exact", head: true })
        .eq("frequencia_id", data.frequencia_id)
        .in("status", ["aberta", "respondida"])
        .is("deleted_at", null);
      
      const { count: countLinhas } = await supabase
        .from("frequencia_pendencias_linhas")
        .select("id", { count: "exact", head: true })
        .eq("frequencia_id", data.frequencia_id)
        .eq("status", "aberta");

      if ((count ?? 0) > 0 || (countLinhas ?? 0) > 0) {
        throw new Error(`Existem ${(count ?? 0) + (countLinhas ?? 0)} pendência(s) não resolvida(s).`);
      }

      // Anti-duplicata
      const { data: fInfo } = await supabase
        .from("frequencias")
        .select("tipo, competencia_unidades(competencia_id)")
        .eq("id", data.frequencia_id)
        .single();
      
      if (fInfo?.tipo === "contratados") {
        const compId = (fInfo.competencia_unidades as any).competencia_id;
        const { data: profs } = await supabase
          .from("frequencias_contratados")
          .select("profissional_id, profissionais(nome_completo)")
          .eq("competencia_id", compId)
          .eq("unidade_id", (fInfo.competencia_unidades as any).unidade_id)
          .eq("status", "rascunho");
        
        for (const p of profs || []) {
          const { data: duplicado } = await supabase.rpc("check_frequencia_duplicada", {
            _profissional_id: p.profissional_id,
            _competencia_id: compId
          });
          if (duplicado) {
            throw new Error(`Frequência duplicada! Profissional ${p.profissionais?.nome_completo} já tem frequência aprovada em outra unidade neste mês.`);
          }
        }
      }
    }

    // Se for aprovação, dispara a orquestração para garantir snapshot atômico ANTES de mudar o status final
    if (data.status === "aprovada") {
      const fInfo = freq as any;
      await orquestrarSincronizacao({
        data: {
          evento: "FOLHA_APROVADA",
          tipo: (fInfo.tipo || "contratados") as any,
          competencia_id: fInfo.competencia_unidades.competencia_id,
          unidade_id: fInfo.competencia_unidades.unidades.id,
          setor_id: fInfo.setor_id || undefined,
        }
      });
    }

    const patch: Record<string, unknown> = { status: data.status, updated_by: userId };
    if (data.status === "enviada") {
      patch.enviada_por = userId;
      patch.data_envio = new Date().toISOString();
    }
    if (data.status === "aprovada") {
      patch.aprovada_por = userId;
      patch.data_aprovacao = new Date().toISOString();
    }

    if (data.status === "devolvida" && (freq as any).tipo === "contratados") {
      // Contratados possuem o status da folha em `frequencias` e o status
      // individual em `frequencias_contratados`. A RPC mantém ambos
      // sincronizados na mesma transação e respeita o setor da folha.
      const { error: devolucaoErr } = await (supabase as any).rpc(
        "devolver_frequencias_contratados_transacional",
        {
          _frequencia_ids: [data.frequencia_id],
          _justificativa: data.observacoes ?? null,
        },
      );
      if (devolucaoErr) throw new Error(devolucaoErr.message);
    } else {
      const { error: upErr } = await supabase
        .from("frequencias")
        .update(patch as never)
        .eq("id", data.frequencia_id);
      if (upErr) throw new Error(upErr.message);
    }

    // Aviso à unidade (sino + e-mail) quando a folha é rejeitada/devolvida.
    if (
      data.status === "rejeitada" ||
      data.status === "devolvida" ||
      data.status === "com_pendencias"
    ) {
      const { notificarRejeicaoFolha } = await import("./notificar-rejeicao.server");
      await notificarRejeicaoFolha({
        frequenciaId: data.frequencia_id,
        status: data.status,
        justificativa: data.observacoes ?? null,
        autorId: userId,
      });
    }

    // Pendência institucional automática quando a folha volta para correção.
    if (data.status === "rejeitada" || data.status === "devolvida") {
      const fInfo = freq as any;
      const cu = fInfo.competencia_unidades ?? null;
      const { abrirPendenciaAutomatica } = await import("./pendencias-auto.server");
      const prazo = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      await abrirPendenciaAutomatica({
        titulo:
          data.status === "rejeitada"
            ? "Folha de frequência rejeitada — correção necessária"
            : "Folha de frequência devolvida para correção",
        descricao: data.observacoes ?? "A folha precisa ser corrigida e reenviada.",
        categoria: "folha",
        prioridade: data.status === "rejeitada" ? "alta" : "media",
        origem_tipo: `folha_${data.status}`,
        origem_id: data.frequencia_id,
        unidade_id: cu?.unidades?.id ?? null,
        competencia_id: cu?.competencia_id ?? null,
        competencia_unidade_id: fInfo.competencia_unidade_id ?? null,
        frequencia_id: data.frequencia_id,
        prazo,
        sla_horas: 7 * 24,
        autor_id: userId,
        dados: { status_anterior: anterior, status_novo: data.status },
      });
    }

    // Aprovação encerra as pendências automáticas da folha.
    if (data.status === "aprovada") {
      const { resolverPendenciaAutomatica } = await import("./pendencias-auto.server");
      for (const origem of ["folha_rejeitada", "folha_devolvida", "prazo_envio_vencido"]) {
        await resolverPendenciaAutomatica({
          origem_tipo: origem,
          origem_id: data.frequencia_id,
          comentario: "Folha aprovada — pendência encerrada automaticamente.",
          autor_id: userId,
        });
      }
    }

    const label = ACAO_LABEL[data.status];
    if (label) {
      // --- CAPTURA DE SNAPSHOT DE ASSINATURA ---
      if (data.status === "enviada" || data.status === "aprovada") {
        try {
          const acaoSnapshot = data.status === "enviada" ? "enviar" : "aprovar";
          const tipoDoc = freq.tipo === "efetivos" ? "folha_efetivos" : "folha_contratados";
          
          const assinatura = await obterAssinaturaInstitucionalAtual(tipoDoc as any, {
            unidadeId: (freq as any).competencia_unidades?.unidades?.id || null,
            perfilCodigo: perfil?.codigo || null,
          });

          if (assinatura) {
            await supabase.from("frequencia_assinaturas_snapshot").upsert({
              frequencia_id: data.frequencia_id,
              acao: acaoSnapshot,
              usuario_id: userId,
              assinatura_id: assinatura.assinatura_id,
              storage_path: assinatura.storage_path,
              titular_nome: assinatura.titular_nome || "Não informado",
              titular_cargo: assinatura.titular_cargo,
              posicao_x: assinatura.posicao_x,
              posicao_y: assinatura.posicao_y,
              tamanho_percentual: assinatura.tamanho_percentual,
              alinhamento: assinatura.alinhamento,
              metadata: assinatura.metadata || {},
            } as never, { onConflict: 'frequencia_id, acao' });
          }
        } catch (snapErr) {
          logger.error("snapshot.capture.failed", { error: snapErr, frequencia_id: data.frequencia_id });
        }
      }
      // ------------------------------------------

      const prazoEnvio = (freq as any).competencia_unidades?.competencias?.prazo_envio;
      const foraPrazo =
        data.status === "enviada" &&
        !!prazoEnvio &&
        new Date() > new Date(prazoEnvio + "T23:59:59");
      
      const acaoFinal = foraPrazo ? `${label} (FORA DO PRAZO)` : label;

      await supabase.from("frequencia_historico").insert({
        frequencia_id: data.frequencia_id,
        status_anterior: anterior,
        status_novo: data.status,
        acao: acaoFinal,
        justificativa: data.observacoes ?? null,
        executado_por: userId,
        executado_nome: perfil?.nome || "Usuário HSM",
        executado_perfil: perfil?.codigo || "Indefinido",
      } as never);
    }

    const tipoEvento = EVENTO_STATUS[data.status];
    if (tipoEvento) {
      await emitEvento(supabase, tipoEvento, "frequencia", data.frequencia_id, {
        status_anterior: anterior,
        status_novo: data.status,
      });

      // Disparo de e-mails via SMTP
      // -----------------------------------------------------------------------
      try {
        const { data: details } = await supabase
          .from("frequencias")
          .select(`
            tipo,
            competencia_unidades(
              unidade_id,
              unidades(id, nome, email_institucional),
              competencias(mes, ano)
            ),
            perfis!frequencias_created_by_fkey(user_id, nome, user_email)
          `)
          .eq("id", data.frequencia_id)
          .maybeSingle();

        if (details) {
          const det = details as any;
          const unidade = det.competencia_unidades?.unidades;
          const comp = det.competencia_unidades?.competencias;
          const gestorEmail = unidade?.email_institucional;
          const solicitanteEmail = det.perfis?.user_email;
          const unidadeNome = unidade?.nome || "Unidade não identificada";
          const competenciaStr = comp ? `${String(comp.mes).padStart(2, "0")}/${comp.ano}` : "—";
          const baseUrl = process.env['VITE_APP_URL'] || "http://localhost:8080";

          // 1. Submissão (pendente/enviada) -> Notifica Gestor
          if (data.status === "enviada" && gestorEmail) {
            const html = generateEmailTemplate({
              title: "Nova Folha para Aprovação",
              message: `Uma nova folha de frequência da unidade ${unidadeNome} foi enviada e aguarda sua análise.`,
              ctaLabel: "Analisar Agora",
              ctaUrl: `${baseUrl}/aprovacoes`,
              details: [
                { label: "Unidade", value: unidadeNome },
                { label: "Competência", value: competenciaStr },
                { label: "Tipo", value: det.tipo },
              ],
            });
            await sendEmail({
              to: gestorEmail,
              subject: `[Aprovação] Nova Folha: ${unidadeNome} - ${competenciaStr}`,
              html,
            });
          }

          // 2. Aprovação -> Notifica Solicitante
          if (data.status === "aprovada" && solicitanteEmail) {
            const html = generateEmailTemplate({
              title: "Folha Aprovada",
              message: `A folha de frequência da unidade ${unidadeNome} foi aprovada com sucesso.`,
              ctaLabel: "Ver Detalhes",
              ctaUrl: `${baseUrl}/aprovacoes`,
              details: [
                { label: "Unidade", value: unidadeNome },
                { label: "Competência", value: competenciaStr },
                { label: "Status", value: "Aprovada" },
              ],
            });
            await sendEmail({
              to: solicitanteEmail,
              subject: `[Confirmação] Folha Aprovada: ${unidadeNome} - ${competenciaStr}`,
              html,
            });
          }

          // 3. Devolução/Rejeição -> Notifica Solicitante + responsáveis da unidade
          if (["rejeitada", "com_pendencias", "devolvida"].includes(data.status)) {
            const unidadeId = (freq as any).competencia_unidades?.unidades?.id ?? null;
            const destinatarios = await destinatariosUnidade(supabase, unidadeId, [
              solicitanteEmail,
              gestorEmail,
            ]);
            const statusLabel = data.status === "rejeitada" ? "Rejeitada" : "Devolvida para Ajustes";
            if (destinatarios.length) {
              const html = generateEmailTemplate({
                title: `Folha ${statusLabel}`,
                message: `A folha de frequência da unidade ${unidadeNome} foi ${statusLabel.toLowerCase()}. Por favor, verifique a justificativa abaixo e providencie os ajustes necessários.`,
                ctaLabel: "Ajustar Folha",
                ctaUrl: `${baseUrl}/aprovacoes`,
                details: [
                  { label: "Unidade", value: unidadeNome },
                  { label: "Competência", value: competenciaStr },
                  { label: "Justificativa", value: data.observacoes || "Nenhuma justificativa informada." },
                ],
              });
              await sendEmail({
                to: destinatarios,
                subject: `[Ação Necessária] Folha ${statusLabel}: ${unidadeNome} - ${competenciaStr}`,
                html,
              });
            }
          }
        }
      } catch (emailErr) {
        logger.error("email.trigger.failed", { error: emailErr, frequencia_id: data.frequencia_id });
      }
    }
    return { ok: true };
  });

async function destinatariosUnidade(
  supabase: any,
  unidadeId: string | null,
  extras: (string | null | undefined)[] = [],
): Promise<string[]> {
  const set = new Set<string>();
  for (const e of extras) if (e) set.add(e);
  if (unidadeId) {
    try {
      const { data: vinculos } = await supabase
        .from("usuario_unidades")
        .select("usuario_id, usuarios:usuario_id(email, status)")
        .eq("unidade_id", unidadeId)
        .is("deleted_at", null);
      for (const v of vinculos ?? []) {
        const u = (v as any).usuarios;
        if (u?.email && u.status === "ativo") set.add(u.email as string);
      }
    } catch (e) {
      logger.warn("notificacao.destinatarios.falhou", { unidadeId });
    }
  }
  return [...set];
}

const RejeitarLinhaSchema = z.object({
  frequencia_id: z.string().uuid(),
  profissional_id: z.string().uuid(),
  motivo: z.string().max(2000).optional().default(""),
});

export const notificarLinhaRejeitada = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof RejeitarLinhaSchema>) => RejeitarLinhaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_REJEITAR);

    try {
      const { data: freq } = await supabase
        .from("frequencias")
        .select(
          "id, tipo, competencia_unidades(unidade_id, unidades(id, nome, email_institucional), competencias(mes, ano))",
        )
        .eq("id", data.frequencia_id)
        .maybeSingle();

      const { data: prof } = await supabase
        .from("profissionais")
        .select("nome_completo, matricula")
        .eq("id", data.profissional_id)
        .maybeSingle();

      const cu = (freq as any)?.competencia_unidades;
      const unidade = cu?.unidades;
      const competenciaStr = cu?.competencias
        ? `${String(cu.competencias.mes).padStart(2, "0")}/${cu.competencias.ano}`
        : "—";
      const destinatarios = await destinatariosUnidade(supabase, unidade?.id ?? null, [
        unidade?.email_institucional,
      ]);
      if (!destinatarios.length) return { ok: true, enviados: 0 };

      const baseUrl = process.env['VITE_APP_URL'] || "http://localhost:8080";
      const nomeProf = (prof as any)?.nome_completo ?? "Profissional";
      const html = generateEmailTemplate({
        title: "Lançamento rejeitado — correção necessária",
        message: `O lançamento de ${nomeProf} na folha da unidade ${unidade?.nome ?? "—"} foi rejeitado. A unidade já pode corrigir esse profissional e reenviar a folha.`,
        ctaLabel: "Corrigir agora",
        ctaUrl: `${baseUrl}/aprovacoes`,
        details: [
          { label: "Profissional", value: nomeProf },
          { label: "Matrícula", value: (prof as any)?.matricula ?? "—" },
          { label: "Competência", value: competenciaStr },
          { label: "Motivo", value: data.motivo || "Nenhuma justificativa informada." },
        ],
      });
      await sendEmail({
        to: destinatarios,
        subject: `[Correção] Lançamento rejeitado: ${nomeProf} - ${competenciaStr}`,
        html,
      });
      return { ok: true, enviados: destinatarios.length };
    } catch (e) {
      logger.error("email.linha_rejeitada.failed", { error: e, frequencia_id: data.frequencia_id });
      return { ok: false, enviados: 0 };
    }
  });

const PendenciaSchema = z.object({
  frequencia_id: z.string().uuid(),
  frequencia_profissional_id: z.string().uuid(),
  titulo: z.string().min(1).max(200),
  descricao: z.string().max(2000).optional().default(""),
});

export const abrirPendenciaLinha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof PendenciaSchema>) => PendenciaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.PENDENCIA_CRIAR);
    const { data: inserted, error } = await supabase
      .from("frequencia_pendencias")
      .insert({
        frequencia_id: data.frequencia_id,
        frequencia_profissional_id: data.frequencia_profissional_id,
        titulo: data.titulo,
        descricao: data.descricao,
        status: "aberta",
        aberta_por: userId,
        created_by: userId,
      } as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    
    const { data: freq } = await supabase
      .from("frequencias")
      .select(
        "status, competencia_unidade_id, competencia_unidades(competencia_id, unidade_id, unidades(secretaria_id))",
      )
      .eq("id", data.frequencia_id)
      .maybeSingle();
    const st = (freq as any)?.status;
    const cu = (freq as any)?.competencia_unidades ?? null;

    // Espelha a pendência de linha na fila institucional (fonte única de contagem).
    const { abrirPendenciaAutomatica } = await import("./pendencias-auto.server");
    await abrirPendenciaAutomatica({
      titulo: data.titulo,
      descricao: data.descricao ?? null,
      categoria: "frequencia",
      origem_tipo: "frequencia_pendencia_linha",
      origem_id: (inserted as any)?.id as string,
      unidade_id: cu?.unidade_id ?? null,
      secretaria_id: cu?.unidades?.secretaria_id ?? null,
      competencia_id: cu?.competencia_id ?? null,
      competencia_unidade_id: (freq as any)?.competencia_unidade_id ?? null,
      frequencia_id: data.frequencia_id,
      frequencia_profissional_id: data.frequencia_profissional_id,
      autor_id: userId,
    });
    if (st === "enviada" || st === "em_analise") {
      await supabase
        .from("frequencias")
        .update({ status: "com_pendencias", updated_by: userId } as never)
        .eq("id", data.frequencia_id);
      await emitEvento(
        supabase,
        EVENTOS.FREQUENCIA_COM_PENDENCIAS,
        "frequencia",
        data.frequencia_id,
        {
          motivo: "pendencia_aberta",
        },
      );
    }
    await emitEvento(
      supabase,
      EVENTOS.PENDENCIA_CRIADA,
      "pendencia",
      (inserted as any)?.id ?? null,
      {
        frequencia_id: data.frequencia_id,
        frequencia_profissional_id: data.frequencia_profissional_id,
        titulo: data.titulo,
      },
    );
    return { ok: true };
  });

const AutoInsertSchema = z.object({
  frequencia_id: z.string().uuid(),
  profissional_ids: z.array(z.string().uuid()).min(1),
});

export const inserirLinhasAuto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof AutoInsertSchema>) => AutoInsertSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_EDITAR);
    
    const { data: existentes, error: exErr } = await supabase
      .from("frequencia_profissional")
      .select("id, profissional_id, deleted_at, detalhes")
      .eq("frequencia_id", data.frequencia_id)
      .in("profissional_id", data.profissional_ids);
    if (exErr) throw new Error(exErr.message);

    const jaAtivos = new Set(
      (existentes ?? []).filter((r: any) => !r.deleted_at).map((r: any) => r.profissional_id),
    );
    const paraReativar = (existentes ?? [])
      .filter((r: any) => r.deleted_at && !ehExclusaoAdministrativa(r.detalhes))
      .map((r: any) => r.id as string);

    if (paraReativar.length) {
      const { error } = await supabase
        .from("frequencia_profissional")
        .update({ deleted_at: null, deleted_by: null, updated_by: userId } as never)
        .in("id", paraReativar);
      if (error) throw new Error(error.message);
    }

    const existentesIds = new Set([
      ...jaAtivos,
      ...(existentes ?? []).filter((r: any) => r.deleted_at).map((r: any) => r.profissional_id),
    ]);

    const { data: profsStatus } = await supabase
      .from("profissionais")
      .select("id, status, situacao_funcional")
      .in("id", data.profissional_ids);

    const rows = data.profissional_ids
      .filter((pid) => !existentesIds.has(pid))
      .map((pid) => {
        const p = profsStatus?.find((x) => x.id === pid);
        const rawStatus = (p?.situacao_funcional || p?.status || "").toLowerCase();
        let val: number | string = 0;
        
        if (rawStatus === "ferias" || rawStatus === "férias") val = "Férias";
        else if (rawStatus === "licenca_premio") val = "Licença Prêmio";
        else if (rawStatus === "licenca_maternidade") val = "Licença Maternidade";
        else if (rawStatus === "licenca_saude") val = "Licença Saúde";
        else if (rawStatus === "licenca_sem_vencimento") val = "Licença sem Vencimento";
        else if (rawStatus === "licenca_estudo") val = "Licença Estudo";
        else if (rawStatus.includes("licenca") || rawStatus.includes("licença")) val = "Licença";
        else if (rawStatus === "afastado_laudo" || rawStatus === "afastado por laudo" || rawStatus === "laudo") val = "Afastado por Laudo";
        else if (rawStatus === "afastado" || rawStatus === "afastamento_inss") val = "Afastamento por INSS";
        else if (rawStatus === "atestado") val = "Atestado";
        else if (rawStatus === "falta_pad") val = "Falta informada ao RH";
        else if (rawStatus === "vacancia") val = "Vacância";
        else if (rawStatus === "cedido") val = "Cedido";

        return {
          frequencia_id: data.frequencia_id,
          profissional_id: pid,
          created_by: userId,
          dias_trabalhados: val,
          faltas_justificadas: val,
          faltas_injustificadas: val,
          ferias: val,
          licencas: val,
          afastamentos: val,
          horas_extras: val,
          plantoes_extras: val,
          adicional_noturno: val,
          atestado: val,
          he_50: val,
          he_100: val,
          sobreaviso: val,
          incentivo: val,
        };
      });

    if (rows.length) {
      const { error } = await supabase.from("frequencia_profissional").insert(rows as never);
      if (error) throw new Error(error.message);
    }
    return { ok: true, inseridos: rows.length, reativados: paraReativar.length };
  });

const TipoAnexoEnum = z.enum(["frequencia", "frequencia_submissao"]);
export type TipoAnexoEntidade = z.infer<typeof TipoAnexoEnum>;

const AnexoSchema = z.object({
  entidade_id: z.string().uuid(),
  tipo_entidade: TipoAnexoEnum.default("frequencia"),
  subtipo: z.string().max(30).optional(),
  unidade_id: z.string().uuid().nullable().optional(),
  setor_id: z.string().uuid().nullable().optional(),
  secretaria_id: z.string().uuid().nullable().optional(),
  categoria_id: z.string().uuid().nullable().optional(),
  nome: z.string().min(1).max(255),
  storage_path: z.string().min(1).max(1024),
  mime_type: z.enum(ANEXO_MIMES_ACEITOS),
  tamanho_bytes: z.number().int().positive().max(ANEXO_TAMANHO_MAX),
});

export const registrarAnexoLinha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof AnexoSchema>) => AnexoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.DOCUMENTO_UPLOAD);
    const { data: doc, error } = await supabase
      .from("documentos")
      .insert({
        tipo_entidade: data.tipo_entidade,
        entidade_id: data.entidade_id,
        unidade_id: data.unidade_id ?? null,
        secretaria_id: data.secretaria_id ?? null,
        categoria_id: data.categoria_id ?? null,
        nome: data.nome,
        storage_path: data.storage_path,
        mime_type: data.mime_type,
        tamanho_bytes: data.tamanho_bytes,
        metadata: {
          entidade_id: data.entidade_id,
          tipo_entidade: data.tipo_entidade,
          ...(data.subtipo ? { folha: data.subtipo } : {}),
          ...(data.setor_id ? { setor_id: data.setor_id } : {}),
        },
        created_by: userId,
      } as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await emitEvento(supabase, EVENTOS.DOCUMENTO_ANEXADO, "documento", (doc as any)?.id ?? null, {
      tipo_entidade: data.tipo_entidade,
      entidade_id: data.entidade_id,
      nome: data.nome,
    });
    return { ok: true, id: (doc as any)?.id as string };
  });

const ListarAnexosSchema = z.object({
  entidade_id: z.string().uuid(),
  tipo_entidade: TipoAnexoEnum.default("frequencia"),
  subtipo: z.string().max(30).optional(),
  setor_id: z.string().uuid().optional(),
});

export const listarAnexosLinha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof ListarAnexosSchema>) => ListarAnexosSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase
      .from("documentos")
      .select("id, nome, mime_type, tamanho_bytes, storage_path, created_at, created_by")
      .eq("tipo_entidade", data.tipo_entidade)
      .eq("entidade_id", data.entidade_id)
      .is("deleted_at", null);
    if (data.subtipo) q = q.eq("metadata->>folha", data.subtipo);
    if (data.setor_id) q = q.eq("metadata->>setor_id", data.setor_id);
    const { data: docs, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const rows = docs ?? [];
    const autores = new Map<string, string>();
    const ids = [...new Set(rows.map((d: any) => d.created_by).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: us } = await supabase
        .from("usuarios")
        .select("id, nome_completo")
        .in("id", ids);
      for (const u of us ?? []) autores.set((u as any).id, (u as any).nome_completo);
    }

    const assinadas = await Promise.all(
      rows.map(async (d: any) => {
        const url = await assinarUrlDocumento(supabase, d.storage_path);
        return {
          id: d.id as string,
          nome: d.nome as string,
          mime_type: (d.mime_type ?? null) as string | null,
          tamanho_bytes: Number(d.tamanho_bytes ?? 0),
          created_at: d.created_at as string,
          enviado_por: autores.get(d.created_by) ?? null,
          url,
        };
      }),
    );

    if (assinadas.length) {
      await emitEvento(supabase, EVENTOS.DOCUMENTO_ANEXADO, "documento", data.entidade_id, {
        acao: "visualizacao",
        tipo_entidade: data.tipo_entidade,
        quantidade: assinadas.length,
        usuario_id: userId,
      });
    }
    return { anexos: assinadas };
  });

const RemoverAnexoSchema = z.object({
  documento_id: z.string().uuid(),
});

export const removerAnexoLinha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof RemoverAnexoSchema>) => RemoverAnexoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.DOCUMENTO_UPLOAD);

    const { data: doc, error: sErr } = await supabase
      .from("documentos")
      .select("id, storage_path, tipo_entidade")
      .eq("id", data.documento_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    const tipoEntidade = (doc as { tipo_entidade?: string } | null)?.tipo_entidade;
    if (!doc || !(TIPOS_ANEXO_FOLHA as readonly string[]).includes(tipoEntidade ?? "")) {
      throw new Error("Anexo não encontrado.");
    }
    const purgaApos = calcularPurgaApos(tipoEntidade);

    const { error: upErr } = await supabase
      .from("documentos")
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: userId,
        purga_apos: purgaApos,
      } as never)
      .eq("id", data.documento_id);
    if (upErr) throw new Error(upErr.message);

    await emitEvento(supabase, EVENTOS.DOCUMENTO_REMOVIDO, "documento", data.documento_id, {
      soft_delete: true,
      purga_apos: purgaApos,
    });
    return { ok: true };
  });

export const listarAnexosRemovidosLinha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof ListarAnexosSchema>) => ListarAnexosSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.DOCUMENTO_EXCLUIR);
    let q = supabase
      .from("documentos")
      .select("id, nome, mime_type, tamanho_bytes, storage_path, deleted_at, purga_apos")
      .eq("tipo_entidade", data.tipo_entidade)
      .eq("entidade_id", data.entidade_id)
      .not("deleted_at", "is", null);
    if (data.subtipo) q = q.eq("metadata->>folha", data.subtipo);
    if (data.setor_id) q = q.eq("metadata->>setor_id", data.setor_id);
    const { data: docs, error } = await q.order("deleted_at", { ascending: false });
    if (error) throw new Error(error.message);

    const rows = docs ?? [];
    return {
      anexos: await Promise.all(
        rows.map(async (d: Record<string, unknown>) => {
          const url = await assinarUrlDocumento(supabase, d.storage_path as string);
          return {
            id: d.id as string,
            nome: d.nome as string,
            mime_type: (d.mime_type ?? null) as string | null,
            tamanho_bytes: Number(d.tamanho_bytes ?? 0),
            deleted_at: d.deleted_at as string,
            purga_apos: (d.purga_apos ?? null) as string | null,
            url,
          };
        }),
      ),
    };
  });

export const restaurarAnexoLinha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof RemoverAnexoSchema>) => RemoverAnexoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.DOCUMENTO_EXCLUIR);
    const { error } = await supabase
      .from("documentos")
      .update({ deleted_at: null, deleted_by: null, purga_apos: null, updated_by: userId } as never)
      .eq("id", data.documento_id)
      .in("tipo_entidade", TIPOS_ANEXO_FOLHA);
    if (error) throw new Error(error.message);
    await emitEvento(supabase, EVENTOS.DOCUMENTO_ANEXADO, "documento", data.documento_id, {
      restaurado: true,
    });
    return { ok: true };
  });

const DescartarSchema = z.object({
  documento_ids: z.array(z.string().uuid()).min(1).max(50),
});

export const descartarAnexosPendentes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof DescartarSchema>) => DescartarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.DOCUMENTO_UPLOAD);

    const { data: docs, error } = await supabase
      .from("documentos")
      .select("id, storage_path, tipo_entidade, created_by")
      .in("id", data.documento_ids)
      .eq("created_by", userId)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);

    const alvos = (docs ?? []).filter((d: Record<string, unknown>) =>
      (TIPOS_ANEXO_FOLHA as readonly string[]).includes(String(d.tipo_entidade ?? "")),
    );
    if (!alvos.length) return { ok: true, descartados: 0 };

    const ids = alvos.map((d: Record<string, unknown>) => d.id as string);
    const agora = new Date().toISOString();

    const { data: marcados, error: uErr } = await supabase
      .from("documentos")
      .update({
        deleted_at: agora,
        deleted_by: userId,
        purga_apos: null,
      } as never)
      .in("id", ids)
      .select("id");
    if (uErr) throw new Error(uErr.message);

    const removidos = (marcados ?? []) as { id: string }[];
    if (!removidos.length) {
      throw new Error("Não foi possível descartar os anexos: sem permissão para alterar os registros.");
    }

    await emitEvento(supabase, EVENTOS.DOCUMENTO_REMOVIDO, "documento", removidos[0].id, {
      soft_delete: true,
      binario_retido: true,
      motivo: "envio_cancelado",
      quantidade: removidos.length,
    });
    return { ok: true, descartados: removidos.length };
  });


const AlterarStatusConjuntoSchema = z.object({
  frequencia_ids: z.array(z.string().uuid()).min(2).max(100),
  status: StatusEnum,
  observacoes: z.string().nullable().optional(),
});

/**
 * Decide um envio consolidado sem criar um segundo fluxo de aprovação:
 * revalida todas as folhas, sincroniza os mesmos metadados da aprovação
 * individual e registra histórico/evento em cada registro físico.
 */
export const alterarStatusFrequenciasConjunto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof AlterarStatusConjuntoSchema>) => AlterarStatusConjuntoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ids = [...new Set(data.frequencia_ids)];
    if (ids.length !== data.frequencia_ids.length) {
      throw new Error("O conjunto contém IDs repetidos. Atualize a lista antes de decidir.");
    }

    const perm = PERM_STATUS[data.status];
    if (perm) await ensurePermission(supabase, userId, perm);

    const { data: freqs, error: fErr } = await supabase
      .from("frequencias")
      .select(`
        id, tipo, status, setor_id, competencia_unidade_id,
        competencia_unidades:competencia_unidade_id!inner(
          unidade_id, competencia_id,
          unidades:unidade_id(id, nome, email_institucional),
          competencias:competencia_id(mes, ano, prazo_envio)
        ),
        perfis:perfis!frequencias_created_by_fkey(user_id, nome, user_email)
      `)
      .in("id", ids)
      .is("deleted_at", null);
    if (fErr) throw new Error(fErr.message);
    if ((freqs ?? []).length !== ids.length) {
      throw new Error("Uma ou mais folhas do conjunto não foram encontradas ou estão fora do seu escopo.");
    }

    const folhas = (freqs ?? []) as any[];
    const verificacao = validarConjuntoAprovacao(folhas, data.status);
    const base = verificacao.base as any;
    const cu = base.competencia_unidades as any;
    const unidadeId = cu?.unidade_id as string | undefined;
    const competenciaId = cu?.competencia_id as string | undefined;
    if (!unidadeId || !competenciaId) {
      throw new Error("Não foi possível confirmar a unidade e a competência do envio consolidado.");
    }

    // Reconsulta as folhas físicas para impedir que um cliente envie uma
    // seleção parcial (por exemplo, omitindo um setor ativo do mesmo envio).
    const { data: irmas, error: irmasErr } = await supabase
      .from("frequencias")
      .select("id, setor_id, total_profissionais")
      .eq("competencia_unidade_id", base.competencia_unidade_id)
      .eq("tipo", base.tipo)
      .is("deleted_at", null);
    if (irmasErr) throw new Error(irmasErr.message);
    const idsEsperados = (irmas ?? [])
      .filter((folha: any) => !folha.setor_id || Number(folha.total_profissionais ?? 0) > 0)
      .map((folha: any) => String(folha.id));
    validarConjuntoAprovacao(folhas, data.status, idsEsperados);

    if (data.status === "aprovada") {
      const [{ count: pend }, { count: pendLinhas }] = await Promise.all([
        supabase
          .from("frequencia_pendencias")
          .select("id", { count: "exact", head: true })
          .in("frequencia_id", ids)
          .in("status", ["aberta", "respondida"])
          .is("deleted_at", null),
        supabase
          .from("frequencia_pendencias_linhas")
          .select("id", { count: "exact", head: true })
          .in("frequencia_id", ids)
          .eq("status", "aberta"),
      ]);
      if ((pend ?? 0) + (pendLinhas ?? 0) > 0) {
        throw new Error(`Existem ${(pend ?? 0) + (pendLinhas ?? 0)} pendência(s) não resolvida(s) no conjunto.`);
      }

      // Mantém a checagem de duplicidade de Contratados da decisão individual.
      if (base.tipo === "contratados") {
        const { data: profs, error: profsErr } = await supabase
          .from("frequencias_contratados")
          .select("profissional_id, profissionais(nome_completo)")
          .eq("competencia_id", competenciaId)
          .eq("unidade_id", unidadeId)
          .eq("status", "rascunho")
          .is("deleted_at", null);
        if (profsErr) throw new Error(profsErr.message);

        for (const p of profs ?? []) {
          const { data: duplicado, error: duplicadoErr } = await supabase.rpc("check_frequencia_duplicada", {
            _profissional_id: p.profissional_id,
            _competencia_id: competenciaId,
          });
          if (duplicadoErr) throw new Error(duplicadoErr.message);
          if (duplicado) {
            const profissional = (p as any).profissionais?.nome_completo ?? "Profissional";
            throw new Error(`Frequência duplicada! ${profissional} já tem frequência aprovada em outra unidade neste mês.`);
          }
        }
      }

      // Executa a mesma sincronização prévia usada na aprovação individual,
      // para cada cabeçalho físico do grupo (Geral e setores).
      // Em Efetivos com divisão setorial, sincronizar a folha Geral como
      // se fosse isolada poderia recalcular seu total usando somente suas
      // linhas físicas e zerar o consolidado da unidade. Os setores são a
      // fonte de detalhe; o cabeçalho Geral mantém o total validado no envio.
      const folhasParaSincronizar = base.tipo === "efetivos" && folhas.some((folha: any) => !!folha.setor_id)
        ? folhas.filter((folha: any) => !!folha.setor_id)
        : folhas;
      for (const folha of folhasParaSincronizar) {
        await orquestrarSincronizacao({
          data: {
            evento: "FOLHA_APROVADA",
            tipo: base.tipo as "efetivos" | "contratados",
            competencia_id: competenciaId,
            unidade_id: unidadeId,
            setor_id: folha.setor_id ?? undefined,
          },
        });
      }
    }

    const { data: perfil } = await supabase
      .from("perfis")
      .select("nome, codigo")
      .eq("id", (context as any).user?.user_metadata?.perfil_id || "")
      .maybeSingle();

    const agora = new Date().toISOString();
    const patch: Record<string, unknown> = { status: data.status, updated_by: userId };
    if (data.status === "enviada") {
      patch.enviada_por = userId;
      patch.data_envio = agora;
    }
    if (data.status === "aprovada") {
      patch.aprovada_por = userId;
      patch.data_aprovacao = agora;
    }

    let atualizadas: { id: string }[] = [];
    if (data.status === "devolvida" && base.tipo === "contratados") {
      // A RPC mantém cabeçalhos e linhas individuais na mesma transação.
      const { data: rpcResult, error: devolucaoErr } = await (supabase as any).rpc(
        "devolver_frequencias_contratados_transacional",
        {
          _frequencia_ids: ids,
          _justificativa: data.observacoes ?? null,
        },
      );
      if (devolucaoErr) throw new Error(devolucaoErr.message);
      if (Number((rpcResult as any)?.frequencias_atualizadas ?? 0) !== ids.length) {
        throw new Error("Nem todas as folhas do conjunto foram devolvidas.");
      }
      atualizadas = ids.map((id) => ({ id }));
    } else {
      // O orquestrador prévio pode confirmar "aprovada" quando todas as
      // linhas já estão aprovadas. Aceitamos apenas esse avanço idempotente.
      const statusAnterior = verificacao.statusAnterior as Database["public"]["Enums"]["status_frequencia"];
      const statusPermitidos: Database["public"]["Enums"]["status_frequencia"][] = data.status === "aprovada"
        ? [statusAnterior, "aprovada"]
        : [statusAnterior];
      const { data: rowsAtualizadas, error: upErr } = await supabase
        .from("frequencias")
        .update(patch as never)
        .in("id", ids)
        .in("status", statusPermitidos)
        .select("id");
      if (upErr) throw new Error(upErr.message);
      atualizadas = (rowsAtualizadas ?? []) as { id: string }[];
      if (atualizadas.length !== ids.length) {
        throw new Error("Uma folha do conjunto mudou de situação durante a decisão. Atualize a lista e tente novamente.");
      }
    }

    // Assinatura institucional: cada folha física mantém seu próprio snapshot.
    if (data.status === "aprovada") {
      try {
        const assinatura = await obterAssinaturaInstitucionalAtual(
          base.tipo === "efetivos" ? "folha_efetivos" : "folha_contratados",
          { unidadeId, perfilCodigo: perfil?.codigo || null },
        );
        if (assinatura) {
          const snapshots = folhas.map((folha: any) => ({
            frequencia_id: folha.id,
            acao: "aprovar",
            usuario_id: userId,
            assinatura_id: assinatura.assinatura_id,
            storage_path: assinatura.storage_path,
            titular_nome: assinatura.titular_nome || "Não informado",
            titular_cargo: assinatura.titular_cargo,
            posicao_x: assinatura.posicao_x,
            posicao_y: assinatura.posicao_y,
            tamanho_percentual: assinatura.tamanho_percentual,
            alinhamento: assinatura.alinhamento,
            metadata: assinatura.metadata || {},
          }));
          const { error: snapshotErr } = await supabase
            .from("frequencia_assinaturas_snapshot")
            .upsert(snapshots as never, { onConflict: "frequencia_id, acao" });
          if (snapshotErr) logger.error("snapshot.capture.failed", { error: snapshotErr, frequencia_ids: ids });
        }
      } catch (snapErr) {
        logger.error("snapshot.capture.failed", { error: snapErr, frequencia_ids: ids });
      }
    }

    // Rejeição/devolução gera uma notificação única para a unidade, mas cada
    // folha física recebe sua própria pendência automática e trilha.
    if (data.status === "rejeitada" || data.status === "devolvida") {
      const geral = folhas.find((folha: any) => !folha.setor_id) ?? folhas[0];
      const { notificarRejeicaoFolha } = await import("./notificar-rejeicao.server");
      await notificarRejeicaoFolha({
        frequenciaId: geral.id,
        status: data.status,
        justificativa: data.observacoes ?? null,
        autorId: userId,
      });

      const { abrirPendenciaAutomatica } = await import("./pendencias-auto.server");
      const prazo = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      for (const folha of folhas) {
        await abrirPendenciaAutomatica({
          titulo: data.status === "rejeitada"
            ? "Folha de frequência rejeitada — correção necessária"
            : "Folha de frequência devolvida para correção",
          descricao: data.observacoes ?? "A folha precisa ser corrigida e reenviada.",
          categoria: "folha",
          prioridade: data.status === "rejeitada" ? "alta" : "media",
          origem_tipo: `folha_${data.status}`,
          origem_id: folha.id,
          unidade_id: unidadeId,
          competencia_id: competenciaId,
          competencia_unidade_id: base.competencia_unidade_id,
          frequencia_id: folha.id,
          prazo,
          sla_horas: 7 * 24,
          autor_id: userId,
          dados: { status_anterior: verificacao.statusAnterior, status_novo: data.status },
        });
      }
    }

    // Aprovação encerra pendências automáticas associadas a cada folha do grupo.
    if (data.status === "aprovada") {
      const { resolverPendenciaAutomatica } = await import("./pendencias-auto.server");
      for (const folha of folhas) {
        for (const origem of ["folha_rejeitada", "folha_devolvida", "prazo_envio_vencido"]) {
          await resolverPendenciaAutomatica({
            origem_tipo: origem,
            origem_id: folha.id,
            comentario: "Folha aprovada — pendência encerrada automaticamente.",
            autor_id: userId,
          });
        }
      }
    }

    const label = ACAO_LABEL[data.status] ?? "Alteração de status";
    const foraPrazo = data.status === "enviada"
      && !!cu?.competencias?.prazo_envio
      && new Date() > new Date(cu.competencias.prazo_envio + "T23:59:59");
    const acaoFinal = foraPrazo ? `${label} (FORA DO PRAZO)` : label;

    const historicos = folhas.map((folha: any) => ({
      frequencia_id: folha.id,
      status_anterior: folha.status,
      status_novo: data.status,
      acao: `${acaoFinal} — envio consolidado da unidade`,
      justificativa: data.observacoes ?? `Ação aplicada ao envio consolidado da unidade (${ids.length} folhas).`,
      executado_por: userId,
      executado_nome: perfil?.nome || "Usuário HSM",
      executado_perfil: perfil?.codigo || "Indefinido",
    }));
    const { error: hErr } = await supabase
      .from("frequencia_historico")
      .insert(historicos as never);
    if (hErr) throw new Error(hErr.message);

    const tipoEvento = EVENTO_STATUS[data.status];
    if (tipoEvento) {
      for (const id of ids) {
        await emitEvento(supabase, tipoEvento, "frequencia", id, {
          status_anterior: verificacao.statusAnterior,
          status_novo: data.status,
          envio_consolidado_unidade: true,
        });
      }
    }

    // A aprovação comunica cada solicitante distinto uma única vez.
    if (data.status === "aprovada") {
      try {
        const solicitantes = [...new Set(
          folhas.map((folha: any) => folha.perfis?.user_email as string | null)
            .filter((email): email is string => !!email && email.includes("@")),
        )];
        if (solicitantes.length) {
          const unidadeNome = cu?.unidades?.nome || "Unidade não identificada";
          const competenciaStr = cu?.competencias
            ? `${String(cu.competencias.mes).padStart(2, "0")}/${cu.competencias.ano}`
            : "—";
          const baseUrl = process.env["VITE_APP_URL"] || "http://localhost:8080";
          const html = generateEmailTemplate({
            title: "Folha Aprovada",
            message: `A folha consolidada de frequência da unidade ${unidadeNome} foi aprovada com sucesso.`,
            ctaLabel: "Ver Detalhes",
            ctaUrl: `${baseUrl}/aprovacoes`,
            details: [
              { label: "Unidade", value: unidadeNome },
              { label: "Competência", value: competenciaStr },
              { label: "Status", value: "Aprovada" },
              { label: "Folhas", value: String(ids.length) },
            ],
          });
          for (const email of solicitantes) {
            await sendEmail({
              to: email,
              subject: `[Confirmação] Folha Aprovada: ${unidadeNome} - ${competenciaStr}`,
              html,
            });
          }
        }
      } catch (emailErr) {
        logger.error("email.trigger.failed", { error: emailErr, frequencia_ids: ids });
      }
    }

    return { ok: true, atualizadas: atualizadas.length };
  });
