// Módulo Genérico de Pendências Institucionais — Workflow Corporativo.
// Todas as mutações executam no servidor via createServerFn, com validação
// obrigatória de has_permission() e emissão de Eventos de Domínio.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACOES, EVENTOS, emitEvento, ensurePermission, withObservability } from "./authz.server";

// ---------- Schemas ----------
const CategoriaSchema = z.enum(["frequencia", "documento", "ponto", "folha", "geral"]);
const PrioridadeSchema = z.enum(["baixa", "media", "alta", "critica"]);

const CriarSchema = z.object({
  titulo: z.string().min(3, "Título obrigatório"),
  descricao: z.string().optional().nullable(),
  categoria: CategoriaSchema.default("geral"),
  prioridade: PrioridadeSchema.default("media"),
  secretaria_id: z.string().uuid(),
  unidade_id: z.string().uuid().nullable().optional(),
  origem_tipo: z.string().optional().nullable(),
  origem_id: z.string().uuid().optional().nullable(),
  frequencia_id: z.string().uuid().optional().nullable(),
  frequencia_profissional_id: z.string().uuid().optional().nullable(),
  responsavel_id: z.string().uuid().optional().nullable(),
  prazo: z.string().optional().nullable(), // YYYY-MM-DD
  sla_horas: z.number().int().positive().optional().nullable(),
});

// ---------- Helpers ----------
async function loadEscopo(supabase: any, id: string) {
  const { data, error } = await supabase
    .from("pendencias")
    .select("id, status, secretaria_id, unidade_id, correlation_id, categoria")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Pendência não encontrada.");
  return data as {
    id: string;
    status: string;
    secretaria_id: string | null;
    unidade_id: string | null;
    correlation_id: string;
    categoria: string;
  };
}

async function registrarHistorico(
  supabase: any,
  args: {
    pendencia_id: string;
    acao: string;
    status_anterior?: string | null;
    status_novo?: string | null;
    comentario?: string | null;
    autor_id: string;
    evento_id?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  await supabase.from("pendencia_historico").insert({
    pendencia_id: args.pendencia_id,
    acao: args.acao,
    status_anterior: args.status_anterior ?? null,
    status_novo: args.status_novo ?? null,
    comentario: args.comentario ?? null,
    autor_id: args.autor_id,
    evento_id: args.evento_id ?? null,
    metadata: args.metadata ?? {},
  });
}

// =============================================================
// LISTAR
// =============================================================
/** Status considerados "em aberto" para badge, KPIs e relatórios. */
export const PENDENCIA_STATUS_EM_ABERTO = [
  "aberta",
  "em_analise",
  "aguardando_resposta",
  "respondida",
  "reaberta",
] as const;

const FiltroSchema = z.object({
  status: z.string().nullish(),
  categoria: z.string().nullish(),
  prioridade: z.string().nullish(),
  unidade_id: z.string().uuid().nullish(),
  secretaria_id: z.string().uuid().nullish(),
  responsavel_id: z.string().uuid().nullish(),
  frequencia_id: z.string().uuid().nullish(),
  somente_atrasadas: z.boolean().nullish(),
  /** Todos os status em aberto (mesma regra da contagem do cartão). */
  somente_abertas: z.boolean().nullish(),
  /** Prazo cadastrado vencendo nas próximas 72h (ainda não vencido). */
  somente_vencendo: z.boolean().nullish(),
  q: z.string().nullish(),
  limit: z.number().int().positive().max(500).default(50),
  offset: z.number().int().min(0).default(0),
});

export type PendenciaFiltro = z.input<typeof FiltroSchema>;

function aplicarFiltros(q: any, data: z.infer<typeof FiltroSchema>) {
  if (data.status) q = q.eq("status", data.status as any);
  if (data.categoria) q = q.eq("categoria", data.categoria as any);
  if (data.prioridade) q = q.eq("prioridade", data.prioridade as any);
  if (data.unidade_id) q = q.eq("unidade_id", data.unidade_id);
  if (data.secretaria_id) q = q.eq("secretaria_id", data.secretaria_id);
  if (data.responsavel_id) q = q.eq("responsavel_id", data.responsavel_id);
  if (data.frequencia_id) q = q.eq("frequencia_id", data.frequencia_id);
  if (data.q) q = q.or(`titulo.ilike.%${data.q}%,numero.ilike.%${data.q}%`);
  if (data.somente_abertas) {
    q = q.in("status", [...PENDENCIA_STATUS_EM_ABERTO]);
  }
  if (data.somente_atrasadas) {
    q = q
      .lt("prazo", new Date().toISOString())
      .in("status", [...PENDENCIA_STATUS_EM_ABERTO]);
  }
  if (data.somente_vencendo) {
    const agora = new Date();
    q = q
      .gte("prazo", agora.toISOString())
      .lte("prazo", new Date(agora.getTime() + 72 * 3600_000).toISOString())
      .in("status", [...PENDENCIA_STATUS_EM_ABERTO]);
  }
  return q;
}

export const listPendencias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: PendenciaFiltro | undefined) => FiltroSchema.parse(input ?? {}))
  .handler(
    withObservability("pendencia.listar", async ({ data, context }) => {
      const { supabase } = context;
      let q = supabase
        .from("pendencias")
        .select(
          "id, numero, titulo, categoria, prioridade, status, secretaria_id, unidade_id, responsavel_id, prazo, aberta_em, respondida_em, resolvida_em, frequencia_id, frequencia_profissional_id, origem_tipo",
          { count: "exact" },
        )
        .is("deleted_at", null)
        .order("aberta_em", { ascending: false })
        .range(data.offset, data.offset + data.limit - 1);

      q = aplicarFiltros(q, data);

      const { data: rows, error, count } = await q;
      if (error) throw new Error(error.message);
      return { rows: rows ?? [], total: count ?? 0, offset: data.offset, limit: data.limit };
    }),
  );

