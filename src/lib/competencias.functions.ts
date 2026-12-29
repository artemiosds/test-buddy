import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ACOES, EVENTOS, ensurePermission, emitEvento } from "./authz.server";
import { classificarVinculosUnidade } from "./competencia-unit-links";
import { transicaoCompetenciaPermitida } from "./competencia-status";

const CriarSchema = z.object({
  ano: z.number().int().min(2000).max(2100),
  mes: z.number().int().min(1).max(12),
  data_inicio: z.string().min(10),
  data_fim: z.string().min(10),
  prazo_envio: z.string().nullable().optional(),
  prazo_analise: z.string().nullable().optional(),
  secretaria_id: z.string().uuid(),
  descricao: z.string().nullable().optional(),
  observacoes: z.string().nullable().optional(),
});

export const criarCompetencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CriarSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_CRIAR, {
      _secretaria_id: data.secretaria_id,
    });

    const { error, data: row } = await context.supabase
      .from("competencias")
      .insert({
        ano: data.ano,
        mes: data.mes,
        data_inicio: data.data_inicio,
        data_fim: data.data_fim,
        prazo_envio: data.prazo_envio ?? null,
        prazo_analise: data.prazo_analise ?? null,
        secretaria_id: data.secretaria_id,
        descricao: data.descricao ?? null,
        observacoes: data.observacoes ?? null,
        status: "aberta",
        created_by: context.userId,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);
    const id = row.id as string;

    // As unidades ativas são vinculadas pelo trigger existente
    // trg_competencias_auto_vincular; não repetir INSERT aqui, pois a relação
    // tem chave única (competencia_id, unidade_id).

    await emitEvento(context.supabase, EVENTOS.COMPETENCIA_CRIADA, "competencia", id, {
      ano: data.ano,
      mes: data.mes,
      secretaria_id: data.secretaria_id,
    });

    // Notificação (in-app + mural + e-mail) para usuários vinculados às unidades
    let notificacoes: {
      usuarios: number;
      notificacoes: number;
      notificacoes_falhas: number;
      emails: number;
      emails_ja_enviados: number;
      emails_falhos: number;
      erro?: string;
    } = {
      usuarios: 0,
      notificacoes: 0,
      notificacoes_falhas: 0,
      emails: 0,
      emails_ja_enviados: 0,
      emails_falhos: 0,
    };
    try {
      const { notificarNovaCompetencia } = await import("./notificar-competencia.server");
      const r = await notificarNovaCompetencia(id, context.userId);
      notificacoes = {
        usuarios: r.usuarios,
        notificacoes: r.notificacoes,
        notificacoes_falhas: r.notificacoes_falhas,
        emails: r.emails,
        emails_ja_enviados: r.emails_ja_enviados,
        emails_falhos: r.emails_falhos,
        erro: r.erro ?? undefined,
      };
    } catch (mailErr) {
      console.error("Erro ao enviar notificações de nova competência:", mailErr);
      notificacoes = {
        usuarios: 0,
        notificacoes: 0,
        notificacoes_falhas: -1,
        emails: 0,
        emails_ja_enviados: 0,
        emails_falhos: -1,
        erro: (mailErr as Error)?.message ?? "Falha desconhecida no envio de notificações",
      };
    }

    return { id, notificacoes };
  });

const EditarSchema = z.object({
  id: z.string().uuid(),
  ano: z.number().int().min(2000).max(2100).optional(),
  mes: z.number().int().min(1).max(12).optional(),
  data_inicio: z.string().min(10).optional(),
  data_fim: z.string().min(10).optional(),
  descricao: z.string().nullable().optional(),
  observacoes: z.string().nullable().optional(),
  prazo_envio: z.string().nullable().optional(),
  prazo_analise: z.string().nullable().optional(),
  secretaria_id: z.string().uuid().optional(),
});

