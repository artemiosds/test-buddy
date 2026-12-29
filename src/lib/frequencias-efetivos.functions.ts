import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { waitUntil } from "@vercel/functions";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACOES, EVENTOS, ensurePermission, emitEvento } from "./authz.server";
import { versaoDesatualizada } from "./frequencia-concorrencia";
import { orquestrarSincronizacao } from "./frequencia-sincronizacao.functions";
import { garantirCompetenciaUnidade } from "./competencia-unidade.server";
import { politicaPrazoEnvio, folhasEmRetificacao, emRetificacao, STATUS_RETIFICACAO, MSG_PRAZO_ENCERRADO } from "./prazo-envio";
import { assertAcessoGlobal } from "./acesso-global.server";
import { masterPodeEditarAprovada, statusAprovado, statusArquivado, linhaAprovadaEditavel } from "./edicao-folha-aprovada";
import { fetchAllPages } from "./fetch-all-pages";

// Sem range, o PostgREST corta no teto do servidor (padrão 1.000) sem avisar.
// Toda consulta de folha/consolidado que pode passar do teto lê página a
// página (ordenação estável é responsabilidade de cada consulta abaixo).
async function buscarTodas<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: readonly T[] | null | undefined; error?: unknown }>,
): Promise<T[]> {
  try {
    return await fetchAllPages<T>(async (from, to) => await loadPage(from, to));
  } catch (e: any) {
    throw new Error(e?.message ?? "Erro ao consultar os dados da folha.");
  }
}


const VAL = z.union([z.number(), z.string()]).default(0);

const LinhaSchema = z.object({
  profissional_id: z.string().uuid(),
  updated_at: z.string().nullable().optional(),
  // A tela pode exibir "devolvida"/"em_analise"; o banco só aceita estes três.
  // Valores fora do conjunto são ignorados (mantém o status já gravado).
  status_linha: z.preprocess(
    (v) => (v === "pendente" || v === "aprovada" || v === "rejeitada" ? v : undefined),
    z.enum(["pendente", "aprovada", "rejeitada"]).optional(),
  ),
  dias_trabalhados: VAL,
  faltas_injustificadas: VAL,
  atestado: VAL,
  he_50: VAL,
  he_100: VAL,
  ferias_terco: VAL,
  ferias_integral: VAL,
  sal_sub_h: VAL,
  adicional_noturno: VAL,
  aulas_suplementares: VAL,
  sobreaviso: VAL,
  plantoes_extras: VAL,
  incentivo: VAL,
  ferias: VAL,
  licenca_premio: VAL,
  observacoes: z.string().nullable().optional(),
});

const SalvarSchema = z.object({
  competencia_id: z.string().uuid(),
  unidade_id: z.string().uuid(), setor_id: z.string().uuid().optional(),
  linhas: z.array(LinhaSchema),
});

const EnviarSchema = z.object({
  competencia_id: z.string().uuid(),
  unidade_id: z.string().uuid(),
  setor_id: z.string().uuid().optional(),
});

const PAYLOAD_FIELDS = [
  "dias_trabalhados",
  "faltas_injustificadas",
  "atestado",
  "he_50",
  "he_100",
  "ferias_terco",
  "ferias_integral",
  "sal_sub_h",
  "adicional_noturno",
  "aulas_suplementares",
  "sobreaviso",
  "plantoes_extras",
  "incentivo",
  "ferias",
  "licenca_premio",
  "observacoes",
] as const;

type SupabaseCtx = { supabase: any; userId: string };

/**
 * Garante que exista uma competencia_unidades para (comp, unidade) e uma
 * frequencias(tipo='efetivos') vinculada, retornando ambos os ids.
 */
/** Reduz o filtro de setor (que pode ser lista) a um único UUID ou null. */
function normalizarSetorId(setor_id?: string | string[] | null): string | null {
  if (Array.isArray(setor_id)) {
    return setor_id.length === 1 ? setor_id[0]! : null;
  }
  return setor_id ?? null;
}


const STATUS_FOLHAS_PENDENTES_ENVIO = ["rascunho", "com_pendencias", "rejeitada", "devolvida"] as const;
const STATUS_FOLHAS_CONCLUIDAS_ENVIO = ["enviada", "em_analise", "aprovada", "aprovado", "aprovadas", "arquivada"] as const;

function folhaPodeSerEnviada(status: unknown): boolean {
  return (STATUS_FOLHAS_PENDENTES_ENVIO as readonly string[]).includes(String(status ?? "rascunho").toLowerCase());
}

/** Garante um cabeçalho Geral e um cabeçalho por setor ativo, sem duplicar folhas. */
async function garantirCabecalhosSetoriais(
  supabase: any,
  competencia_unidade_id: string,
  unidade_id: string,
  tipo: "efetivos" | "contratados",
  userId: string,
): Promise<{ setores: any[]; folhas: any[] }> {
  const { data: setores, error: setoresErr } = await supabase
    .from("setores")
    .select("id, nome")
    .eq("unidade_id", unidade_id)
    .eq("status", "ativa")
    .is("deleted_at", null)
    .order("nome");
  if (setoresErr) throw new Error(setoresErr.message);

  const carregarFolhas = async () => {
    const { data, error } = await supabase
      .from("frequencias")
      .select("id, status, setor_id, data_envio, enviada_por")
      .eq("competencia_unidade_id", competencia_unidade_id)
      .eq("tipo", tipo)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    return data ?? [];
  };

  let folhas = await carregarFolhas();
  const esperados: Array<string | null> = [null, ...(setores ?? []).map((s: any) => String(s.id))];
  for (const setorId of esperados) {
    if (folhas.some((f: any) => (f.setor_id ? String(f.setor_id) : null) === setorId)) continue;
    const { error } = await supabase.from("frequencias").insert({
      competencia_unidade_id,
      tipo,
      setor_id: setorId,
      status: "rascunho",
      created_by: userId,
    } as never);
    if (error) {
      const duplicada = (error as any).code === "23505" || /duplicate key/i.test(error.message ?? "");
      if (!duplicada) throw new Error(error.message);
      // Outra requisição criou o mesmo cabeçalho. A releitura abaixo resolve a corrida.
    }
  }
  folhas = await carregarFolhas();
  return { setores: setores ?? [], folhas };
}