/**
 * Contagem única de pendências institucionais em aberto — fonte de verdade
 * do badge do menu, dos painéis e dos relatórios (evita números divergentes).
 */
export const contarPendenciasAbertas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { unidade_id?: string | null } | undefined) =>
    z.object({ unidade_id: z.string().uuid().nullish() }).parse(input ?? {}),
  )
  .handler(
    withObservability("pendencia.contar", async ({ data, context }) => {
      const { supabase } = context;
      const base = () => {
        let q = supabase
          .from("pendencias")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null);
        if (data.unidade_id) q = q.eq("unidade_id", data.unidade_id);
        return q;
      };

      const [abertas, atrasadas] = await Promise.all([
        base().in("status", [...PENDENCIA_STATUS_EM_ABERTO]),
        base()
          .in("status", [...PENDENCIA_STATUS_EM_ABERTO])
          .lt("prazo", new Date().toISOString()),
      ]);
      if (abertas.error) throw new Error(abertas.error.message);
      if (atrasadas.error) throw new Error(atrasadas.error.message);
      return { abertas: abertas.count ?? 0, atrasadas: atrasadas.count ?? 0 };
    }),
  );

/**
 * Dados do comparativo "mês corrente × mês anterior" da tela de Pendências
 * (somente leitura). Mesmo escopo da lista: autenticação + RLS, com o
 * filtro de unidade da tela. Devolve as pendências do escopo (campos
 * mínimos para os indicadores/listas) e o histórico desde o início do mês
 * anterior, já restrito às pendências devolvidas. O cálculo fica no
 * módulo puro `pendencias-comparativo.ts`. Só é chamada quando o usuário
 * liga o comparativo na tela.
 */
