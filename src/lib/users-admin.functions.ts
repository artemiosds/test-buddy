import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACOES, EVENTOS, ensureMaster, ensurePermission, emitEvento } from "./authz.server";
import {
  MSG_PROPRIA_ESCALADA,
  motivoBloqueioAntiEscalada,
} from "./users-admin-anti-escalada";

/**
 * Master OU qualquer perfil com a permissão administrativa `usuario.gerenciar`
 * pode administrar usuários (criar, editar, excluir, perfil/status e vínculos),
 * com trava anti-escalada: quem não é MASTER não cria nem altera conta MASTER,
 * não promove ninguém a MASTER, não altera o próprio perfil/status/permissões/
 * vínculos e não concede nem revoga a própria permissão `usuario.gerenciar`
 * (nem a de terceiros). Envolvendo MASTER, só MASTER.
 */
async function ensureGestaoUsuarios(
  supabase: any,
  userId: string,
): Promise<{ isMaster: boolean }> {
  try {
    await ensureMaster(supabase, userId);
    return { isMaster: true };
  } catch (e) {
    // Bloqueio por 2FA deve continuar bloqueando
    if (e instanceof Error && /2fa|mfa/i.test(e.message)) throw e;
    await ensurePermission(supabase, userId, ACOES.USUARIO_GERENCIAR);
    return { isMaster: false };
  }
}

/** Código do perfil (ex.: "MASTER") a partir do id do perfil. */
async function codigoDoPerfil(supabaseAdmin: any, perfilId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("perfis")
    .select("codigo")
    .eq("id", perfilId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.codigo as string | undefined) ?? null;
}

/** Código do perfil atual de um usuário. */
async function codigoDoPerfilDoUsuario(
  supabaseAdmin: any,
  usuarioId: string,
): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("usuarios")
    .select("perfil:perfis(codigo)")
    .eq("id", usuarioId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return ((data?.perfil as { codigo?: string } | null)?.codigo as string | undefined) ?? null;
}

/** Barra ator não-MASTER quando a operação envolve conta/perfil MASTER. */
async function barrarEnvolvendoMaster(
  isMaster: boolean,
  supabaseAdmin: any,
  alvo: { usuarioId?: string; perfilId?: string },
) {
  if (isMaster) return;
  const motivo = motivoBloqueioAntiEscalada({
    isMaster,
    alvoCodigo: alvo.usuarioId
      ? await codigoDoPerfilDoUsuario(supabaseAdmin, alvo.usuarioId)
      : null,
    novoPerfilCodigo: alvo.perfilId ? await codigoDoPerfil(supabaseAdmin, alvo.perfilId) : null,
  });
  if (motivo) throw new Error(motivo);
}