export const editarCompetencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => EditarSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_EDITAR);
    const patch: Record<string, unknown> = { updated_by: context.userId };
    if (data.ano !== undefined) patch.ano = data.ano;
    if (data.mes !== undefined) patch.mes = data.mes;
    if (data.data_inicio !== undefined) patch.data_inicio = data.data_inicio;
    if (data.data_fim !== undefined) patch.data_fim = data.data_fim;
    if (data.secretaria_id !== undefined) patch.secretaria_id = data.secretaria_id;
    if (data.descricao !== undefined) patch.descricao = data.descricao;
    if (data.observacoes !== undefined) patch.observacoes = data.observacoes;
    if (data.prazo_envio !== undefined) patch.prazo_envio = data.prazo_envio;
    if (data.prazo_analise !== undefined) patch.prazo_analise = data.prazo_analise;
    const { error } = await context.supabase
      .from("competencias")
      .update(patch as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await emitEvento(context.supabase, EVENTOS.COMPETENCIA_EDITADA, "competencia", data.id, patch);
    return { id: data.id };
  });

const STATUS_FOLHA_FINAL = new Set(["aprovada", "arquivada"]);

async function resumirPendenciasEncerramento(supabase: any, competenciaId: string) {
  const { data, error } = await supabase
    .from("frequencias")
    .select(
      "id, tipo, status, setor_id, setores(nome), competencia_unidades!inner(competencia_id, unidade_id, unidades(nome))",
    )
    .eq("competencia_unidades.competencia_id", competenciaId)
    .is("deleted_at", null);

  if (error) throw new Error(error.message);

  const pendencias = (data ?? [])
    .filter((f: any) => !STATUS_FOLHA_FINAL.has(String(f.status ?? "").toLowerCase()))
    .map((f: any) => ({
      id: String(f.id),
      tipo: String(f.tipo ?? ""),
      status: String(f.status ?? ""),
      unidade:
        (Array.isArray(f.competencia_unidades?.unidades)
          ? f.competencia_unidades?.unidades?.[0]?.nome
          : f.competencia_unidades?.unidades?.nome) ?? "Unidade não identificada",
      setor:
        (Array.isArray(f.setores) ? f.setores?.[0]?.nome : f.setores?.nome) ??
        (f.setor_id ? "Setor não identificado" : "Folha Geral"),
    }));

  const porStatus: Record<string, number> = {};
  for (const item of pendencias) {
    porStatus[item.status] = (porStatus[item.status] ?? 0) + 1;
  }

  return {
    total: pendencias.length,
    por_status: porStatus,
    pendencias,
  };
}

const ResumoEncerramentoSchema = z.object({ id: z.string().uuid() });

export const obterResumoEncerramentoCompetencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ResumoEncerramentoSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_ENCERRAR);
    return resumirPendenciasEncerramento(context.supabase, data.id);
  });

const StatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["aberta", "em_processamento", "encerrada", "arquivada"]),
  motivo: z.string().optional(),
  forcar: z.boolean().optional().default(false),
});