export const comparativoPendencias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { unidade_id?: string | null } | undefined) =>
    z.object({ unidade_id: z.string().uuid().nullish() }).parse(input ?? {}),
  )
  .handler(
    withObservability("pendencia.comparativo", async ({ data, context }) => {
      const { supabase } = context;
      const LIMITE = 5000;
      let q = supabase
        .from("pendencias")
        .select(
          "id, numero, titulo, unidade_id, status, prioridade, prazo, aberta_em, resolvida_em, cancelada_em",
          { count: "exact" },
        )
        .is("deleted_at", null)
        .order("aberta_em", { ascending: false })
        .range(0, LIMITE - 1);
      if (data.unidade_id) q = q.eq("unidade_id", data.unidade_id);
      const { data: rows, error, count } = await q;
      if (error) throw new Error(error.message);

      // Histórico desde o início do mês anterior (America/Sao_Paulo, -03:00).
      const agora = new Date();
      const partes = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
      }).formatToParts(agora);
      const anoAtual = Number(partes.find((p) => p.type === "year")?.value);
      const mesAtual = Number(partes.find((p) => p.type === "month")?.value);
      const anterior =
        mesAtual <= 1 ? { mes: 12, ano: anoAtual - 1 } : { mes: mesAtual - 1, ano: anoAtual };
      const desde = `${anterior.ano}-${String(anterior.mes).padStart(2, "0")}-01T00:00:00-03:00`;

      const { data: hist, error: histError } = await supabase
        .from("pendencia_historico")
        .select("pendencia_id, acao, status_anterior, status_novo, created_at")
        .gte("created_at", desde)
        .order("created_at", { ascending: true })
        .range(0, LIMITE - 1);
      if (histError) throw new Error(histError.message);

      const ids = new Set((rows ?? []).map((r: any) => r.id));
      return {
        rows: rows ?? [],
        historico: (hist ?? []).filter((h: any) => ids.has(h.pendencia_id)),
        total: count ?? (rows ?? []).length,
        truncado: (count ?? 0) > (rows ?? []).length || (hist ?? []).length >= LIMITE,
      };
    }),
  );

// =============================================================
// DETALHE + HISTÓRICO
// =============================================================
export const getPendencia = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(
    withObservability("pendencia.detalhe", async ({ data, context }) => {
      const { supabase } = context;
      const { data: p, error } = await supabase
        .from("pendencias")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!p) throw new Error("Pendência não encontrada.");

      const { data: hist } = await supabase
        .from("pendencia_historico")
        .select("*")
        .eq("pendencia_id", data.id)
        .order("created_at", { ascending: true });

      return { pendencia: p, historico: hist ?? [] };
    }),
  );

// =============================================================
// CRIAR
// =============================================================
export const criarPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => CriarSchema.parse(input))
  .handler(
    withObservability("pendencia.criar", async ({ data, context }) => {
      const { supabase, userId } = context;

      await ensurePermission(supabase, userId, ACOES.PENDENCIA_CRIAR, {
        _unidade_id: data.unidade_id ?? null,
        _secretaria_id: data.secretaria_id,
      });

      // Gera número sequencial atômico
      const { data: numero, error: numErr } = await supabase.rpc("proximo_numero_pendencia", {
        _secretaria_id: data.secretaria_id,
      });
      if (numErr) throw new Error(numErr.message);

      const insertPayload = {
        numero,
        titulo: data.titulo,
        descricao: data.descricao ?? null,
        categoria: data.categoria,
        prioridade: data.prioridade,
        status: "aberta" as const,
        secretaria_id: data.secretaria_id,
        unidade_id: data.unidade_id ?? null,
        origem_tipo: data.origem_tipo ?? null,
        origem_id: data.origem_id ?? null,
        frequencia_id: data.frequencia_id ?? null,
        frequencia_profissional_id: data.frequencia_profissional_id ?? null,
        responsavel_id: data.responsavel_id ?? null,
        prazo: data.prazo ?? null,
        sla_horas: data.sla_horas ?? null,
        created_by: userId,
        updated_by: userId,
      };

      // A escrita direta é bloqueada por policy — usa admin client no servidor.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: pend, error } = await supabaseAdmin
        .from("pendencias")
        .insert(insertPayload)
        .select("id, correlation_id, numero")
        .single();
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        EVENTOS.PENDENCIA_CRIADA,
        "pendencia",
        pend.id,
        {
          numero: pend.numero,
          categoria: data.categoria,
          prioridade: data.prioridade,
          secretaria_id: data.secretaria_id,
          unidade_id: data.unidade_id ?? null,
        },
        { correlation_id: pend.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: pend.id,
        acao: "criar",
        status_novo: "aberta",
        comentario: data.descricao ?? null,
        autor_id: userId,
        evento_id: eventId,
      });

      return { id: pend.id, numero: pend.numero };
    }),
  );

