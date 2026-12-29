import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  escaparTermoIlike,
  type ResultadoBuscaGlobal,
  type TipoResultadoBusca,
} from "./busca-global";

/**
 * Busca global de registros (fase 4).
 *
 * Regras de segurança (nada aqui amplia acesso):
 * - roda com o cliente do próprio usuário: a RLS continua valendo;
 * - cada tipo de registro só é consultado com a mesma permissão exigida
 *   pela tela de destino (has_permission no servidor, Master incluído);
 * - profissional/unidade/setor ficam restritos às unidades vinculadas,
 *   salvo acesso global (Master, acesso a todas as unidades ou perfil
 *   amplo sem vínculo restritivo — mesma regra da Central de Comando);
 * - nunca seleciona CPF nem qualquer dado salarial;
 * - limite pequeno por tipo: é busca para achar e abrir, não relatório.
 */

const LIMITE_POR_TIPO = 6;

type ContextoUsuario = {
  is_master?: boolean;
  perfil_codigo?: string | null;
  acesso_todas_unidades?: boolean;
  unidades?: unknown;
};

async function temPermissao(supabase: any, userId: string, codigo: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_permission", {
    _user_id: userId,
    _codigo: codigo,
    _unidade_id: null,
    _secretaria_id: null,
  });
  if (error) return false;
  return data === true;
}

const rotuloStatus = (status: string | null | undefined) =>
  status && status !== "ativo" && status !== "ativa" ? ` · ${status}` : "";