export const createUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        email: z.string().email(),
        nome_completo: z.string().min(2),
        telefone: z.string().optional().nullable(),
        perfil_id: z.string().uuid(),
        password: z.string().min(6).optional(),
        status: z.enum(["ativo", "pendente", "inativo", "bloqueado"]).default("ativo"),
        unidade_ids: z.array(z.string().uuid()).optional().default([]),
        unidade_principal_id: z.string().uuid().optional().nullable(),
      })
      .parse(data),
  )

  .handler(async ({ data, context }) => {
    const { isMaster } = await ensureGestaoUsuarios(context.supabase, context.userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Anti-escalada: não-MASTER não cria conta MASTER.
    await barrarEnvolvendoMaster(isMaster, supabaseAdmin, { perfilId: data.perfil_id });

    const password = data.password ?? Math.random().toString(36).slice(2, 10) + "A1!";

    const tryCreate = async () =>
      supabaseAdmin.auth.admin.createUser({
        email: data.email,
        password,
        email_confirm: true,
        user_metadata: {
          nome_completo: data.nome_completo,
          telefone: data.telefone ?? null,
        },
      });

    let { data: created, error: cErr } = await tryCreate();

    // If auth.users already has this email but there's no active public.usuarios row,
    // it's an orphan from a previous soft-delete — clean it up and retry once.
    if (cErr && cErr.message.toLowerCase().includes("already")) {
      const { data: existing } = await supabaseAdmin
        .from("usuarios")
        .select("id, deleted_at")
        .eq("email", data.email)
        .maybeSingle();

      const isOrphanOrSoftDeleted = !existing || existing.deleted_at !== null;
      if (isOrphanOrSoftDeleted) {
        // Find auth user id by listing (admin API has no getByEmail).
        let orphanId: string | undefined = existing?.id;
        if (!orphanId) {
          const { data: list } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
          orphanId = list?.users.find(
            (u) => u.email?.toLowerCase() === data.email.toLowerCase(),
          )?.id;
        }
        if (orphanId) {
          if (existing) {
            await supabaseAdmin.from("usuarios").delete().eq("id", orphanId);
          }
          await supabaseAdmin.auth.admin.deleteUser(orphanId);
          ({ data: created, error: cErr } = await tryCreate());
        }
      }
    }

    if (cErr) {
      const message = cErr.message.toLowerCase().includes("already")
        ? "Já existe uma conta cadastrada com este e-mail."
        : cErr.message;
      throw new Error(message);
    }
    const newId = created.user?.id;
    if (!newId) throw new Error("Falha ao criar usuário.");

    // Keep this independent from the auth trigger: if the trigger exists it updates,
    // if it is missing/delayed it creates the public user row immediately.
    const { error: uErr } = await supabaseAdmin.from("usuarios").upsert(
      {
        id: newId,
        perfil_id: data.perfil_id,
        status: data.status,
        nome_completo: data.nome_completo,
        email: data.email,
        telefone: data.telefone ?? null,
      },
      { onConflict: "id" },
    );
    if (uErr) throw new Error(uErr.message);

    // Link user to units (usuario_unidades) and propagate secretaria links.
    if (data.unidade_ids && data.unidade_ids.length > 0) {
      const principalUnidade = data.unidade_principal_id ?? data.unidade_ids[0];
      const rows = data.unidade_ids.map((uid) => ({
        usuario_id: newId,
        unidade_id: uid,
        is_principal: uid === principalUnidade,
      }));
      const { error: vErr } = await supabaseAdmin.from("usuario_unidades").insert(rows);
      if (vErr) throw new Error(`Usuário criado, mas falha ao vincular unidades: ${vErr.message}`);

      // Deriva as secretarias das unidades e cria vínculos em usuario_secretarias.
      // Necessário para as RLS (user_has_secretaria) que gateiam competências, frequências, etc.
      const { data: unidadesInfo, error: unErr } = await supabaseAdmin
        .from("unidades")
        .select("id, secretaria_id")
        .in("id", data.unidade_ids);
      if (unErr)
        throw new Error(
          `Usuário criado, mas falha ao ler secretarias das unidades: ${unErr.message}`,
        );

      const secretariaByUnidade = new Map<string, string>();
      for (const u of unidadesInfo ?? []) {
        if (u.secretaria_id) secretariaByUnidade.set(u.id, u.secretaria_id);
      }
      const principalSecretaria = secretariaByUnidade.get(principalUnidade) ?? null;
      const secretariaIds = Array.from(new Set(secretariaByUnidade.values()));

      if (secretariaIds.length > 0) {
        const secRows = secretariaIds.map((sid) => ({
          usuario_id: newId,
          secretaria_id: sid,
          is_principal: sid === principalSecretaria,
        }));
        const { error: sErr } = await supabaseAdmin.from("usuario_secretarias").insert(secRows);
        if (sErr)
          throw new Error(`Usuário criado, mas falha ao vincular secretarias: ${sErr.message}`);

        // Também define a secretaria principal em usuarios.secretaria_id (usada pela RLS).
        if (principalSecretaria) {
          const { error: upErr } = await supabaseAdmin
            .from("usuarios")
            .update({ secretaria_id: principalSecretaria })
            .eq("id", newId);
          if (upErr)
            throw new Error(
              `Usuário criado, mas falha ao definir secretaria principal: ${upErr.message}`,
            );
        }
      }
    }

    await emitEvento(context.supabase, EVENTOS.USUARIO_CRIADO, "usuario", newId, {
      email: data.email,
      perfil_id: data.perfil_id,
      status: data.status,
    });
    return { id: newId, email: data.email, password };
  });

async function assertGestaoUsuarios(context: { supabase: any; userId: string }) {
  return ensureGestaoUsuarios(context.supabase, context.userId);
}

export const updateUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        nome_completo: z.string().min(2).optional(),
        email: z.string().email().optional(),
        telefone: z.string().optional().nullable(),
        password: z.string().min(6).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { isMaster } = await assertGestaoUsuarios(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Anti-escalada: não-MASTER não altera dados/senha de conta MASTER.
    await barrarEnvolvendoMaster(isMaster, supabaseAdmin, { usuarioId: data.id });

    const authPatch: any = {};
    if (data.email) authPatch.email = data.email;
    if (data.password) authPatch.password = data.password;
    if (data.nome_completo || data.telefone !== undefined) {
      authPatch.user_metadata = {
        nome_completo: data.nome_completo,
        telefone: data.telefone ?? null,
      };
    }
    if (Object.keys(authPatch).length > 0) {
      const { error: aErr } = await supabaseAdmin.auth.admin.updateUserById(data.id, authPatch);
      if (aErr) throw new Error(aErr.message);
    }

    const rowPatch: {
      nome_completo?: string;
      email?: string;
      telefone?: string | null;
    } = {};
    if (data.nome_completo) rowPatch.nome_completo = data.nome_completo;
    if (data.email) rowPatch.email = data.email;
    if (data.telefone !== undefined) rowPatch.telefone = data.telefone ?? null;
    if (Object.keys(rowPatch).length > 0) {
      const { error: uErr } = await supabaseAdmin
        .from("usuarios")
        .update(rowPatch as any)
        .eq("id", data.id);
      if (uErr) throw new Error(uErr.message);
    }
    await emitEvento(context.supabase, EVENTOS.USUARIO_EDITADO, "usuario", data.id, {
      campos: Object.keys(rowPatch),
    });
    return { id: data.id };
  });