// =============================================================
// ATRIBUIR RESPONSÁVEL
// =============================================================
export const atribuirPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        responsavel_id: z.string().uuid().nullable(),
        comentario: z.string().optional().nullable(),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.atribuir", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_ATRIBUIR, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      const novoStatus = p.status === "aberta" && data.responsavel_id ? "em_analise" : p.status;

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("pendencias")
        .update({
          responsavel_id: data.responsavel_id,
          status: novoStatus as any,
          updated_by: userId,
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        EVENTOS.PENDENCIA_ATRIBUIDA,
        "pendencia",
        data.id,
        { responsavel_id: data.responsavel_id },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "atribuir",
        status_anterior: p.status,
        status_novo: novoStatus,
        comentario: data.comentario ?? null,
        autor_id: userId,
        evento_id: eventId,
        metadata: { responsavel_id: data.responsavel_id },
      });

      return { ok: true };
    }),
  );

// =============================================================
// RESPONDER
// =============================================================
export const responderPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        resposta: z.string().min(1, "Resposta obrigatória"),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.responder", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_RESPONDER, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      if (["resolvida", "cancelada"].includes(p.status)) {
        throw new Error("Pendência já encerrada — não pode receber resposta.");
      }

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("pendencias")
        .update({
          status: "respondida",
          respondida_em: new Date().toISOString(),
          updated_by: userId,
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        EVENTOS.PENDENCIA_RESPONDIDA,
        "pendencia",
        data.id,
        { resposta_len: data.resposta.length },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "responder",
        status_anterior: p.status,
        status_novo: "respondida",
        comentario: data.resposta,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true };
    }),
  );

// =============================================================
// RESOLVER
// =============================================================
export const resolverPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        comentario: z.string().optional().nullable(),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.resolver", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_RESOLVER, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      if (p.status === "resolvida") return { ok: true };
      if (p.status === "cancelada") throw new Error("Pendência cancelada não pode ser resolvida.");

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("pendencias")
        .update({
          status: "resolvida",
          resolvida_em: new Date().toISOString(),
          updated_by: userId,
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        EVENTOS.PENDENCIA_RESOLVIDA,
        "pendencia",
        data.id,
        {},
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "resolver",
        status_anterior: p.status,
        status_novo: "resolvida",
        comentario: data.comentario ?? null,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true };
    }),
  );

// =============================================================
// REABRIR
// =============================================================
export const reabrirPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        motivo: z.string().min(3, "Motivo obrigatório"),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.reabrir", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      // Reabrir = ação de criador/analista — usa a mesma permissão de criar
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_CRIAR, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("pendencias")
        .update({
          status: "reaberta",
          reabertura_em: new Date().toISOString(),
          resolvida_em: null,
          updated_by: userId,
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        EVENTOS.PENDENCIA_REABERTA,
        "pendencia",
        data.id,
        { motivo: data.motivo },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "reabrir",
        status_anterior: p.status,
        status_novo: "reaberta",
        comentario: data.motivo,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true };
    }),
  );

// =============================================================
// CANCELAR
// =============================================================
export const cancelarPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        motivo: z.string().min(3, "Motivo obrigatório"),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.cancelar", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_CANCELAR, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      if (p.status === "resolvida")
        throw new Error("Pendência já resolvida não pode ser cancelada.");

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("pendencias")
        .update({
          status: "cancelada",
          cancelada_em: new Date().toISOString(),
          updated_by: userId,
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        EVENTOS.PENDENCIA_CANCELADA,
        "pendencia",
        data.id,
        { motivo: data.motivo },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "cancelar",
        status_anterior: p.status,
        status_novo: "cancelada",
        comentario: data.motivo,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true };
    }),
  );

// =============================================================
// ALTERAR PRIORIDADE
// =============================================================
export const alterarPrioridade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        prioridade: PrioridadeSchema,
        motivo: z.string().optional().nullable(),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.alterar_prioridade", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_EDITAR, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("pendencias")
        .update({ prioridade: data.prioridade, updated_by: userId })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        "pendencia.prioridade_alterada",
        "pendencia",
        data.id,
        { prioridade: data.prioridade, motivo: data.motivo ?? null },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "alterar_prioridade",
        status_anterior: p.status,
        status_novo: p.status,
        comentario: data.motivo ?? `Prioridade → ${data.prioridade}`,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true };
    }),
  );