export const alterarStatusCompetencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => StatusSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: atual, error: atualError } = await context.supabase
      .from("competencias")
      .select("id, status, secretaria_id")
      .eq("id", data.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (atualError) throw new Error(atualError.message);
    if (!atual) throw new Error("Competência não encontrada ou sem acesso.");

    if (!transicaoCompetenciaPermitida(atual.status, data.status)) {
      throw new Error(`Não é permitido alterar a competência de "${atual.status}" para "${data.status}". Atualize a lista e confira o status atual.`);
    }

    // A ação é verificada no escopo da secretaria antes de qualquer alteração.
    const acaoPorDestino: Record<string, string> = {
      encerrada: ACOES.COMPETENCIA_ENCERRAR,
      arquivada: ACOES.COMPETENCIA_ARQUIVAR,
      aberta: ACOES.COMPETENCIA_REABRIR,
      em_processamento: ACOES.COMPETENCIA_EDITAR,
    };
    const acao = acaoPorDestino[data.status] ?? ACOES.COMPETENCIA_EDITAR;
    await ensurePermission(context.supabase, context.userId, acao, {
      _secretaria_id: atual.secretaria_id,
    });
    // A política existente de UPDATE também exige competencia.editar.
    if (acao !== ACOES.COMPETENCIA_EDITAR) {
      await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_EDITAR, {
        _secretaria_id: atual.secretaria_id,
      });
    }

    let resumoEncerramento: Awaited<ReturnType<typeof resumirPendenciasEncerramento>> | null = null;
    if (data.status === "encerrada") {
      resumoEncerramento = await resumirPendenciasEncerramento(context.supabase, data.id);
      if (resumoEncerramento.total > 0 && !data.forcar) {
        throw new Error(
          `Existem ${resumoEncerramento.total} folha(s) ainda não finalizadas. Confirme o encerramento manual para fechar a competência mesmo com essas pendências.`,
        );
      }
      if (resumoEncerramento.total > 0 && (data.motivo?.trim().length ?? 0) < 3) {
        throw new Error("Informe uma justificativa com pelo menos 3 caracteres para encerrar com folhas pendentes.");
      }
    } else if (data.status === "aberta" && (!data.motivo || !data.motivo.trim())) {
      throw new Error("Motivo da reabertura é obrigatório.");
    }

    const patch: Record<string, unknown> = { status: data.status, updated_by: context.userId };
    if (data.status === "aberta" && data.motivo !== undefined) {
      patch.motivo_reabertura = data.motivo;
    }

    const { count: alterados, error } = await context.supabase
      .from("competencias")
      .update(patch as never, { count: "exact" })
      .eq("id", data.id)
      .eq("status", atual.status);
    if (error) throw new Error(error.message);
    if (alterados !== 1) {
      throw new Error("A competência foi alterada por outra operação. Atualize a lista e confira o status atual.");
    }

    const EVENTO_POR_DESTINO: Record<string, string> = {
      encerrada: EVENTOS.COMPETENCIA_ENCERRADA,
      arquivada: EVENTOS.COMPETENCIA_ARQUIVADA,
      aberta: EVENTOS.COMPETENCIA_REABERTA,
    };
    const tipoEvento = EVENTO_POR_DESTINO[data.status];
    if (tipoEvento) {
      await emitEvento(context.supabase, tipoEvento, "competencia", data.id, {
        motivo: data.motivo ?? null,
        status_anterior: atual.status,
        status_novo: data.status,
        encerramento_manual_forcado:
          data.status === "encerrada" ? Boolean(data.forcar && (resumoEncerramento?.total ?? 0) > 0) : false,
        folhas_pendentes_no_encerramento:
          data.status === "encerrada" ? (resumoEncerramento?.total ?? 0) : undefined,
        pendencias_no_encerramento:
          data.status === "encerrada" ? resumoEncerramento?.pendencias.slice(0, 100) ?? [] : undefined,
      });
    }
    return { id: data.id };
  });

const VincularSchema = z.object({
  competencia_id: z.string().uuid(),
  unidade_ids: z.array(z.string().uuid()).min(1),
});