export const deleteUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { isMaster } = await assertGestaoUsuarios(context);
    if (data.id === context.userId) {
      throw new Error("Você não pode excluir a própria conta.");
    }
    // Anti-escalada: não-MASTER não exclui conta MASTER.
    const { supabaseAdmin: adminCheck } = await import("@/integrations/supabase/client.server");
    await barrarEnvolvendoMaster(isMaster, adminCheck, { usuarioId: data.id });

    // 1) Remove o cadastro e todos os vínculos via RPC (retorna JSON tratado).
    const { data: rpcData, error: rpcErr } = await context.supabase.rpc(
      "excluir_usuario_completo" as never,
      { p_user_id: data.id } as never,
    );
    if (rpcErr) {
      throw new Error(rpcErr.message || "Falha ao excluir usuário no banco de dados.");
    }
    const resultado = (rpcData ?? {}) as { sucesso?: boolean; mensagem?: string };
    if (resultado.sucesso !== true) {
      throw new Error(resultado.mensagem || "Não foi possível excluir o usuário.");
    }

    // 2) Remove a conta de autenticação (encerra qualquer sessão ativa).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: dErr } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (dErr && !/not found|does not exist/i.test(dErr.message)) {
      throw new Error(`Cadastro removido, mas houve falha ao remover o acesso: ${dErr.message}`);
    }

    await emitEvento(context.supabase, EVENTOS.USUARIO_EXCLUIDO, "usuario", data.id, {});
    return { id: data.id, mensagem: resultado.mensagem ?? "Usuário excluído com sucesso." };
  });

/**
 * Ajusta perfil e/ou status do usuário. MASTER ou `usuario.gerenciar`,
 * com trava anti-escalada (não-MASTER não toca em MASTER nem em si mesmo,
 * nem promove a MASTER). Bloqueia inativar/bloquear a própria conta.
 */
