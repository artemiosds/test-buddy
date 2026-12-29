import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { waitUntil } from "@vercel/functions";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACOES, EVENTOS, ensurePermission, emitEvento } from "./authz.server";
import { orquestrarSincronizacao } from "./frequencia-sincronizacao.functions";
import { garantirCompetenciaUnidade } from "./competencia-unidade.server";
import { politicaPrazoEnvio, folhasEmRetificacao, emRetificacao, STATUS_RETIFICACAO, MSG_PRAZO_ENCERRADO } from "./prazo-envio";
import { linhaEditavel, MSG_LINHA_BLOQUEADA } from "./edicao-linha";
import { assertAcessoGlobal } from "./acesso-global.server";
import { masterPodeEditarAprovada, statusAprovado, statusArquivado, linhaAprovadaEditavel } from "./edicao-folha-aprovada";
import { versaoDesatualizada } from "./frequencia-concorrencia";
import { lerMarcadorExclusaoContratado } from "./frequencia-exclusoes";
import { fetchAllPages } from "./fetch-all-pages";

// Sem range, o PostgREST corta no teto do servidor (padrão 1.000) sem avisar;
// limites explícitos (1.000/5.000) cortavam do mesmo jeito. Toda consulta de
// folha/consolidado que pode passar do teto lê página a página (ordenação
// estável é responsabilidade de cada consulta abaixo).
async function buscarTodas<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: readonly T[] | null | undefined; error?: unknown }>,
): Promise<T[]> {
  try {
    return await fetchAllPages<T>(async (from, to) => await loadPage(from, to));
  } catch (e: any) {
    throw new Error(e?.message ?? "Erro ao consultar os dados da folha.");
  }
}


// Contratados = vínculos não estatutários (comissionados vão na folha de efetivos).
const NATUREZAS_CONTRATADO = [
  "temporario",
  "celetista",
  "terceirizado",
  "estagiario",
  "residente",
  "voluntario",
] as const;

const VAL = z.union([z.number(), z.string()]).default(0);