/** Promove o cabeçalho Geral somente quando todos os setores ativos foram submetidos. */
async function sincronizarCabecalhoGeralSeSetoresConcluidos(
  supabase: any,
  competencia_unidade_id: string,
  unidade_id: string,
  tipo: "efetivos" | "contratados",
  userId: string,
  executadoNome: string,
  executadoPerfil: string,
): Promise<void> {
  const { setores, folhas } = await garantirCabecalhosSetoriais(
    supabase, competencia_unidade_id, unidade_id, tipo, userId,
  );
  if (!setores.length) return;

  const statusPorSetor = new Map(
    folhas.filter((f: any) => f.setor_id).map((f: any) => [String(f.setor_id), String(f.status ?? "rascunho").toLowerCase()]),
  );
  const todosConcluidos = setores.every((s: any) =>
    (STATUS_FOLHAS_CONCLUIDAS_ENVIO as readonly string[]).includes(String(statusPorSetor.get(String(s.id)) ?? "").trim().toLowerCase()),
  );
  if (!todosConcluidos) return;

  const geral = folhas.find((f: any) => !f.setor_id);
  if (!geral || !folhaPodeSerEnviada(geral.status)) return;

  const now = new Date().toISOString();
  const { data: promovidas, error: promoverErr } = await supabase
    .from("frequencias")
    .update({ status: "enviada", data_envio: now, enviada_por: userId, updated_by: userId } as never)
    .eq("id", geral.id)
    .in("status", [...STATUS_FOLHAS_PENDENTES_ENVIO])
    .select("id");
  if (promoverErr) throw new Error(promoverErr.message);
  if (!(promovidas ?? []).length) return;

  const { error: historicoErr } = await supabase.from("frequencia_historico").insert([{
    frequencia_id: geral.id,
    status_anterior: String(geral.status ?? "rascunho"),
    status_novo: "enviada",
    acao: "Consolidação automática dos setores",
    justificativa: `Todos os ${setores.length} setores da unidade foram enviados para análise.`,
    executado_por: userId,
    executado_nome: executadoNome || "Usuário HSM",
    executado_perfil: executadoPerfil || "Indefinido",
  }] as never);
  if (historicoErr) throw new Error(historicoErr.message);
}

async function ensureFolhaEfetivos(ctx: SupabaseCtx, competencia_id: string, unidade_id: string, setor_id?: string | string[]) {
  const { supabase, userId } = ctx;

  const cuId = await garantirCompetenciaUnidade({
    competencia_id,
    unidade_id,
    userId
  });

  const setor = normalizarSetorId(setor_id);
  if (setor) {
    // Nunca usa um setor de outra unidade ou desativado para criar/abrir folha.
    const { data: setorValido, error: setorErr } = await supabase
      .from("setores")
      .select("id")
      .eq("id", setor)
      .eq("unidade_id", unidade_id)
      .eq("status", "ativa")
      .is("deleted_at", null)
      .maybeSingle();
    if (setorErr) throw new Error(setorErr.message);
    if (!setorValido) {
      throw new Error("O setor selecionado não está ativo ou não pertence a esta unidade. Selecione um setor válido.");
    }
  }

  const buscar = async () => {
    const q = supabase
      .from("frequencias")
      .select("id, status")
      .eq("competencia_unidade_id", cuId)
      .eq("tipo", "efetivos")
      .is("deleted_at", null);
    if (setor) q.eq("setor_id", setor);
    else q.is("setor_id", null);
    const { data, error } = await q.order("created_at", { ascending: true }).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    return data as { id: string; status: string } | null;
  };

  let freq = await buscar();

  if (!freq) {
    const { data: ins, error } = await supabase
      .from("frequencias")
      .insert({
        competencia_unidade_id: cuId,
        tipo: "efetivos",
        setor_id: setor,
        status: "rascunho",
        created_by: userId,
      } as never)
      .select("id, status")
      .single();

    if (error) {
      // 23505 = unique_violation (corrida entre requisições simultâneas)
      const dup = (error as any).code === "23505" || /duplicate key/i.test(error.message ?? "");
      if (!dup) throw new Error(error.message);
      freq = await buscar();
    } else {
      freq = ins as any;
    }
  }

  if (!freq) {
    throw new Error("Não foi possível abrir a folha de efetivos para esta unidade/setor. Tente novamente.");
  }

  return {
    competencia_unidade_id: cuId,
    frequencia_id: freq.id,
    frequencia_status: freq.status as string,
  };
}

/**
 * Retorna os ids de TODAS as folhas de efetivos da mesma competência/unidade
 * (a folha geral com setor_id NULL e as folhas criadas por setor).
 *
 * Motivo: quando a unidade envia por setor, as linhas ficam gravadas na folha
 * daquele setor. A tela sem filtro de setor lia só a folha de setor_id NULL e
 * por isso alguns profissionais apareciam "vazios", mesmo com dados visíveis
 * na tela de Aprovações (que lê todas as folhas).
 */
async function idsFolhasIrmasEfetivos(
  supabase: any,
  competencia_unidade_id: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("frequencias")
    .select("id")
    .eq("competencia_unidade_id", competencia_unidade_id)
    .eq("tipo", "efetivos")
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  return (data ?? []).map((f: any) => f.id as string);
}