// =============================================================
// ALTERAR PRAZO
// =============================================================
export const alterarPrazo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        prazo: z.string().nullable(), // YYYY-MM-DD ou null
        sla_horas: z.number().int().positive().optional().nullable(),
        motivo: z.string().optional().nullable(),
      })
      .parse(input),
  )
  .handler(
    withObservability("pendencia.alterar_prazo", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.id);
      await ensurePermission(supabase, userId, ACOES.PENDENCIA_EDITAR, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const patch: { prazo: string | null; updated_by: string; sla_horas?: number | null } = {
        prazo: data.prazo,
        updated_by: userId,
      };
      if (data.sla_horas !== undefined) patch.sla_horas = data.sla_horas;

      const { error } = await supabaseAdmin.from("pendencias").update(patch).eq("id", data.id);
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        "pendencia.prazo_alterado",
        "pendencia",
        data.id,
        { prazo: data.prazo, sla_horas: data.sla_horas ?? null, motivo: data.motivo ?? null },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabaseAdmin, {
        pendencia_id: data.id,
        acao: "alterar_prazo",
        status_anterior: p.status,
        status_novo: p.status,
        comentario: data.motivo ?? `Prazo → ${data.prazo ?? "sem prazo"}`,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true };
    }),
  );

// =============================================================
// ANEXOS (comprovantes da pendência)
// Binário vai para o bucket privado `documentos`; aqui só metadados.
// =============================================================
const AnexoPendenciaSchema = z.object({
  pendencia_id: z.string().uuid(),
  nome: z.string().min(1).max(200),
  storage_path: z.string().min(3),
  mime_type: z.string().min(3),
  tamanho_bytes: z.number().int().nonnegative(),
});

export const registrarAnexoPendencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => AnexoPendenciaSchema.parse(input))
  .handler(
    withObservability("pendencia.anexar", async ({ data, context }) => {
      const { supabase, userId } = context;
      const p = await loadEscopo(supabase, data.pendencia_id);
      await ensurePermission(supabase, userId, ACOES.DOCUMENTO_UPLOAD, {
        _unidade_id: p.unidade_id,
        _secretaria_id: p.secretaria_id,
      });

      const { data: doc, error } = await supabase
        .from("documentos")
        .insert({
          tipo_entidade: "outros",
          entidade_id: data.pendencia_id,
          unidade_id: p.unidade_id,
          secretaria_id: p.secretaria_id,
          nome: data.nome,
          storage_path: data.storage_path,
          mime_type: data.mime_type,
          tamanho_bytes: data.tamanho_bytes,
          metadata: { pendencia_id: data.pendencia_id, origem: "pendencia" },
          created_by: userId,
        } as never)
        .select("id")
        .single();
      if (error) throw new Error(error.message);

      const eventId = await emitEvento(
        supabase,
        "pendencia.anexo_adicionado",
        "pendencia",
        data.pendencia_id,
        { documento_id: (doc as any)?.id ?? null, nome: data.nome },
        { correlation_id: p.correlation_id },
      );

      await registrarHistorico(supabase, {
        pendencia_id: data.pendencia_id,
        acao: "anexar",
        status_anterior: p.status,
        status_novo: p.status,
        comentario: `Anexo adicionado: ${data.nome}`,
        autor_id: userId,
        evento_id: eventId,
      });

      return { ok: true, id: (doc as any)?.id as string };
    }),
  );

export const listarAnexosPendencia = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { pendencia_id: string }) =>
    z.object({ pendencia_id: z.string().uuid() }).parse(input),
  )
  .handler(
    withObservability("pendencia.anexos", async ({ data, context }) => {
      const { supabase } = context;
      const { data: docs, error } = await supabase
        .from("documentos")
        .select("id, nome, mime_type, tamanho_bytes, storage_path, created_at")
        .eq("tipo_entidade", "outros")
        .eq("entidade_id", data.pendencia_id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);

      const { assinarUrlDocumento } = await import("./storage-r2.server");
      return await Promise.all(
        (docs ?? []).map(async (d: any) => ({
          id: d.id as string,
          nome: d.nome as string,
          mime_type: (d.mime_type ?? null) as string | null,
          tamanho_bytes: Number(d.tamanho_bytes ?? 0),
          created_at: d.created_at as string,
          url: await assinarUrlDocumento(supabase, d.storage_path as string),
        })),
      );
    }),
  );