const LinhaSchema = z.object({
  profissional_id: z.string().uuid(),
  updated_at: z.string().nullable().optional(),
  status: z.enum(["rascunho", "enviada", "aprovada", "rejeitada", "com_pendencias", "devolvida", "em_analise", "arquivada"]).optional(),
  dias_trabalhados: VAL,
  dias_falta: VAL,
  atestado: VAL,
  he_50: VAL,
  he_100: VAL,
  adn: VAL,
  plantoes: VAL,
  sobreaviso: VAL,
  incentivo: VAL,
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


const STATUS_FOLHAS_PENDENTES_ENVIO = ["rascunho", "com_pendencias", "rejeitada", "devolvida"] as const;
const STATUS_FOLHAS_CONCLUIDAS_ENVIO = ["enviada", "em_analise", "aprovada", "aprovado", "aprovadas", "arquivada"] as const;

function folhaPodeSerEnviada(status: unknown): boolean {
  return (STATUS_FOLHAS_PENDENTES_ENVIO as readonly string[]).includes(String(status ?? "rascunho").toLowerCase());
}

/** Valida o setor antes de salvar/enviar, mesmo que a URL esteja desatualizada. */
async function validarSetorDaUnidade(supabase: any, setorId: string | undefined, unidadeId: string) {
  if (!setorId) return;
  const { data: setor, error } = await supabase
    .from("setores")
    .select("id")
    .eq("id", setorId)
    .eq("unidade_id", unidadeId)
    .eq("status", "ativa")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!setor) throw new Error("O setor selecionado não está ativo ou não pertence a esta unidade. Selecione um setor válido.");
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

const PAYLOAD_FIELDS = [
  "dias_trabalhados",
  "dias_falta",
  "atestado",
  "he_50",
  "he_100",
  "adn",
  "plantoes",
  "sobreaviso",
  "incentivo",
  "observacoes",
] as const;

/**
 * Retorna a folha de contratados (uma linha por profissional contratado da unidade).
 * Sempre inclui os dados bancários e o registro existente em frequencias_contratados
 * (ou null caso ainda não exista — o front renderiza como rascunho zerado).
 */
export const listarFolhaContratados = createServerFn({ method: "GET" })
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

    const linhasHistoricas = await buscarTodas<any>((from, to) =>
      supabase
        .from("frequencias_contratados")
        .select("id, profissional_id")
        .eq("competencia_id", data.competencia_id)
        .eq("unidade_id", data.unidade_id)
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    );

    const profissionaisComFrequenciaNestaUnidade = [
      ...new Set((linhasHistoricas ?? []).map((l: any) => l.profissional_id as string)),
    ];

    const selectProfissionais = `
      id, matricula, nome_completo, nome_social, cpf, status,
      banco, agencia, conta_corrente,
      cargo_id, funcao_id, setor_id, unidade_id,
      cargos ( nome ),
      funcoes ( nome ),
      setores!profissionais_setor_id_fkey ( nome, sigla ),
      vinculos!inner ( natureza, nome )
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

    // Consultar os históricos em lotes evita filtros id.in extensos e mantém
    // a mesma seleção de unidade/setor para as pessoas já lançadas na folha.
    const idsAtuais = new Set((profissionaisAtuais ?? []).map((p: any) => p.id as string));
    const idsHistoricosForaDaUnidade = profissionaisComFrequenciaNestaUnidade.filter(
      (id) => !idsAtuais.has(id),
    );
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
    const allProfs = [...porIdProfissional.values()].sort((a, b) =>
      String(a.nome_completo ?? "").localeCompare(String(b.nome_completo ?? ""), "pt-BR"),
    );

    // Filtro de contratados: Qualquer profissional que NÃO seja estatutário/efetivo/comissionado/terceirizado
    const profs = (allProfs ?? []).filter((p: any) => {
      const natureza = p.vinculos?.natureza?.toLowerCase() || "";
      const nomeVinculo = (p.vinculos?.nome || "").toLowerCase();

      // Terceirizados nunca devem aparecer nas folhas (Missão: Remover Terceirizados)
      if (natureza.includes("terceir") || nomeVinculo.includes("terceir")) return false;

      const ehEstatutario = natureza.includes("estatut") || natureza.includes("efetiv") || nomeVinculo.includes("efetiv") || nomeVinculo.includes("estatut");
      const ehComissionado = natureza.includes("comission") || nomeVinculo.includes("comission");
      return !ehEstatutario && !ehComissionado;
    });

    const profIds = (profs ?? []).map((p: any) => p.id);
    let freqs: any[] = [];
    if (profIds.length) {
      const fs = await buscarTodas<any>((from, to) =>
        supabase
          .from("frequencias_contratados")
          .select("id, status, dias_trabalhados, dias_falta, atestado, he_50, he_100, adn, plantoes, sobreaviso, incentivo, observacoes, justificativa_devolucao, devolvida_em, devolvida_por, profissional_id, competencia_id, unidade_id, updated_at")
          .eq("competencia_id", data.competencia_id)
          .eq("unidade_id", data.unidade_id)
          .in("profissional_id", profIds)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      freqs = fs ?? [];
    }

    // Retiradas administrativas não voltam para a grade; o Master as restaura
    // pela ferramenta própria. A linha removida permanece na tabela para auditoria.
    const excluidas = await buscarTodas<any>((from, to) =>
      supabase
        .from("frequencias_contratados")
        .select("id, profissional_id, justificativa_devolucao")
        .eq("competencia_id", data.competencia_id)
        .eq("unidade_id", data.unidade_id)
        .not("deleted_at", "is", null)
        .order("id")
        .range(from, to),
    );
    const excluidos = new Set(
      (excluidas ?? [])
        .filter((linha: any) => !!lerMarcadorExclusaoContratado(linha.justificativa_devolucao))
        .map((linha: any) => linha.profissional_id as string),
    );
    const byProf = new Map(freqs.map((f) => [f.profissional_id, f]));

    return (profs ?? []).filter((p: any) => !excluidos.has(p.id)).map((p: any) => ({
      profissional: {
        id: p.id,
        matricula: p.matricula,
        nome: p.nome_social || p.nome_completo,
        cpf: p.cpf ?? null,
        status: p.status ?? null,
        cargo: p.cargos?.nome ?? null,
        funcao: p.funcoes?.nome ?? null,
        setor: p.setores?.nome ?? null,
        setor_sigla: p.setores?.sigla ?? null,
        cargo_id: p.cargo_id ?? null,
        funcao_id: p.funcao_id ?? null,
        setor_id: p.setor_id ?? null,
        unidade_id: p.unidade_id ?? null,
        banco: p.banco,
        agencia: p.agencia,
        conta_corrente: p.conta_corrente,
      },
      linha: byProf.get(p.id) ?? null,
    }));
  });

/**
 * Visão consolidada (TODAS AS UNIDADES) — somente leitura.
 * Disponível apenas para Administrador Master / Gestor. Não cria folhas,
 * não altera status e não é usada por nenhum fluxo de gravação.
 */
export const listarConsolidadoContratados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { competencia_id: string }) =>
    z.object({ competencia_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_VISUALIZAR);
    await assertAcessoGlobal(supabase, userId);

    const allProfs = await buscarTodas<any>((from, to) =>
      supabase
        .from("profissionais")
        .select(
          `
        id, matricula, nome_completo, nome_social, cpf, status,
        banco, agencia, conta_corrente,
        cargo_id, funcao_id, setor_id, unidade_id,
        cargos ( nome ),
        funcoes ( nome ),
        setores!profissionais_setor_id_fkey ( nome, sigla ),
        unidades ( nome, sigla ),
        vinculos!inner ( natureza, nome )
      `,
        )
        .not("status", "in", "(inativo)")
        .is("deleted_at", null)
        .order("nome_completo")
        .order("id")
        .range(from, to),
    );

    const profs = (allProfs ?? []).filter((p: any) => {
      const natureza = p.vinculos?.natureza?.toLowerCase() || "";
      const nomeVinculo = (p.vinculos?.nome || "").toLowerCase();
      if (natureza.includes("terceir") || nomeVinculo.includes("terceir")) return false;
      const ehEstatutario =
        natureza.includes("estatut") ||
        natureza.includes("efetiv") ||
        nomeVinculo.includes("efetiv") ||
        nomeVinculo.includes("estatut");
      const ehComissionado = natureza.includes("comission") || nomeVinculo.includes("comission");
      return !ehEstatutario && !ehComissionado;
    });

    const profIds = new Set(profs.map((p: any) => p.id as string));
    let freqs: any[] = [];
    if (profIds.size) {
      // Sem filtro de IDs na URL (listas grandes causam 400 Bad Request).
      const fs = await buscarTodas<any>((from, to) =>
        supabase
          .from("frequencias_contratados")
          .select(
            "id, status, dias_trabalhados, dias_falta, atestado, he_50, he_100, adn, plantoes, sobreaviso, incentivo, observacoes, justificativa_devolucao, profissional_id, competencia_id, unidade_id",
          )
          .eq("competencia_id", data.competencia_id)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      freqs = (fs ?? []).filter((f: any) => profIds.has(f.profissional_id));
    }
    const excluidasConsolidado = await buscarTodas<any>((from, to) =>
      supabase
        .from("frequencias_contratados")
        .select("id, profissional_id, justificativa_devolucao")
        .eq("competencia_id", data.competencia_id)
        .not("deleted_at", "is", null)
        .order("id")
        .range(from, to),
    );
    const excluidosConsolidado = new Set(
      (excluidasConsolidado ?? [])
        .filter((linha: any) => !!lerMarcadorExclusaoContratado(linha.justificativa_devolucao))
        .map((linha: any) => linha.profissional_id as string),
    );
    const byProf = new Map(freqs.map((f) => [f.profissional_id, f]));

    return profs.filter((p: any) => !excluidosConsolidado.has(p.id)).map((p: any) => ({
      profissional: {
        id: p.id,
        matricula: p.matricula,
        nome: p.nome_social || p.nome_completo,
        cpf: p.cpf ?? null,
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
        banco: p.banco,
        agencia: p.agencia,
        conta_corrente: p.conta_corrente,
      },
      linha: byProf.get(p.id) ?? null,
    }));
  });

export const salvarFolhaContratados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof SalvarSchema>) => SalvarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_EDITAR);
    await validarSetorDaUnidade(supabase, data.setor_id, data.unidade_id);
    const politicaPrazo = await politicaPrazoEnvio(supabase, userId, data.competencia_id);
    if (politicaPrazo === "bloqueado") throw new Error(MSG_PRAZO_ENCERRADO);
    const retificando = politicaPrazo === "retificacao";
    const setorPrazo = data.setor_id ?? null;
    const devolvidas = retificando ? await folhasEmRetificacao(supabase, data.competencia_id, data.unidade_id, "contratados") : [];
    const folhaRetificacao = devolvidas.find(f => f.setor_id === setorPrazo);
    if (retificando && !folhaRetificacao) throw new Error(MSG_PRAZO_ENCERRADO);

    // Bloqueia edição se competência já estiver encerrada/arquivada.
    const { data: comp, error: cErr } = await supabase
      .from("competencias")
      .select("id, status, ano, mes")
      .eq("id", data.competencia_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!comp) throw new Error("Competência não encontrada.");
    const st = (comp as any).status;
    if (st === "encerrada" || st === "arquivada") {
      throw new Error("Competência encerrada — folha de contratados em modo somente leitura.");
    }

    const { data: competenciaUnidade, error: competenciaUnidadeErr } = await supabase
      .from("competencia_unidades")
      .select("id")
      .eq("competencia_id", data.competencia_id)
      .eq("unidade_id", data.unidade_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (competenciaUnidadeErr) throw new Error(competenciaUnidadeErr.message);

    const isMaster = context.claims?.is_master === true;
    const { data: isMasterRPC } = await supabase.rpc("is_master", { _user_id: userId });
    
    const { data: profile } = await supabase
      .from('usuarios')
      .select('perfil:perfis(codigo)')
      .eq('id', userId)
      .maybeSingle();
    const role = (profile?.perfil as any)?.codigo || "";
    const isGestor = role === "GESTOR" || role === "MASTER" || role === "ADMINISTRADOR_MASTER";

    const isMasterFinal = isMaster || isMasterRPC === true || isGestor;
    const masterEdicaoAprovada = masterPodeEditarAprovada(isMasterRPC === true, role);

    let statusCabecalho = "";
    const statusSetorial = new Map<string, string>();
    if (competenciaUnidade?.id) {
      let folhaQuery = supabase
        .from("frequencias")
        .select("id, status")
        .eq("competencia_unidade_id", competenciaUnidade.id)
        .eq("tipo", "contratados")
        .is("deleted_at", null);
      if (data.setor_id) {
        folhaQuery = folhaQuery.eq("setor_id", data.setor_id);
      } else {
        folhaQuery = folhaQuery.is("setor_id", null);
      }
      const { data: folhas, error: folhasErr } = await folhaQuery;
      if (folhasErr) throw new Error(folhasErr.message);
      statusCabecalho = String(folhas?.[0]?.status ?? "");
      const folhaBloqueada = (folhas ?? []).some((folha: any) =>
        statusArquivado(folha.status) || (statusAprovado(folha.status) && !masterEdicaoAprovada),
      );
      if (retificando && !(folhas ?? []).some(f => f.id === folhaRetificacao?.id && emRetificacao(f.status))) throw new Error(MSG_PRAZO_ENCERRADO);
      if (folhaBloqueada) {
        throw new Error("Folha aprovada ou arquivada — frequência de contratados em modo somente leitura.");
      }
    }



    if (masterEdicaoAprovada && competenciaUnidade?.id) {
      const { data: cabecalhos, error: cabecalhosErr } = await supabase
        .from("frequencias").select("status,setor_id")
        .eq("competencia_unidade_id", competenciaUnidade.id).eq("tipo", "contratados").is("deleted_at", null);
      if (cabecalhosErr) throw cabecalhosErr;
      for (const f of cabecalhos ?? []) if (f.setor_id) statusSetorial.set(f.setor_id, String(f.status));
    }

    // Existentes
    const profIds = data.linhas.map((l) => l.profissional_id);
    if (profIds.length) {
      const { data: excluidas, error: excluidasErr } = await supabase
        .from("frequencias_contratados")
        .select("profissional_id, justificativa_devolucao")
        .eq("competencia_id", data.competencia_id)
        .eq("unidade_id", data.unidade_id)
        .in("profissional_id", profIds)
        .not("deleted_at", "is", null);
      if (excluidasErr) throw new Error(excluidasErr.message);
      const bloqueados = (excluidas ?? []).filter(
        (linha: any) => !!lerMarcadorExclusaoContratado(linha.justificativa_devolucao),
      );
      if (bloqueados.length) {
        throw new Error("Há profissional retirado administrativamente desta competência. Restaure o lançamento pela ferramenta Master antes de tentar salvá-lo.");
      }
    }
    const { data: existentes, error: exErr } = await supabase
      .from("frequencias_contratados")
      .select("id, profissional_id, status, updated_at, created_by, aprovada_em, aprovada_por")
      .eq("competencia_id", data.competencia_id)
      .eq("unidade_id", data.unidade_id)
      .in("profissional_id", profIds)
      .is("deleted_at", null);
    if (exErr) throw new Error(exErr.message);
    const byProf = new Map((existentes ?? []).map((r: any) => [r.profissional_id, r]));

    // Proteção: profissionais que não estão ativos (férias/licença/afastamento…)
    // não recebem lançamentos numéricos — os campos são zerados no banco.
    const { data: profsStatus } = await supabase
      .from("profissionais")
      .select("id, status, setor_id")
      .in("id", profIds);
    const setorPorProf = new Map((profsStatus ?? []).map((p: any) => [p.id, p.setor_id]));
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
    const allRows: Record<string, unknown>[] = [];

    for (const l of data.linhas) {
      const ex = byProf.get(l.profissional_id);
      const statusExistente = String(ex?.status ?? "").toLowerCase();
      const statusSetor = statusSetorial.get(String(setorPorProf.get(l.profissional_id) ?? ""));
      const edicaoAprovada = statusAprovado(statusCabecalho) || statusAprovado(statusExistente) || statusAprovado(statusSetor);
      if ([statusCabecalho, statusExistente, statusSetor].some(statusArquivado) ||
          (edicaoAprovada && (!ex || !linhaAprovadaEditavel(masterEdicaoAprovada, !!ex, statusExistente, statusSetor ?? statusCabecalho, statusCabecalho)))) {
        throw new Error("Folha ou linha aprovada/arquivada — somente o Master pode corrigir lançamentos já aprovados.");
      }

      // Mantém as regras existentes para linhas enviadas/em análise nos demais casos.
      if (!isMasterFinal && ex && ex.status !== "rascunho" && !emRetificacao(ex.status) && !(retificando && ["enviada", "em_analise"].includes(statusExistente))) {
        throw new Error("Folha já enviada ou aprovada — não é possível editar sem perfil Master ou Gestor.");
      }

      // Concorrência Otimista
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
      const totalDias = toN(l.dias_trabalhados) + toN(l.dias_falta) + toN(l.atestado);
      if (totalDias > limiteDias) {
        throw new Error(`O total de dias para o profissional (id: ${l.profissional_id}) excede o limite de ${limiteDias} dias da competência.`);
      }

      const payload: Record<string, unknown> = {
        competencia_id: data.competencia_id,
        unidade_id: data.unidade_id,
        profissional_id: l.profissional_id,
        updated_by: userId,
        status: edicaoAprovada ? ex!.status : retificando ? folhaRetificacao!.status : (l.status || (ex ? ex.status : "rascunho") || "rascunho"),
        aprovada_em: (!retificando && !edicaoAprovada && l.status === "aprovada" && ex?.status !== "aprovada") ? new Date().toISOString() : (ex?.aprovada_em ?? null),
        aprovada_por: (!retificando && !edicaoAprovada && l.status === "aprovada" && ex?.status !== "aprovada") ? userId : (ex?.aprovada_por ?? null),
      };

      // Todas as linhas do lote precisam do mesmo conjunto de colunas (ver Efetivos).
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
      // Mantém o upsert único do lote e devolve a versão atual para a próxima alteração.
      const { data: gravadas, error } = await (supabase.from("frequencias_contratados") as any)
        .upsert(allRows, { onConflict: "competencia_id, unidade_id, profissional_id" })
        .select("profissional_id, updated_at");
      if (error) {
        console.error("[salvarFolhaContratados] Erro ao salvar frequencias_contratados:", error);
        throw new Error(`Erro ao salvar no banco: ${error.message} (Código: ${error.code})`);
      }
      versoesSalvas = (gravadas ?? []).filter((row: any) => !!row.updated_at);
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
        tipo: "contratados",
        competencia_id: data.competencia_id,
        unidade_id: data.unidade_id,
        setor_id: data.setor_id,
      }
    }).catch((error) => {
      console.error("[salvarFolhaContratados] Falha na sincronização após a gravação confirmada:", error);
    });
    try {
      waitUntil(tarefaSincronizacao);
    } catch {
      await tarefaSincronizacao;
    }

    return { ok: true, processadas: allRows.length, versoes: versoesSalvas };
  });

export const enviarFolhaContratados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof EnviarSchema>) => EnviarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_ENVIAR);
    await validarSetorDaUnidade(supabase, data.setor_id, data.unidade_id);
    const politicaPrazo = await politicaPrazoEnvio(supabase, userId, data.competencia_id);
    if (politicaPrazo === "bloqueado") throw new Error(MSG_PRAZO_ENCERRADO);
    const retificando = politicaPrazo === "retificacao";
    const setorPrazo = data.setor_id ?? null;
    const devolvidas = retificando ? await folhasEmRetificacao(supabase, data.competencia_id, data.unidade_id, "contratados") : [];
    if (retificando && !devolvidas.some(f => !setorPrazo || f.setor_id === setorPrazo)) throw new Error(MSG_PRAZO_ENCERRADO);
    const { data: competenciaEnvio, error: competenciaEnvioErr } = await supabase.from("competencias").select("status").eq("id", data.competencia_id).maybeSingle();
    if (competenciaEnvioErr) throw new Error(competenciaEnvioErr.message);
    if (!competenciaEnvio || ["encerrada", "arquivada"].includes(String(competenciaEnvio.status))) throw new Error("Competência encerrada — envio bloqueado.");

    const { data: perfil } = await supabase
      .from("perfis")
      .select("nome, codigo")
      .eq("id", (context as any).user?.user_metadata?.perfil_id || "")
      .maybeSingle();

    const cuId = await garantirCompetenciaUnidade({
      competencia_id: data.competencia_id,
      unidade_id: data.unidade_id,
      userId,
    });
    const { setores, folhas: folhasExistentes } = await garantirCabecalhosSetoriais(
      supabase, cuId, data.unidade_id, "contratados", userId,
    );
    const folhaGeral = folhasExistentes.find((f: any) => !f.setor_id);
    const folhasSetoriais = folhasExistentes.filter((f: any) => !!f.setor_id);
    const setorSolicitado = data.setor_id ?? null;

    let folhasCandidatas: any[];
    if (setorSolicitado) {
      const selecionada = folhasSetoriais.find((f: any) => String(f.setor_id) === setorSolicitado);
      if (!selecionada) throw new Error("Não foi possível localizar a folha deste setor.");
      if (!folhaPodeSerEnviada(selecionada.status)) {
        throw new Error("Este setor já foi enviado para análise ou está em aprovação. O envio não será repetido.");
      }
      folhasCandidatas = [selecionada];
    } else if (setores.length > 0) {
      const setoresPendentes = folhasSetoriais.filter((f: any) => folhaPodeSerEnviada(f.status) && (!retificando || emRetificacao(f.status)));
      if (!setoresPendentes.length && !(retificando && folhaGeral && emRetificacao(folhaGeral.status))) {
        throw new Error("Todos os setores desta unidade já foram enviados para análise.");
      }
      folhasCandidatas = [
        ...setoresPendentes,
        ...(folhaGeral && folhaPodeSerEnviada(folhaGeral.status) && (!retificando || emRetificacao(folhaGeral.status)) ? [folhaGeral] : []),
      ];
    } else {
      if (!folhaGeral || !folhaPodeSerEnviada(folhaGeral.status)) {
        throw new Error("Esta folha já foi enviada para análise. O envio não será repetido.");
      }
      folhasCandidatas = [folhaGeral];
    }

    if (retificando) {
      const setoresAtivos = new Set(setores.map(s => String(s.id)));
      const idsPermitidos = new Set(devolvidas.filter(f => !f.setor_id || setoresAtivos.has(String(f.setor_id))).map(f => f.id));
      folhasCandidatas = folhasCandidatas.filter(f => idsPermitidos.has(f.id) && emRetificacao(f.status));
      if (!folhasCandidatas.length) throw new Error(MSG_PRAZO_ENCERRADO);
    }
    const statusPermitidosEnvio = retificando ? [...STATUS_RETIFICACAO] : [...STATUS_FOLHAS_PENDENTES_ENVIO];

    // Claim atômico antes da atualização de linhas; já enviadas nunca são alvo.
    const now = new Date().toISOString();
    const { data: folhasMarcadas, error: marcarErr } = await supabase
      .from("frequencias")
      .update({
        status: "enviada",
        data_envio: now,
        enviada_por: userId,
        updated_by: userId,
      } as never)
      .in("id", folhasCandidatas.map((f: any) => String(f.id)))
      .in("status", statusPermitidosEnvio)
      .select("id");
    if (marcarErr) throw new Error(marcarErr.message);

    const idsMarcados = new Set((folhasMarcadas ?? []).map((f: any) => String(f.id)));
    const folhasRealmenteEnviadas = folhasCandidatas.filter((f: any) => idsMarcados.has(String(f.id)));
    if (!folhasRealmenteEnviadas.length) {
      throw new Error("A folha foi enviada por outro usuário ou não possui setores pendentes. Atualize a página.");
    }
    const setoresMarcados = new Set(
      folhasRealmenteEnviadas.map((f: any) => f.setor_id).filter((id: any) => !!id).map(String),
    );
    const geralMarcada = folhasRealmenteEnviadas.some((f: any) => !f.setor_id);

    // Só seleciona profissionais dos setores cujos cabeçalhos foram reclamados neste envio.
    const profQuery = supabase
      .from("profissionais")
      .select("id, setor_id")
      .eq("unidade_id", data.unidade_id)
      .is("deleted_at", null);
    if (setorSolicitado) profQuery.eq("setor_id", setorSolicitado);
    const { data: profissionais, error: profsErr } = await profQuery;
    if (profsErr) throw new Error(profsErr.message);

    const profIds = (profissionais ?? [])
      .filter((p: any) => {
        if (setorSolicitado) return String(p.setor_id ?? "") === setorSolicitado;
        if (setores.length === 0) return geralMarcada;
        if (p.setor_id) return setoresMarcados.has(String(p.setor_id));
        return geralMarcada;
      })
      .map((p: any) => String(p.id));

    let updatedRows: any[] = [];
    if (profIds.length) {
      const { data: rows, error } = await supabase
        .from("frequencias_contratados")
        .update({
          status: "enviada",
          enviada_por: userId,
          enviada_em: now,
          updated_by: userId,
        } as never)
        .eq("competencia_id", data.competencia_id)
        .eq("unidade_id", data.unidade_id)
        .in("profissional_id", profIds)
        .in("status", [...STATUS_FOLHAS_PENDENTES_ENVIO])
        .is("deleted_at", null)
        .select("id, profissional_id");
      if (error) throw new Error(error.message);
      updatedRows = rows ?? [];
    }

    let persistidasQuery = supabase
      .from("frequencias_contratados")
      .select("profissional_id")
      .eq("competencia_id", data.competencia_id)
      .eq("unidade_id", data.unidade_id)
      .is("deleted_at", null);
    if (profIds.length) persistidasQuery = persistidasQuery.in("profissional_id", profIds);
    else persistidasQuery = persistidasQuery.in("profissional_id", ["00000000-0000-0000-0000-000000000000"]);
    const { data: linhasPersistidas, error: persistidasErr } = await persistidasQuery;
    if (persistidasErr) throw new Error(persistidasErr.message);
    const profissionaisEnviados = new Set((linhasPersistidas ?? []).map((l: any) => String(l.profissional_id)));

    if (retificando) {
      for (const folha of folhasRealmenteEnviadas) {
        await orquestrarSincronizacao({ data: {
          evento: "FOLHA_ENVIADA",
          tipo: "contratados",
          competencia_id: data.competencia_id,
          unidade_id: data.unidade_id,
          setor_id: folha.setor_id ?? undefined,
        } });
      }
    } else {
      await orquestrarSincronizacao({
        data: {
          evento: "FOLHA_ENVIADA",
          tipo: "contratados",
          competencia_id: data.competencia_id,
          unidade_id: data.unidade_id,
          setor_id: setorSolicitado ?? undefined,
        },
      });
    }

    const historicos = folhasRealmenteEnviadas.map((folha: any) => ({
      frequencia_id: folha.id,
      status_anterior: String(folha.status ?? "rascunho"),
      status_novo: "enviada",
      acao: "Envio para análise",
      justificativa: !setorSolicitado
        ? `Envio consolidado da unidade: ${profissionaisEnviados.size} profissionais em ${setoresMarcados.size} setores.`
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

    // A orquestração pode recalcular metadados a partir de linhas legadas;
    // reaplicamos "enviada" somente nos cabeçalhos que esta requisição marcou,
    // sem tocar em aprovação nem em cabeçalhos de outros setores.
    const idsRealmenteEnviados = folhasRealmenteEnviadas.map((f: any) => String(f.id));
    const { error: reafirmarErr } = await supabase
      .from("frequencias")
      .update({ status: "enviada", data_envio: now, enviada_por: userId, updated_by: userId } as never)
      .in("id", idsRealmenteEnviados)
      .in("status", [...STATUS_FOLHAS_PENDENTES_ENVIO])
      .select("id");
    if (reafirmarErr) throw new Error(reafirmarErr.message);

    if (!retificando) await sincronizarCabecalhoGeralSeSetoresConcluidos(
      supabase, cuId, data.unidade_id, "contratados", userId,
      perfil?.nome || "Usuário HSM", perfil?.codigo || "Indefinido",
    );

    return {
      ok: true,
      enviadas: updatedRows.length || profissionaisEnviados.size,
      setores: setoresMarcados.size,
      frequencias: folhasRealmenteEnviadas.length,
      consolidado: !setorSolicitado,
    };
  });