export const alterarPerfilStatusUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        perfil_id: z.string().uuid().optional(),
        status: z.enum(["ativo", "pendente", "inativo", "bloqueado"]).optional(),
      })
      .refine((v) => v.perfil_id || v.status, {
        message: "Informe ao menos perfil ou status.",
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { isMaster } = await ensureGestaoUsuarios(context.supabase, context.userId);
    if (data.id === context.userId && (data.status === "inativo" || data.status === "bloqueado")) {
      throw new Error("Você não pode inativar/bloquear a própria conta.");
    }
    // Anti-escalada: não-MASTER não altera o próprio perfil/status.
    if (!isMaster && data.id === context.userId) {
      throw new Error(MSG_PROPRIA_ESCALADA);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Anti-escalada: não-MASTER não altera conta MASTER nem promove a MASTER.
    await barrarEnvolvendoMaster(isMaster, supabaseAdmin, {
      usuarioId: data.id,
      perfilId: data.perfil_id,
    });
    const patch: any = {};
    if (data.perfil_id) patch.perfil_id = data.perfil_id;
    if (data.status) patch.status = data.status;

    const { error } = await supabaseAdmin
      .from("usuarios")
      .update(patch)
      .eq("id", data.id);
    if (error) throw new Error(error.message);

    // Invalida a sessão ativa ao bloquear/inativar; reabilita ao reativar.
    if (data.status) {
      const bloquear = data.status === "inativo" || data.status === "bloqueado";
      try {
        await supabaseAdmin.auth.admin.updateUserById(data.id, {
          ban_duration: bloquear ? "876000h" : "none",
        } as never);
      } catch {
        /* bloqueio já é garantido pelas políticas do banco */
      }
    }

    if (data.status) {
      if (data.status === "inativo" || data.status === "bloqueado") {
        await emitEvento(context.supabase, EVENTOS.USUARIO_BLOQUEADO, "usuario", data.id, {
          status: data.status,
        });
      } else {
        await emitEvento(context.supabase, EVENTOS.USUARIO_EDITADO, "usuario", data.id, {
          status: data.status,
        });
      }
    }
    if (data.perfil_id) {
      await emitEvento(context.supabase, EVENTOS.USUARIO_PERFIL_ALTERADO, "usuario", data.id, {
        perfil_id: data.perfil_id,
      });
    }
    return { id: data.id };
  });

/**
 * Aplica override individual de permissão (concedida | revogada | herdar).
 * "herdar" apaga (soft-delete) qualquer override existente.
 * MASTER ou `usuario.gerenciar`, com trava anti-escalada: não-MASTER não
 * altera permissão de conta MASTER, nem as próprias, nem concede/revoga
 * `usuario.gerenciar` de ninguém.
 */
export const setUsuarioPermissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        usuario_id: z.string().uuid(),
        permissao_id: z.string().uuid(),
        state: z.enum(["herdar", "concedida", "revogada"]),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Master or anyone with 'usuario.gerenciar' can manage permissions,
    // exceto envolvendo MASTER, a si mesmo ou a permissão usuario.gerenciar.
    const { isMaster } = await ensureGestaoUsuarios(supabase, userId);
    if (!isMaster) {
      if (data.usuario_id === userId) throw new Error(MSG_PROPRIA_ESCALADA);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await barrarEnvolvendoMaster(isMaster, supabaseAdmin, { usuarioId: data.usuario_id });
      const { data: perm, error: permErr } = await supabaseAdmin
        .from("permissoes")
        .select("codigo")
        .eq("id", data.permissao_id)
        .maybeSingle();
      if (permErr) throw new Error(permErr.message);
      const motivo = motivoBloqueioAntiEscalada({
        isMaster,
        permissaoCodigo: perm?.codigo ?? null,
      });
      if (motivo) throw new Error(motivo);
    }

    // Verifica se já há override ativo
    const { data: existing, error: exErr } = await supabase
      .from("usuario_permissoes")
      .select("id, tipo")
      .eq("usuario_id", data.usuario_id)
      .eq("permissao_id", data.permissao_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (exErr) throw new Error(exErr.message);

    if (data.state === "herdar") {
      if (existing) {
        // Soft-delete preserva histórico para auditoria (tg_audit_row cobre)
        const { error } = await supabase
          .from("usuario_permissoes")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: userId,
          } as never)
          .eq("id", (existing as { id: string }).id);
        if (error) throw new Error(error.message);
      }
      return { ok: true, state: "herdar" as const };
    }

    if (existing) {
      const { error } = await supabase
        .from("usuario_permissoes")
        .update({ tipo: data.state, updated_by: userId } as never)
        .eq("id", (existing as { id: string }).id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from("usuario_permissoes").insert({
        usuario_id: data.usuario_id,
        permissao_id: data.permissao_id,
        tipo: data.state,
        created_by: userId,
      } as never);
      if (error) throw new Error(error.message);
    }
    await emitEvento(supabase, EVENTOS.PERMISSAO_ALTERADA, "permissao", data.permissao_id, {
      usuario_id: data.usuario_id,
      state: data.state,
    });
    return { ok: true, state: data.state };
  });