export const vincularUnidadesCompetencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => VincularSchema.parse(d))
  .handler(async ({ data, context }) => {
    const unidadeIds = [...new Set(data.unidade_ids)];
    const { data: competencia, error: competenciaError } = await context.supabase
      .from("competencias")
      .select("id, secretaria_id, status")
      .eq("id", data.competencia_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (competenciaError) throw new Error(competenciaError.message);
    if (!competencia) throw new Error("Competência não encontrada ou sem acesso.");
    if (competencia.status !== "aberta") {
      throw new Error("Somente competências abertas permitem vincular ou restaurar unidades.");
    }

    await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_EDITAR, {
      _secretaria_id: competencia.secretaria_id,
    });

    const { data: unidades, error: unidadesError } = await context.supabase
      .from("unidades")
      .select("id, secretaria_id, status")
      .in("id", unidadeIds)
      .is("deleted_at", null);
    if (unidadesError) throw new Error(unidadesError.message);
    const unidadesValidas = new Set(
      (unidades ?? [])
        .filter(u => u.secretaria_id === competencia.secretaria_id && u.status === "ativa")
        .map(u => u.id),
    );
    const rejeitada = unidadeIds.filter(id => !unidadesValidas.has(id));
    if (rejeitada.length) {
      throw new Error("Uma ou mais unidades não estão ativas, não pertencem à secretaria da competência ou não estão no seu escopo de acesso.");
    }
    for (const unidadeId of unidadeIds) {
      await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_EDITAR, {
        _unidade_id: unidadeId,
        _secretaria_id: competencia.secretaria_id,
      });
      // A restauração usa UPDATE; a inclusão usa INSERT e sua própria permissão RLS.
      // Validar ambos antes da primeira gravação evita operações parciais em seleções mistas.
      await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_CRIAR, {
        _unidade_id: unidadeId,
        _secretaria_id: competencia.secretaria_id,
      });
    }

    const { data: vinculosAtivos, error: ativosError } = await context.supabase
      .from("competencia_unidades")
      .select("unidade_id")
      .eq("competencia_id", data.competencia_id)
      .in("unidade_id", unidadeIds)
      .is("deleted_at", null);
    if (ativosError) throw new Error(ativosError.message);

    // A relação possui chave única histórica. Primeiro reativa registros lógicos
    // existentes; somente as unidades realmente novas recebem INSERT.
    const { data: vinculosRestaurados, error: restauracaoError } = await context.supabase
      .from("competencia_unidades")
      .update({ deleted_at: null, deleted_by: null, updated_by: context.userId })
      .eq("competencia_id", data.competencia_id)
      .in("unidade_id", unidadeIds)
      .not("deleted_at", "is", null)
      .select("id, unidade_id");
    if (restauracaoError) throw new Error(restauracaoError.message);

    const plano = classificarVinculosUnidade(
      unidadeIds,
      (vinculosAtivos ?? []).map(v => v.unidade_id),
      (vinculosRestaurados ?? []).map(v => v.unidade_id),
    );

    let vinculosNovos: Array<{ id: string; unidade_id: string }> = [];
    if (plano.novas.length) {
      const novasRelacoes = plano.novas.map(unidadeId => ({
        competencia_id: data.competencia_id,
        unidade_id: unidadeId,
        status: "nao_iniciada" as const,
        created_by: context.userId,
      }));
      const { data: inseridos, error: insercaoError } = await context.supabase
        .from("competencia_unidades")
        .upsert(novasRelacoes, {
          onConflict: "competencia_id,unidade_id",
          ignoreDuplicates: true,
        })
        .select("id, unidade_id");
      if (insercaoError) throw new Error(insercaoError.message);
      vinculosNovos = inseridos ?? [];
    }

    const email = typeof context.claims?.email === "string" ? context.claims.email : null;
    const registrosAuditoria = [
      ...(vinculosRestaurados ?? []).map(v => ({
        usuario_id: context.userId,
        usuario_email: email,
        operacao: "update" as const,
        tabela: "competencia_unidades",
        registro_id: v.id,
        valor_anterior: { deleted_at: "preenchido" },
        valor_novo: { deleted_at: null },
        contexto: {
          acao: "restaurar_vinculo_unidade_competencia",
          competencia_id: data.competencia_id,
          unidade_id: v.unidade_id,
        },
      })),
      ...vinculosNovos.map(v => ({
        usuario_id: context.userId,
        usuario_email: email,
        operacao: "insert" as const,
        tabela: "competencia_unidades",
        registro_id: v.id,
        valor_anterior: null,
        valor_novo: {
          competencia_id: data.competencia_id,
          unidade_id: v.unidade_id,
          status: "nao_iniciada",
        },
        contexto: {
          acao: "vincular_unidade_competencia",
          competencia_id: data.competencia_id,
          unidade_id: v.unidade_id,
        },
      })),
    ];
    if (registrosAuditoria.length) {
      const { error: auditError } = await context.supabase
        .from("audit_log")
        .insert(registrosAuditoria as never);
      if (auditError) {
        throw new Error(`Vínculos atualizados, mas não foi possível registrar a auditoria: ${auditError.message}`);
      }
    }

    return {
      count: plano.restauradas.length + plano.novas.length,
      restauradas: plano.restauradas.length,
      jaVinculadas: plano.jaAtivas.length,
      novas: plano.novas.length,
    };
  });

export const desvincularUnidadeCompetencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: vinculo, error: vinculoError } = await context.supabase
      .from("competencia_unidades")
      .select("id, competencia_id, unidade_id, status")
      .eq("id", data.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (vinculoError) throw new Error(vinculoError.message);
    if (!vinculo) throw new Error("Vínculo não encontrado ou já removido.");
    if (vinculo.status !== "nao_iniciada") {
      throw new Error("Somente vínculos ainda não iniciados podem ser removidos.");
    }

    const { data: competencia, error: competenciaError } = await context.supabase
      .from("competencias")
      .select("secretaria_id, status")
      .eq("id", vinculo.competencia_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (competenciaError) throw new Error(competenciaError.message);
    if (!competencia) throw new Error("Competência não encontrada ou sem acesso.");
    if (competencia.status !== "aberta") {
      throw new Error("Somente competências abertas permitem desvincular unidades.");
    }

    await ensurePermission(context.supabase, context.userId, ACOES.COMPETENCIA_EDITAR, {
      _unidade_id: vinculo.unidade_id,
      _secretaria_id: competencia.secretaria_id,
    });

    const removidoEm = new Date().toISOString();
    const { count: alterados, error } = await context.supabase
      .from("competencia_unidades")
      .update(
        { deleted_at: removidoEm, deleted_by: context.userId },
        { count: "exact" },
      )
      .eq("id", data.id)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    // A política de SELECT oculta vínculos excluídos logicamente; não usar
    // RETURNING aqui, pois a leitura posterior à alteração seria filtrada pelo RLS.
    if (alterados !== 1) {
      throw new Error("O vínculo mudou durante a operação ou não está no seu escopo. Atualize a lista e tente novamente.");
    }

    const { error: auditError } = await context.supabase
      .from("audit_log")
      .insert({
        usuario_id: context.userId,
        usuario_email: typeof context.claims?.email === "string" ? context.claims.email : null,
        operacao: "update",
        tabela: "competencia_unidades",
        registro_id: vinculo.id,
        valor_anterior: { deleted_at: null, status: vinculo.status },
        valor_novo: { deleted_at: removidoEm, status: vinculo.status },
        contexto: {
          acao: "desvincular_unidade_competencia",
          competencia_id: vinculo.competencia_id,
          unidade_id: vinculo.unidade_id,
        },
      } as never);
    if (auditError) throw new Error(`Vínculo removido, mas não foi possível registrar a auditoria: ${auditError.message}`);

    return { id: data.id };
  });

const IniciarFreqSchema = z.object({
  competencia_unidade_id: z.string().uuid(),
  tipo: z.enum(["contratados", "efetivos"]),
});

export const iniciarFrequencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => IniciarFreqSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensurePermission(context.supabase, context.userId, ACOES.FREQUENCIA_CRIAR);
    const { data: row, error } = await context.supabase
      .from("frequencias")
      .insert({
        competencia_unidade_id: data.competencia_unidade_id,
        tipo: data.tipo,
        status: "rascunho",
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const id = row.id as string;
    await emitEvento(context.supabase, EVENTOS.FREQUENCIA_INICIADA, "frequencia", id, {
      competencia_unidade_id: data.competencia_unidade_id,
      tipo: data.tipo,
    });
    return { id };
  });