export const buscarRegistrosGlobais = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ termo: z.string().trim().min(2).max(80) }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const termo = escaparTermoIlike(data.termo);
    if (termo.length < 2) return { resultados: [] as ResultadoBuscaGlobal[], falhas: [] as string[] };
    const like = `%${termo}%`;

    const { data: ctxRaw, error: ctxErro } = await supabase.rpc("get_my_user_context");
    if (ctxErro) throw new Error(ctxErro.message);
    const ctx = (ctxRaw ?? {}) as ContextoUsuario;
    const isMaster = ctx.is_master === true;
    const unidadesVinculadas = Array.isArray(ctx.unidades)
      ? (ctx.unidades as string[]).filter(Boolean)
      : [];
    const perfil = String(ctx.perfil_codigo ?? "").toUpperCase();
    const perfilAmplo = perfil === "GESTOR" || perfil === "ADMIN_SMS";
    // Amplo sem vínculo = rede toda; com vínculo, o vínculo restringe.
    const acessoGlobal =
      isMaster || ctx.acesso_todas_unidades === true || (perfilAmplo && unidadesVinculadas.length === 0);
    const escopo = acessoGlobal ? null : unidadesVinculadas;

    const [podeProfissional, podeUnidade, podeDocumentoGerenciar, podeDocumentoExportar] =
      await Promise.all([
        isMaster || temPermissao(supabase, context.userId, "profissional.visualizar"),
        isMaster || temPermissao(supabase, context.userId, "unidade.visualizar"),
        isMaster || temPermissao(supabase, context.userId, "documento.gerenciar"),
        isMaster || temPermissao(supabase, context.userId, "relatorio.exportar"),
      ]);
    // Mesmas guardas das telas de detalhe: setor aceita unidade ou
    // profissional; cargo/função exigem profissional.visualizar;
    // documentos emitidos exigem documento.gerenciar ou relatorio.exportar.
    const podeSetor = podeUnidade || podeProfissional;
    const podeCargoFuncao = podeProfissional;
    const podeDocumento = podeDocumentoGerenciar || podeDocumentoExportar;

    const resultados: ResultadoBuscaGlobal[] = [];
    const falhas: string[] = [];
    const registrar = async (
      tipo: TipoResultadoBusca,
      permitido: boolean,
      consultar: () => Promise<ResultadoBuscaGlobal[]>,
    ) => {
      if (!permitido) return;
      try {
        resultados.push(...(await consultar()));
      } catch {
        // Falha de um tipo não derruba os demais; a tela avisa o que faltou.
        falhas.push(tipo);
      }
    };

    await Promise.all([
      registrar("profissional", podeProfissional, async () => {
        if (escopo && escopo.length === 0) return [];
        let q = supabase
          .from("profissionais")
          .select("id, nome_completo, nome_social, matricula, status, unidade:unidade_id(nome, sigla), cargo:cargo_id(nome)")
          .is("deleted_at", null)
          .or(`nome_completo.ilike.${like},nome_social.ilike.${like},matricula.ilike.${like}`)
          .order("nome_completo")
          .limit(LIMITE_POR_TIPO);
        if (escopo) q = q.in("unidade_id", escopo);
        const { data: rows, error } = await q;
        if (error) throw error;
        return (rows ?? []).map((r: any) => ({
          tipo: "profissional" as const,
          id: r.id,
          titulo: r.nome_social || r.nome_completo,
          detalhe: [r.cargo?.nome, r.unidade?.sigla || r.unidade?.nome]
            .filter(Boolean)
            .join(" · ") + rotuloStatus(r.status),
          to: "/profissionais/$id",
          params: { id: r.id },
        }));
      }),
      registrar("unidade", podeUnidade, async () => {
        if (escopo && escopo.length === 0) return [];
        let q = supabase
          .from("unidades")
          .select("id, nome, sigla, status")
          .is("deleted_at", null)
          .or(`nome.ilike.${like},sigla.ilike.${like}`)
          .order("nome")
          .limit(LIMITE_POR_TIPO);
        if (escopo) q = q.in("id", escopo);
        const { data: rows, error } = await q;
        if (error) throw error;
        return (rows ?? []).map((r: any) => ({
          tipo: "unidade" as const,
          id: r.id,
          titulo: r.nome,
          detalhe: [r.sigla].filter(Boolean).join(" · ") + rotuloStatus(r.status),
          to: "/unidades/$id",
          params: { id: r.id },
        }));
      }),
      registrar("setor", podeSetor, async () => {
        if (escopo && escopo.length === 0) return [];
        let q = supabase
          .from("setores")
          .select("id, nome, sigla, status, unidade:unidade_id(nome, sigla)")
          .is("deleted_at", null)
          .or(`nome.ilike.${like},sigla.ilike.${like}`)
          .order("nome")
          .limit(LIMITE_POR_TIPO);
        if (escopo) q = q.in("unidade_id", escopo);
        const { data: rows, error } = await q;
        if (error) throw error;
        return (rows ?? []).map((r: any) => ({
          tipo: "setor" as const,
          id: r.id,
          titulo: r.nome,
          detalhe: [r.sigla, r.unidade?.sigla || r.unidade?.nome]
            .filter(Boolean)
            .join(" · ") + rotuloStatus(r.status),
          to: "/setores/$id",
          params: { id: r.id },
        }));
      }),
      registrar("cargo", podeCargoFuncao, async () => {
        const { data: rows, error } = await supabase
          .from("cargos")
          .select("id, nome, codigo, status")
          .is("deleted_at", null)
          .or(`nome.ilike.${like},codigo.ilike.${like}`)
          .order("nome")
          .limit(LIMITE_POR_TIPO);
        if (error) throw error;
        return (rows ?? []).map((r: any) => ({
          tipo: "cargo" as const,
          id: r.id,
          titulo: r.nome,
          detalhe: ["Cargo", r.codigo].filter(Boolean).join(" · ") + rotuloStatus(r.status),
          to: "/cargos/$id",
          params: { id: r.id },
        }));
      }),
      registrar("funcao", podeCargoFuncao, async () => {
        const { data: rows, error } = await supabase
          .from("funcoes")
          .select("id, nome, codigo, status")
          .is("deleted_at", null)
          .or(`nome.ilike.${like},codigo.ilike.${like}`)
          .order("nome")
          .limit(LIMITE_POR_TIPO);
        if (error) throw error;
        return (rows ?? []).map((r: any) => ({
          tipo: "funcao" as const,
          id: r.id,
          titulo: r.nome,
          detalhe: ["Função", r.codigo].filter(Boolean).join(" · ") + rotuloStatus(r.status),
          to: "/funcoes/$id",
          params: { id: r.id },
        }));
      }),
      registrar("documento", podeDocumento, async () => {
        const { data: rows, error } = await supabase
          .from("documentos_assinados")
          .select("id, documento_tipo, descricao, nome_assinante, codigo_validacao, assinado_em, status")
          .or(
            `descricao.ilike.${like},documento_tipo.ilike.${like},nome_assinante.ilike.${like},codigo_validacao.ilike.${like}`,
          )
          .order("assinado_em", { ascending: false })
          .limit(LIMITE_POR_TIPO);
        if (error) throw error;
        return (rows ?? []).map((r: any) => ({
          tipo: "documento" as const,
          id: r.id,
          titulo: r.descricao || r.documento_tipo || "Documento emitido",
          detalhe: [
            r.documento_tipo,
            r.assinado_em
              ? new Date(r.assinado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
              : null,
          ]
            .filter(Boolean)
            .join(" · ") + rotuloStatus(r.status === "ativo" ? null : r.status),
          to: "/documentos-emitidos",
          search: { busca: r.codigo_validacao || termo },
        }));
      }),
    ]);

    return { resultados, falhas };
  });