/**
 * Ajusta vínculos usuário↔unidade. Substitui completamente a lista (delta interno).
 * Também propaga vínculos usuário↔secretaria (derivados) e secretaria principal em usuarios.
 * MASTER ou `usuario.gerenciar`, com trava anti-escalada: não-MASTER não
 * altera vínculos de conta MASTER nem os próprios (escopo é privilégio).
 */
export const definirVinculosUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        usuario_id: z.string().uuid(),
        unidade_ids: z.array(z.string().uuid()),
        unidade_principal_id: z.string().uuid().nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { isMaster } = await ensureGestaoUsuarios(supabase, userId);
    if (!isMaster) {
      if (data.usuario_id === userId) throw new Error(MSG_PROPRIA_ESCALADA);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await barrarEnvolvendoMaster(isMaster, supabaseAdmin, { usuarioId: data.usuario_id });
    }

    // Soft-delete atuais
    const nowIso = new Date().toISOString();
    const { error: delErr } = await supabase
      .from("usuario_unidades")
      .update({ deleted_at: nowIso, deleted_by: userId } as never)
      .eq("usuario_id", data.usuario_id)
      .is("deleted_at", null);
    if (delErr) throw new Error(delErr.message);

    if (data.unidade_ids.length === 0) return { ok: true };

    const principal =
      data.unidade_principal_id && data.unidade_ids.includes(data.unidade_principal_id)
        ? data.unidade_principal_id
        : data.unidade_ids[0];

    const rows = data.unidade_ids.map((uid) => ({
      usuario_id: data.usuario_id,
      unidade_id: uid,
      is_principal: uid === principal,
      created_by: userId,
      deleted_at: null,
      deleted_by: null,
    }));
    const { error: insErr } = await supabase
      .from("usuario_unidades")
      .upsert(rows as never, { onConflict: "usuario_id,unidade_id" });
    if (insErr) throw new Error(insErr.message);


    // Propaga secretarias
    const { data: unidadesInfo, error: unErr } = await supabase
      .from("unidades")
      .select("id, secretaria_id")
      .in("id", data.unidade_ids);
    if (unErr) throw new Error(unErr.message);

    const map = new Map<string, string>();
    for (const u of unidadesInfo ?? []) {
      const row = u as { id: string; secretaria_id: string | null };
      if (row.secretaria_id) map.set(row.id, row.secretaria_id);
    }
    const secIds = Array.from(new Set(map.values()));
    const secPrincipal = map.get(principal) ?? null;

    await supabase
      .from("usuario_secretarias")
      .update({ deleted_at: nowIso, deleted_by: userId } as never)
      .eq("usuario_id", data.usuario_id)
      .is("deleted_at", null);

    if (secIds.length > 0) {
      const secRows = secIds.map((sid) => ({
        usuario_id: data.usuario_id,
        secretaria_id: sid,
        is_principal: sid === secPrincipal,
        created_by: userId,
        deleted_at: null,
        deleted_by: null,
      }));
      const { error: sErr } = await supabase
        .from("usuario_secretarias")
        .upsert(secRows as never, { onConflict: "usuario_id,secretaria_id" });
      if (sErr) throw new Error(sErr.message);

      if (secPrincipal) {
        await supabase
          .from("usuarios")
          .update({ secretaria_id: secPrincipal } as never)
          .eq("id", data.usuario_id);
      }
    }
    await emitEvento(supabase, EVENTOS.VINCULOS_ALTERADOS, "usuario", data.usuario_id, {
      unidade_ids: data.unidade_ids,
      unidade_principal_id: principal,
    });
    return { ok: true };
  });

// Silencia lint: import mantido para uso futuro (perfis/permissões granulares no servidor)
export const _rbacHelpers = { ensurePermission };