export const listarFolhaEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { competencia_id: string; unidade_id: string; setor_id?: string | string[] }) =>
    z
      .object({
        competencia_id: z.string().uuid(),
        unidade_id: z.string().uuid(),
        setor_id: z.union([z.string().uuid(), z.array(z.string().uuid())]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_VISUALIZAR);

    const { frequencia_id, frequencia_status, competencia_unidade_id } = await ensureFolhaEfetivos(
      { supabase, userId },
      data.competencia_id,
      data.unidade_id,
      data.setor_id
    );

    const folhaIds = await idsFolhasIrmasEfetivos(supabase, competencia_unidade_id);
    const folhaIdsParaBusca = folhaIds.length ? folhaIds : [frequencia_id];
    const linhasHistoricas = await buscarTodas<any>((from, to) =>
      supabase
        .from("frequencia_profissional")
        .select("frequencia_id, profissional_id")
        .in("frequencia_id", folhaIdsParaBusca)
        .is("deleted_at", null)
        .order("frequencia_id")
        .order("profissional_id")
        .range(from, to),
    );

    const profissionaisComLinhaExistente = [
      ...new Set((linhasHistoricas ?? []).map((l: any) => l.profissional_id as string)),
    ];
    // Uma exclusão administrativa explícita vale somente para a competência da folha.
    const exclusoes = await buscarTodas<any>((from, to) =>
      supabase
        .from("frequencia_profissional").select("id, profissional_id")
        .in("frequencia_id", folhaIdsParaBusca)
        .not("deleted_at", "is", null)
        .contains("detalhes", { exclusao_administrativa_competencia: true })
        .order("id")
        .range(from, to),
    );
    const excluidos = new Set((exclusoes ?? []).map(l => l.profissional_id));

    const { data: folhasComStatus, error: statusFolhasErr } = await supabase
      .from("frequencias")
      .select("id, status")
      .in("id", folhaIdsParaBusca)
      .is("deleted_at", null);
    if (statusFolhasErr) throw new Error(statusFolhasErr.message);
    const statusFolhaPorId = new Map(
      (folhasComStatus ?? []).map((f: any) => [f.id as string, String(f.status ?? "")]),
    );

    const selectProfissionais = `
      id, matricula, nome_completo, nome_social, status,
      proj, h_p, c_h, jorn,
      cargo_id, funcao_id, setor_id, unidade_id,
      cargos ( nome ),
      funcoes ( nome ),
      setores!profissionais_setor_id_fkey ( nome, sigla ),
      vinculos!inner ( id, natureza, nome )
    `;
    const criarConsultaProfissionais = () =>
      supabase
        .from("profissionais")
        .select(selectProfissionais)
        .is("deleted_at", null)
        .order("nome_completo")
        .order("id");
    const aplicarFiltroSetor = (q: any) => {
      if (data.setor_id) {
        if (Array.isArray(data.setor_id)) q.in("setor_id", data.setor_id);
        else q.eq("setor_id", data.setor_id);
      }
      return q;
    };

    const profissionaisAtuais = await buscarTodas<any>((from, to) =>
      aplicarFiltroSetor(criarConsultaProfissionais())
        .eq("unidade_id", data.unidade_id)
        .not("status", "in", "(inativo)")
        .range(from, to),
    );

    // Buscar IDs históricos em lotes para evitar URLs enormes quando uma folha
    // contém muitos profissionais. Depois, mesclar por ID sem duplicar pessoas.
    const idsAtuais = new Set((profissionaisAtuais ?? []).map((p: any) => p.id as string));
    const idsHistoricosForaDaUnidade = profissionaisComLinhaExistente.filter((id) => !idsAtuais.has(id));
    const profissionaisHistoricos: any[] = [];
    const LOTE_IDS_HISTORICOS = 80;
    for (let i = 0; i < idsHistoricosForaDaUnidade.length; i += LOTE_IDS_HISTORICOS) {
      const lote = idsHistoricosForaDaUnidade.slice(i, i + LOTE_IDS_HISTORICOS);
      const { data: historicos, error: historicosErr } = await aplicarFiltroSetor(
        criarConsultaProfissionais(),
      ).in("id", lote);
      if (historicosErr) throw new Error(historicosErr.message);
      profissionaisHistoricos.push(...(historicos ?? []));
    }

    const porIdProfissional = new Map<string, any>();
    for (const p of [...(profissionaisAtuais ?? []), ...profissionaisHistoricos]) {
      porIdProfissional.set(p.id, p);
    }
    const profs = [...porIdProfissional.values()].filter(p => !excluidos.has(p.id)).sort((a, b) =>
      String(a.nome_completo ?? "").localeCompare(String(b.nome_completo ?? ""), "pt-BR"),
    );

    // Filtro de efetivos: Estatutário/Efetivo ou Comissionado (EXCLUI TERCEIRIZADOS)
    const profsFinais = (profs ?? []).filter((p: any) => {
      const natureza = p.vinculos?.natureza?.toLowerCase() || "";
      const nomeVinculo = (p.vinculos?.nome || "").toLowerCase();

      // Terceirizados nunca devem aparecer nas folhas (Missão: Remover Terceirizados)
      if (natureza.includes("terceir") || nomeVinculo.includes("terceir")) return false;

      const ehEstatutario = natureza.includes("estatut") || natureza.includes("efetiv") || nomeVinculo.includes("efetiv") || nomeVinculo.includes("estatut");
      const ehComissionado = natureza.includes("comission") || nomeVinculo.includes("comission");
      return ehEstatutario || ehComissionado;
    });

    const profIds = (profsFinais ?? []).map((p: any) => p.id);
    let linhas: any[] = [];
    if (profIds.length) {
      // A visão consolidada continua lendo todas as folhas irmãs; linhas históricas
      // também carregam o status da folha de origem para bloquear qualquer edição.
      const fs = await buscarTodas<any>((from, to) =>
        supabase
          .from("frequencia_profissional")
          .select("*")
          .in("frequencia_id", folhaIdsParaBusca)
          .in("profissional_id", profIds)
          .is("deleted_at", null)
          .order("updated_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );
      linhas = (fs ?? []).map((l: any) => ({
        ...l,
        frequencia_status: statusFolhaPorId.get(l.frequencia_id) ?? null,
      }));
    }

    const byProf = new Map(linhas.map((l) => [l.profissional_id, l]));


    return {
      frequencia_id,
      frequencia_status,
      itens: (profsFinais ?? []).map((p: any) => ({
        profissional: {
          id: p.id,
          matricula: p.matricula,
          nome: p.nome_social || p.nome_completo,
          status: p.status ?? null,
          cargo: p.cargos?.nome ?? null,

          funcao: p.funcoes?.nome ?? null,
          setor: p.setores?.nome ?? null,
          setor_sigla: p.setores?.sigla ?? null,
          cargo_id: p.cargo_id ?? null,
          funcao_id: p.funcao_id ?? null,
          setor_id: p.setor_id ?? null,
          unidade_id: p.unidade_id ?? null,
          proj: p.proj,
          h_p: p.h_p,
          c_h: p.c_h,
          jorn: p.jorn,
        },
        linha: byProf.get(p.id) ?? null,
      })),
    };
  });

/**
 * Visão consolidada (TODAS AS UNIDADES) — somente leitura.
 * Não cria nem altera folhas; apenas agrega os lançamentos existentes
 * de todas as unidades da competência para conferência/exportação.
 */
export const listarConsolidadoEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { competencia_id: string }) =>
    z.object({ competencia_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_VISUALIZAR);
    await assertAcessoGlobal(supabase, userId);

    const profs = await buscarTodas<any>((from, to) =>
      supabase
        .from("profissionais")
        .select(
          `
        id, matricula, nome_completo, nome_social, status,
        proj, h_p, c_h, jorn,
        cargo_id, funcao_id, setor_id, unidade_id,
        cargos ( nome ),
        funcoes ( nome ),
        setores!profissionais_setor_id_fkey ( nome, sigla ),
        unidades ( nome, sigla ),
        vinculos!inner ( id, natureza, nome )
      `,
        )
        .not("status", "in", "(inativo)")
        .is("deleted_at", null)
        .order("nome_completo")
        .order("id")
        .range(from, to),
    );

    const profsFinais = (profs ?? []).filter((p: any) => {
      const natureza = p.vinculos?.natureza?.toLowerCase() || "";
      const nomeVinculo = (p.vinculos?.nome || "").toLowerCase();
      if (natureza.includes("terceir") || nomeVinculo.includes("terceir")) return false;
      const ehEstatutario =
        natureza.includes("estatut") ||
        natureza.includes("efetiv") ||
        nomeVinculo.includes("efetiv") ||
        nomeVinculo.includes("estatut");
      const ehComissionado = natureza.includes("comission") || nomeVinculo.includes("comission");
      return ehEstatutario || ehComissionado;
    });

    // Folhas de efetivos da competência (todas as unidades/setores visíveis).
    const cus = await buscarTodas<any>((from, to) =>
      supabase
        .from("competencia_unidades")
        .select("id, unidade_id")
        .eq("competencia_id", data.competencia_id)
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    );
    const cuIds = (cus ?? []).map((c: any) => c.id as string);

    const unidadePorCu = new Map((cus ?? []).map((c: any) => [c.id, c.unidade_id]));
    const origemPorFolha = new Map<string, { unidade_id: string | null; setor_id: string | null }>();
    let folhaIds: string[] = [];
    if (cuIds.length) {
      const fr = await buscarTodas<any>((from, to) =>
        supabase
          .from("frequencias")
          .select("id, competencia_unidade_id, setor_id")
          .eq("tipo", "efetivos")
          .in("competencia_unidade_id", cuIds)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      folhaIds = (fr ?? []).map((f: any) => f.id as string);
      for (const f of fr ?? []) origemPorFolha.set(f.id, { unidade_id: unidadePorCu.get(f.competencia_unidade_id) ?? null, setor_id: f.setor_id ?? null });
    }

    const excluidos = new Set<string>();
    for (let i = 0; i < folhaIds.length; i += 40) {
      const loteFolhas = folhaIds.slice(i, i + 40);
      const exclusoes = await buscarTodas<any>((from, to) =>
        supabase
          .from("frequencia_profissional").select("id, profissional_id")
          .in("frequencia_id", loteFolhas)
          .not("deleted_at", "is", null)
          .contains("detalhes", { exclusao_administrativa_competencia: true })
          .order("id")
          .range(from, to),
      );
      for (const l of exclusoes ?? []) excluidos.add(l.profissional_id);
    }
    const profIds = new Set(profsFinais.filter(p => !excluidos.has(p.id)).map((p: any) => p.id as string));
    let linhas: any[] = [];
    if (profIds.size && folhaIds.length) {
      // Consulta em lotes: listas grandes de IDs estouram o tamanho da URL (400 Bad Request).
      const LOTE = 40;
      for (let i = 0; i < folhaIds.length; i += LOTE) {
        const loteFolhas = folhaIds.slice(i, i + LOTE);
        const fs = await buscarTodas<any>((from, to) =>
          supabase
            .from("frequencia_profissional")
            .select("*")
            .in("frequencia_id", loteFolhas)
            .is("deleted_at", null)
            .order("updated_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        );
        for (const l of fs ?? []) if (profIds.has(l.profissional_id)) {
          const origem = origemPorFolha.get(l.frequencia_id);
          linhas.push({ ...l, export_unidade_id: origem?.unidade_id, export_setor_id: origem?.setor_id });
        }
      }
    }
    const byProf = new Map(linhas.map((l) => [l.profissional_id, l]));

    return {
      frequencia_id: "" as string,
      frequencia_status: "" as string,
      itens: profsFinais.filter(p => !excluidos.has(p.id)).map((p: any) => ({
        profissional: {
          id: p.id,
          matricula: p.matricula,
          nome: p.nome_social || p.nome_completo,
          status: p.status ?? null,
          cargo: p.cargos?.nome ?? null,
          funcao: p.funcoes?.nome ?? null,
          setor: p.setores?.nome ?? null,
          setor_sigla: p.setores?.sigla ?? null,
          cargo_id: p.cargo_id ?? null,
          funcao_id: p.funcao_id ?? null,
          setor_id: p.setor_id ?? null,
          unidade_id: p.unidade_id ?? null,
          unidade_nome: p.unidades?.nome ?? null,
          unidade_sigla: p.unidades?.sigla ?? null,
          proj: p.proj,
          h_p: p.h_p,
          c_h: p.c_h,
          jorn: p.jorn,
        },
        linha: byProf.get(p.id) ?? null,
      })),
    };
  });

export const salvarFolhaEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof SalvarSchema>) => SalvarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_EDITAR);
    const politicaPrazo = await politicaPrazoEnvio(supabase, userId, data.competencia_id);
    if (politicaPrazo === "bloqueado") throw new Error(MSG_PRAZO_ENCERRADO);
    const retificando = politicaPrazo === "retificacao";
    const setorPrazo = normalizarSetorId(data.setor_id) ?? null;
    const devolvidas = retificando ? await folhasEmRetificacao(supabase, data.competencia_id, data.unidade_id, "efetivos") : [];
    const folhaRetificacao = devolvidas.find(f => f.setor_id === setorPrazo);
    if (retificando && !folhaRetificacao) throw new Error(MSG_PRAZO_ENCERRADO);

    const { data: comp, error: cErr } = await supabase
      .from("competencias")
      .select("id, status, ano, mes")
      .eq("id", data.competencia_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!comp) throw new Error("Competência não encontrada.");
    const st = (comp as any).status;
    if (st === "encerrada" || st === "arquivada") {
      throw new Error("Competência encerrada — folha de efetivos em modo somente leitura.");
    }

    const { frequencia_id, frequencia_status, competencia_unidade_id } = await ensureFolhaEfetivos(
      { supabase, userId },
      data.competencia_id,
      data.unidade_id,
      data.setor_id
    );

    const isMaster = context.claims?.is_master === true;
    const { data: isMasterRPC } = await supabase.rpc("is_master", { _user_id: userId });
    
    // Fallback para Gestor através da tabela perfis caso has_role falhe tipagem ou não exista o enum gestor
    const { data: profile } = await supabase
      .from('usuarios')
      .select('perfil:perfis(codigo)')
      .eq('id', userId)
      .maybeSingle();
    const role = (profile?.perfil as any)?.codigo || "";
    const isGestor = role === "GESTOR" || role === "MASTER" || role === "ADMINISTRADOR_MASTER";
    
    const isMasterFinal = isMaster || isMasterRPC === true || isGestor;
    const masterEdicaoAprovada = masterPodeEditarAprovada(isMasterRPC === true, role);

    if (statusArquivado(frequencia_status) || (statusAprovado(frequencia_status) && !masterEdicaoAprovada)) {
      throw new Error("Folha aprovada ou arquivada — frequência em modo somente leitura.");
    }



    const folhaAberta =
      frequencia_status === "rascunho" ||
      frequencia_status === "com_pendencias" ||
      frequencia_status === "rejeitada" ||
      frequencia_status === "devolvida";


    const profIds = data.linhas.map((l) => l.profissional_id);
    // Sem filtro de setor, a linha do profissional pode estar gravada na folha
    // do setor dele. Procuramos em todas as folhas irmãs para ATUALIZAR a linha
    // existente em vez de criar uma duplicada na folha geral.
    // Fonte única: atualiza a linha existente do profissional em qualquer
    // folha irmã (Geral ou Setor), sem criar duplicatas.
    const folhaIdsAlvo = await idsFolhasIrmasEfetivos(supabase, competencia_unidade_id);
    if (profIds.length) {
      const { data: exclusoesAdministrativas, error: exclusoesErr } = await supabase.from("frequencia_profissional")
        .select("profissional_id").in("frequencia_id", folhaIdsAlvo.length ? folhaIdsAlvo : [frequencia_id])
        .in("profissional_id", profIds).not("deleted_at", "is", null)
        .contains("detalhes", { exclusao_administrativa_competencia: true });
      if (exclusoesErr) throw new Error(exclusoesErr.message);
      if ((exclusoesAdministrativas ?? []).length) {
        throw new Error("Há profissional retirado administrativamente desta competência. Restaure o lançamento pela ferramenta Master antes de tentar salvá-lo.");
      }
    }
    const { data: existentes, error: exErr } = await supabase
      .from("frequencia_profissional")
      .select("id, frequencia_id, profissional_id, status_linha, updated_at, created_by, aprovada_em, aprovada_por")
      .in("frequencia_id", folhaIdsAlvo.length ? folhaIdsAlvo : [frequencia_id])
      .in("profissional_id", profIds)
      .is("deleted_at", null)
      .order("updated_at", { ascending: true });
    if (exErr) throw new Error(exErr.message);
    const byProf = new Map((existentes ?? []).map((r: any) => [r.profissional_id, r]));

    const { data: statusFolhasExistentes, error: statusFolhasExistentesErr } = await supabase
      .from("frequencias")
      .select("id, status")
      .in("id", folhaIdsAlvo.length ? folhaIdsAlvo : [frequencia_id])
      .is("deleted_at", null);
    if (statusFolhasExistentesErr) throw new Error(statusFolhasExistentesErr.message);
    const statusFolhaExistentePorId = new Map(
      (statusFolhasExistentes ?? []).map((f: any) => [f.id as string, String(f.status ?? "").toLowerCase()]),
    );

    // Proteção: profissionais que não estão ativos (férias/licença/afastamento…)
    // não recebem lançamentos numéricos — os campos são zerados no banco.
    const { data: profsStatus } = await supabase
      .from("profissionais")
      .select("id, status")
      .in("id", profIds);
    // Férias/licença/afastamento mantêm os lançamentos digitados (Incentivo, HE…);
    // apenas desligados/inativos têm os campos numéricos zerados.
    const naoAtivos = new Set(
      (profsStatus ?? [])
        .filter((p: any) => ["desligado", "inativo"].includes(String(p.status ?? "ativo")))
        .map((p: any) => p.id as string),
    );

    if (retificando && profIds.length) {
      const { data: profsPrazo, error: profsPrazoErr } = await supabase.from("profissionais")
        .select("id, unidade_id, setor_id").in("id", profIds).is("deleted_at", null);
      if (profsPrazoErr) throw new Error(profsPrazoErr.message);
      const permitidos = new Set((profsPrazo ?? []).filter(p =>
        p.unidade_id === data.unidade_id && (p.setor_id ?? null) === setorPrazo
      ).map(p => p.id));
      if (profIds.some(id => !permitidos.has(id))) throw new Error(MSG_PRAZO_ENCERRADO);
    }
    const allRows: any[] = [];

    for (const l of data.linhas) {
      const ex = byProf.get(l.profissional_id);
      if (retificando && ((ex as any)?.frequencia_id ?? frequencia_id) !== folhaRetificacao?.id) throw new Error(MSG_PRAZO_ENCERRADO);
      if (retificando && !emRetificacao(statusFolhaExistentePorId.get(frequencia_id))) throw new Error(MSG_PRAZO_ENCERRADO);
      const statusLinha = (ex?.status_linha ?? "pendente") as string;
      const statusFolhaExistente = ex
        ? statusFolhaExistentePorId.get(String((ex as any).frequencia_id)) ?? ""
        : "";
      const edicaoAprovada = statusAprovado(frequencia_status) || statusAprovado(statusFolhaExistente) || statusAprovado(statusLinha);
      if ([frequencia_status, statusFolhaExistente, statusLinha].some(statusArquivado) ||
          (edicaoAprovada && (!ex || !linhaAprovadaEditavel(masterEdicaoAprovada, !!ex, statusLinha, statusFolhaExistente || frequencia_status, frequencia_status)))) {
        throw new Error("Folha ou linha aprovada/arquivada — somente o Master pode corrigir lançamentos já aprovados.");
      }
      // Folha já enviada/em análise/aprovada: a unidade só corrige o
      // profissional cuja linha foi rejeitada ou devolvida.
      if (!isMasterFinal && !folhaAberta && statusLinha !== "rejeitada" && statusLinha !== "devolvida") {
        throw new Error(
          "Folha já enviada — só é possível corrigir os profissionais com lançamento rejeitado ou devolvido.",
        );
      }


      // Concorrência Otimista: Verifica se a linha foi alterada por outro usuário
      if (ex && (!ex.updated_at || versaoDesatualizada(ex.updated_at, l.updated_at))) {
        throw new Error(`Conflito de edição: o lançamento de ${l.profissional_id} mudou em outra sessão ou chegou sem versão. Recarregue a folha antes de salvar novamente.`);
      }

      // Validação de segurança: limite de dias no mês
      const limiteDias = Math.max(30, new Date(Number(comp.ano), Number(comp.mes), 0).getDate());
      
      const toN = (v: any) => {
        if (typeof v === 'number') return v;
        const s = String(v || '').trim();
        if (!s) return 0;
        const sClean = s.replace(/\./g, "").replace(',', '.');
        const n = parseFloat(sClean);
        return isNaN(n) ? 0 : n;
      };

      const totalDias = toN(l.dias_trabalhados) + toN(l.faltas_injustificadas) + 
                        toN(l.atestado) + toN(l.ferias) + toN(l.licenca_premio);
      
      if (totalDias > limiteDias) {
        throw new Error(`O total de dias (${totalDias}) excede o limite de ${limiteDias} dias da competência para o profissional.`);
      }

      const payload: Record<string, unknown> = {
        frequencia_id: (ex as any)?.frequencia_id ?? frequencia_id,

        profissional_id: l.profissional_id,
        status_linha: (retificando || edicaoAprovada) ? (ex?.status_linha ?? "pendente") : (l.status_linha || (ex ? ex.status_linha : "pendente") || "pendente"),
        aprovada_em: (!retificando && !edicaoAprovada && l.status_linha === "aprovada" && ex?.status_linha !== "aprovada") ? new Date().toISOString() : (ex?.aprovada_em ?? null),
        aprovada_por: (!retificando && !edicaoAprovada && l.status_linha === "aprovada" && ex?.status_linha !== "aprovada") ? userId : (ex?.aprovada_por ?? null),
        updated_by: userId,
      };

      // Todas as linhas do lote precisam do mesmo conjunto de colunas: no upsert
      // em lote o PostgREST envia NULL para chaves ausentes (erro 23502 no `id`).
      payload.id = ex?.id ?? crypto.randomUUID();
      payload.created_by = (ex as any)?.created_by ?? userId;



      const inativo = naoAtivos.has(l.profissional_id);
      for (const f of PAYLOAD_FIELDS) {
        if (f === "observacoes") {
          payload[f] = (l as any)[f] ?? null;
        } else if (inativo) {
          payload[f] = "0";
        } else {
          const val = (l as any)[f];
          // Grava a string limpa vinda do frontend (ex: "24", "1,5", "Férias")
          // O Zod LinhaSchema usa VAL (z.union([z.number(), z.string()])), 
          // mas garantimos string aqui para o banco não aplicar cast numérico.
          // Se for nulo/vazio, salva "0" para manter consistência numérica visual.
          payload[f] = (val === null || val === undefined || val === "") ? "0" : String(val);
        }
      }

      allRows.push(payload);
    }

    if (retificando) {
      const { data: folhaAtual, error: folhaAtualErr } = await supabase.from("frequencias")
        .select("status").eq("id", folhaRetificacao!.id).is("deleted_at", null).maybeSingle();
      if (folhaAtualErr) throw new Error(folhaAtualErr.message);
      if (!emRetificacao(folhaAtual?.status)) throw new Error(MSG_PRAZO_ENCERRADO);
    }
    let versoesSalvas: Array<{ profissional_id: string; updated_at: string }> = [];
    if (allRows.length) {
      const { data: gravadas, error } = await supabase
        .from("frequencia_profissional")
        .upsert(allRows, { onConflict: "frequencia_id, profissional_id" })
        .select("profissional_id, updated_at");
      if (error) {
        console.error("[salvarFolhaEfetivos] Erro ao salvar frequencia_profissional:", error);
        throw new Error(`Erro ao salvar no banco: ${error.message} (Código: ${error.code})`);
      }
      versoesSalvas = (gravadas ?? []).filter((row): row is { profissional_id: string; updated_at: string } => !!row.updated_at);
      if (versoesSalvas.length !== allRows.length) {
        throw new Error("O servidor salvou a folha, mas não devolveu a versão de todos os lançamentos. Atualize a folha antes de continuar.");
      }
    }
    // O upsert principal já confirmou a gravação. Na Vercel, waitUntil mantém
    // a sincronização de metadados viva após a resposta HTTP sem bloquear o usuário.
    // Fora desse runtime (como no desenvolvimento local), aguardamos como fallback seguro.
    const tarefaSincronizacao = orquestrarSincronizacao({
      data: {
        evento: "FOLHA_SALVA",
        tipo: "efetivos",
        competencia_id: data.competencia_id,
        unidade_id: data.unidade_id,
        setor_id: normalizarSetorId(data.setor_id) ?? undefined,
      }
    }).catch((error) => {
      console.error("[salvarFolhaEfetivos] Falha na sincronização após a gravação confirmada:", error);
    });
    try {
      waitUntil(tarefaSincronizacao);
    } catch {
      await tarefaSincronizacao;
    }

    return { ok: true, processadas: allRows.length, versoes: versoesSalvas };
  });

export const enviarFolhaEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof EnviarSchema>) => EnviarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_ENVIAR);
    const politicaPrazo = await politicaPrazoEnvio(supabase, userId, data.competencia_id);
    if (politicaPrazo === "bloqueado") throw new Error(MSG_PRAZO_ENCERRADO);
    const retificando = politicaPrazo === "retificacao";
    const setorPrazo = normalizarSetorId(data.setor_id) ?? null;
    const devolvidas = retificando ? await folhasEmRetificacao(supabase, data.competencia_id, data.unidade_id, "efetivos") : [];
    if (retificando && !devolvidas.some(f => !setorPrazo || f.setor_id === setorPrazo)) throw new Error(MSG_PRAZO_ENCERRADO);
    const { data: competenciaEnvio, error: competenciaEnvioErr } = await supabase.from("competencias").select("status").eq("id", data.competencia_id).maybeSingle();
    if (competenciaEnvioErr) throw new Error(competenciaEnvioErr.message);
    if (!competenciaEnvio || ["encerrada", "arquivada"].includes(String(competenciaEnvio.status))) throw new Error("Competência encerrada — envio bloqueado.");

    const { frequencia_id, frequencia_status, competencia_unidade_id } = await ensureFolhaEfetivos(
      { supabase, userId },
      data.competencia_id,
      data.unidade_id,
      data.setor_id as string | undefined
    );

    const { setores, folhas: folhasExistentes } = await garantirCabecalhosSetoriais(
      supabase, competencia_unidade_id, data.unidade_id, "efetivos", userId,
    );
    const setorSolicitado = normalizarSetorId(data.setor_id as string | undefined);
    const folhaGeral = folhasExistentes.find((f: any) => !f.setor_id);
    const folhasSetoriais = folhasExistentes.filter((f: any) => !!f.setor_id);
    let folhasAlvo: { id: string; status: string; setor_id: string | null }[];

    if (setorSolicitado) {
      const selecionada = folhasSetoriais.find((f: any) => String(f.setor_id) === setorSolicitado);
      if (!selecionada) throw new Error("Não foi possível localizar a folha deste setor.");
      if (!folhaPodeSerEnviada(selecionada.status)) {
        throw new Error("Este setor já foi enviado para análise ou está em aprovação. O envio não será repetido.");
      }
      folhasAlvo = [selecionada];
    } else if (setores.length > 0) {
      const setoresPendentes = folhasSetoriais.filter((f: any) => folhaPodeSerEnviada(f.status) && (!retificando || emRetificacao(f.status)));
      if (!setoresPendentes.length && !(retificando && folhaGeral && emRetificacao(folhaGeral.status))) {
        throw new Error("Todos os setores desta unidade já foram enviados para análise.");
      }
      folhasAlvo = [
        ...setoresPendentes,
        ...(folhaGeral && folhaPodeSerEnviada(folhaGeral.status) && (!retificando || emRetificacao(folhaGeral.status)) ? [folhaGeral] : []),
      ];
    } else {
      if (!folhaGeral || !folhaPodeSerEnviada(folhaGeral.status)) {
        throw new Error("Esta folha já foi enviada para análise. O envio não será repetido.");
      }
      folhasAlvo = [folhaGeral];
    }

    if (retificando) {
      const setoresAtivos = new Set(setores.map(s => String(s.id)));
      const idsPermitidos = new Set(devolvidas.filter(f => !f.setor_id || setoresAtivos.has(String(f.setor_id))).map(f => f.id));
      folhasAlvo = folhasAlvo.filter(f => idsPermitidos.has(f.id) && emRetificacao(f.status));
      if (!folhasAlvo.length) throw new Error(MSG_PRAZO_ENCERRADO);
    }
    const statusPermitidosEnvio = retificando ? [...STATUS_RETIFICACAO] : [...STATUS_FOLHAS_PENDENTES_ENVIO];

    const folhaIdsAlvo = folhasAlvo.map((f) => f.id);

    // Validação de segurança: total de dias no mês
    const { data: comp } = await supabase
      .from("competencias")
      .select("ano, mes")
      .eq("id", data.competencia_id)
      .single();
    
    if (comp) {
      const { data: linhas } = await supabase
        .from("frequencia_profissional")
        .select("dias_trabalhados, faltas_injustificadas, atestado, ferias, licenca_premio, profissionais!inner(setor_id)")
        .in("frequencia_id", folhaIdsAlvo)
        .is("deleted_at", null);
      
      const limiteDias = Math.max(30, new Date(Number(comp.ano), Number(comp.mes), 0).getDate());
      const toN = (v: any) => {
        if (typeof v === 'number') return v;
        const s = String(v || '').trim();
        if (!s) return 0;
        const sClean = s.replace(/\./g, "").replace(',', '.');
        const n = parseFloat(sClean);
        return isNaN(n) ? 0 : n;
      };

      for (const l of (linhas ?? [])) {
        const total = toN(l.dias_trabalhados) + toN(l.faltas_injustificadas) + 
                     toN(l.atestado) + toN(l.ferias) + toN(l.licenca_premio);
        if (total > limiteDias) {
          throw new Error(`Existem profissionais com mais de ${limiteDias} dias lançados. Corrija antes de enviar.`);
        }
      }
    }

    const { data: perfil } = await supabase
      .from("perfis")
      .select("nome, codigo")
      .eq("id", (context as any).user?.user_metadata?.perfil_id || "")
      .maybeSingle();

    // Claim atômico: somente folhas pendentes podem transitar para enviada.
    const now = new Date().toISOString();
    const { data: folhasMarcadas, error: marcarErr } = await supabase
      .from("frequencias")
      .update({ status: "enviada", data_envio: now, enviada_por: userId, updated_by: userId } as never)
      .in("id", folhaIdsAlvo)
      .in("status", statusPermitidosEnvio)
      .select("id");
    if (marcarErr) throw new Error(marcarErr.message);

    const idsMarcados = new Set((folhasMarcadas ?? []).map((f: any) => String(f.id)));
    const folhasRealmenteEnviadas = folhasAlvo.filter((f) => idsMarcados.has(String(f.id)));
    const folhaIdsEnviadas = folhasRealmenteEnviadas.map((f) => f.id);
    if (!folhaIdsEnviadas.length) {
      throw new Error("A folha foi enviada por outro usuário ou não possui setores pendentes. Atualize a página.");
    }

    const { data: linhasAlvo, error: linhasAlvoErr } = await supabase
      .from("frequencia_profissional")
      .select("frequencia_id, profissional_id")
      .in("frequencia_id", folhaIdsEnviadas)
      .is("deleted_at", null);
    if (linhasAlvoErr) throw new Error(linhasAlvoErr.message);
    const profissionaisDistintos = new Set((linhasAlvo ?? []).map((l) => l.profissional_id));
    const setoresDistintos = new Set(
      folhasRealmenteEnviadas.map((f) => f.setor_id).filter((v): v is string => !!v),
    );

    // Atualiza o total apenas se o cabeçalho Geral foi efetivamente marcado neste pedido.
    if (!setorSolicitado && folhasRealmenteEnviadas.some((f) => !f.setor_id) && folhaGeral) {
      const { error: totalErr } = await supabase
        .from("frequencias")
        .update({ total_profissionais: profissionaisDistintos.size, updated_by: userId } as never)
        .eq("id", folhaGeral.id);
      if (totalErr) throw new Error(totalErr.message);
    }

    // Reenvio após correção somente nas folhas que este pedido conseguiu marcar.
    const { error: reErr } = await supabase
      .from("frequencia_profissional")
      .update({ status_linha: "pendente", updated_by: userId } as never)
      .in("frequencia_id", folhaIdsEnviadas)
      .eq("status_linha", "rejeitada")
      .is("deleted_at", null);
    if (reErr) throw new Error(reErr.message);

    // Sincronização centralizada após envio
    if (retificando) {
      for (const folha of folhasRealmenteEnviadas) {
        await orquestrarSincronizacao({ data: {
          evento: "FOLHA_ENVIADA",
          tipo: "efetivos",
          competencia_id: data.competencia_id,
          unidade_id: data.unidade_id,
          setor_id: folha.setor_id ?? undefined,
        } });
      }
    } else {
      await orquestrarSincronizacao({
        data: {
          evento: "FOLHA_ENVIADA",
          tipo: "efetivos",
          competencia_id: data.competencia_id,
          unidade_id: data.unidade_id,
          setor_id: normalizarSetorId(data.setor_id) ?? undefined,
        }
      });
    }

    // Registra histórico em cada folha física, preservando a trilha original.
    // A tabela frequencia_historico não possui coluna "detalhes"; as informações
    // complementares ficam no campo existente "justificativa".
    const historicos = folhasRealmenteEnviadas.map((folha) => ({
      frequencia_id: folha.id,
      status_anterior: folha.status || "rascunho",
      status_novo: "enviada",
      acao: "Envio para análise",
      justificativa: !setorSolicitado
        ? `Envio consolidado da unidade: ${profissionaisDistintos.size} profissionais em ${setoresDistintos.size} setores.`
        : null,
      executado_por: userId,
      executado_nome: perfil?.nome || "Usuário HSM",
      executado_perfil: perfil?.codigo || "Indefinido",
    }));
    if (historicos.length) {
      const { error: histErr } = await supabase
        .from("frequencia_historico")
        .insert(historicos as never);
      if (histErr) throw new Error(histErr.message);
    }

    if (!retificando) await sincronizarCabecalhoGeralSeSetoresConcluidos(
      supabase, competencia_unidade_id, data.unidade_id, "efetivos", userId,
      perfil?.nome || "Usuário HSM", perfil?.codigo || "Indefinido",
    );

    return {
      ok: true,
      enviadas: profissionaisDistintos.size,
      setores: setoresDistintos.size,
      frequencias: folhaIdsEnviadas.length,
      consolidado: !setorSolicitado,
    };
  });
