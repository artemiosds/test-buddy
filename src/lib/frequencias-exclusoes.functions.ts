import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ensureMaster, EVENTOS, emitEvento } from "./authz.server";
import {
  detalhesComExclusaoAdministrativa,
  detalhesComRestauracaoAdministrativa,
  ehExclusaoAdministrativa,
  lerMarcadorExclusaoContratado,
  podeAlterarExclusaoAdministrativa,
  serializarMarcadorExclusaoContratado,
} from "./frequencia-exclusoes";

const ListaSchema = z.object({
  competencia_id: z.string().uuid(),
  unidade_id: z.string().uuid().optional(),
});
const ExcluirSchema = z.object({
  competencia_id: z.string().uuid(),
  linha_id: z.string().uuid(),
  motivo: z.string().trim().min(5, "Informe um motivo com pelo menos 5 caracteres.").max(500),
});
const RestaurarSchema = z.object({
  competencia_id: z.string().uuid(),
  linha_id: z.string().uuid(),
});

async function obterLinhaEContexto(supabase: any, linhaId: string, competenciaId: string) {
  const { data: linha, error: linhaError } = await supabase.from("frequencia_profissional")
    .select("id,frequencia_id,profissional_id,status_linha,deleted_at,detalhes,updated_at")
    .eq("id", linhaId).maybeSingle();
  if (linhaError) throw new Error(linhaError.message);
  if (!linha) throw new Error("Lançamento não encontrado.");

  const { data: folha, error: folhaError } = await supabase.from("frequencias")
    .select("id,tipo,status,competencia_unidade_id,setor_id")
    .eq("id", linha.frequencia_id).is("deleted_at", null).maybeSingle();
  if (folhaError) throw new Error(folhaError.message);
  if (!folha || folha.tipo !== "efetivos") throw new Error("A rotina está disponível somente para linhas de Efetivos.");

  const { data: vinculo, error: vinculoError } = await supabase.from("competencia_unidades")
    .select("id,competencia_id,unidade_id")
    .eq("id", folha.competencia_unidade_id).is("deleted_at", null).maybeSingle();
  if (vinculoError) throw new Error(vinculoError.message);
  if (!vinculo || vinculo.competencia_id !== competenciaId) {
    throw new Error("O lançamento não pertence à competência selecionada.");
  }

  const { data: competencia, error: competenciaError } = await supabase.from("competencias")
    .select("id,status").eq("id", competenciaId).maybeSingle();
  if (competenciaError) throw new Error(competenciaError.message);
  if (!competencia) throw new Error("Competência não encontrada.");

  return { linha, folha, vinculo, competencia };
}

/** Lista exclusões lógicas marcadas como administrativas, somente para Master. */
export const listarExclusoesAdministrativasEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ListaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensureMaster(supabase, userId);

    const { data: competencia, error: competenciaError } = await supabase.from("competencias")
      .select("id,status").eq("id", data.competencia_id).maybeSingle();
    if (competenciaError) throw new Error(competenciaError.message);
    if (!competencia) throw new Error("Competência não encontrada.");

    let vinculosQuery = supabase.from("competencia_unidades")
      .select("id,unidade_id,unidades(nome)")
      .eq("competencia_id", data.competencia_id).is("deleted_at", null);
    if (data.unidade_id) vinculosQuery = vinculosQuery.eq("unidade_id", data.unidade_id);
    const { data: vinculos, error: vinculosError } = await vinculosQuery.limit(5001);
    if (vinculosError) throw new Error(vinculosError.message);
    if ((vinculos ?? []).length > 5000) {
      throw new Error("Selecione uma unidade para consultar as exclusões desta competência.");
    }

    const cuIds = (vinculos ?? []).map((row: any) => row.id as string);
    if (!cuIds.length) return { competencia_status: competencia.status, exclusoes: [] };

    const { data: folhas, error: folhasError } = await supabase.from("frequencias")
      .select("id,competencia_unidade_id,setor_id,status,setores(nome)")
      .eq("tipo", "efetivos").in("competencia_unidade_id", cuIds)
      .is("deleted_at", null).limit(5001);
    if (folhasError) throw new Error(folhasError.message);
    if ((folhas ?? []).length > 5000) {
      throw new Error("Há muitas folhas nesta competência. Selecione uma unidade para continuar.");
    }

    const folhaIds = (folhas ?? []).map((row: any) => row.id as string);
    if (!folhaIds.length) return { competencia_status: competencia.status, exclusoes: [] };

    const { data: linhas, error: linhasError } = await supabase.from("frequencia_profissional")
      .select("id,frequencia_id,profissional_id,deleted_at,detalhes,status_linha")
      .in("frequencia_id", folhaIds).not("deleted_at", "is", null)
      .contains("detalhes", { exclusao_administrativa_competencia: true })
      .order("deleted_at", { ascending: false }).limit(1000);
    if (linhasError) throw new Error(linhasError.message);

    const profissionalIds = [...new Set((linhas ?? []).map((row: any) => row.profissional_id as string))];
    const { data: pessoas, error: pessoasError } = profissionalIds.length
      ? await supabase.from("profissionais")
          .select("id,nome_completo,nome_social,matricula").in("id", profissionalIds)
      : { data: [], error: null };
    if (pessoasError) throw new Error(pessoasError.message);

    const pessoaPorId = new Map((pessoas ?? []).map((row: any) => [row.id, row]));
    const folhaPorId = new Map((folhas ?? []).map((row: any) => [row.id, row]));
    const vinculoPorId = new Map((vinculos ?? []).map((row: any) => [row.id, row]));

    return {
      competencia_status: competencia.status,
      exclusoes: (linhas ?? []).map((linha: any) => {
        const folha = folhaPorId.get(linha.frequencia_id) as any;
        const vinculo = folha ? vinculoPorId.get(folha.competencia_unidade_id) as any : null;
        const pessoa = pessoaPorId.get(linha.profissional_id) as any;
        const setor = Array.isArray(folha?.setores) ? folha.setores[0] : folha?.setores;
        const unidade = Array.isArray(vinculo?.unidades) ? vinculo.unidades[0] : vinculo?.unidades;
        const detalhes = linha.detalhes && typeof linha.detalhes === "object"
          ? linha.detalhes as Record<string, unknown> : {};
        return {
          id: linha.id,
          profissional_id: linha.profissional_id,
          nome: pessoa?.nome_social || pessoa?.nome_completo || "Profissional não localizado",
          matricula: pessoa?.matricula ?? null,
          unidade: unidade?.nome ?? "Unidade",
          setor: setor?.nome ?? "Folha Geral",
          motivo: typeof detalhes.motivo_exclusao === "string" ? detalhes.motivo_exclusao : null,
          excluido_em: linha.deleted_at,
          status_folha: folha?.status ?? "indisponível",
          pode_restaurar: !!folha && podeAlterarExclusaoAdministrativa(
            String(competencia.status), String(folha.status), linha.status_linha,
          ),
        };
      }),
    };
  });

/** Retira só esta linha da competência, preservando o cadastro e os demais meses. */
export const excluirLinhaAdministrativamenteEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ExcluirSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensureMaster(supabase, userId);
    const { linha, folha, vinculo, competencia } =
      await obterLinhaEContexto(supabase, data.linha_id, data.competencia_id);

    if (linha.deleted_at || ehExclusaoAdministrativa(linha.detalhes)) {
      throw new Error("O lançamento já foi removido ou não está disponível.");
    }
    if (!podeAlterarExclusaoAdministrativa(
      String(competencia.status), String(folha.status), linha.status_linha,
    )) {
      throw new Error("A competência ou a folha está encerrada, enviada, em análise ou aprovada. Reabra-a pela rotina oficial antes de alterar os profissionais.");
    }

    const agora = new Date().toISOString();
    const detalhes = detalhesComExclusaoAdministrativa(linha.detalhes, data.motivo, userId, agora);
    let excluirQuery = supabase.from("frequencia_profissional")
      .update({ deleted_at: agora, deleted_by: userId, updated_by: userId, detalhes } as never)
      .eq("id", linha.id).is("deleted_at", null);
    excluirQuery = linha.updated_at
      ? excluirQuery.eq("updated_at", linha.updated_at)
      : excluirQuery.is("updated_at", null);
    const { data: atualizada, error } = await excluirQuery.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!atualizada) throw new Error("O lançamento foi alterado por outra sessão. Atualize a folha e tente novamente.");

    await emitEvento(supabase, EVENTOS.FREQUENCIA_LINHA_EXCLUIDA, "frequencia_profissional", linha.id, {
      competencia_id: data.competencia_id,
      unidade_id: vinculo.unidade_id,
      frequencia_id: folha.id,
      profissional_id: linha.profissional_id,
      setor_id: folha.setor_id,
      motivo: data.motivo,
    });
    return { ok: true };
  });

/** Restaura a linha original e bloqueia duplicidade em folhas irmãs da mesma competência. */
export const restaurarLinhaAdministrativamenteEfetivos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => RestaurarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensureMaster(supabase, userId);
    const { linha, folha, vinculo, competencia } =
      await obterLinhaEContexto(supabase, data.linha_id, data.competencia_id);

    if (!linha.deleted_at || !ehExclusaoAdministrativa(linha.detalhes)) {
      throw new Error("A linha não está marcada como exclusão administrativa desta competência.");
    }
    if (!podeAlterarExclusaoAdministrativa(
      String(competencia.status), String(folha.status), linha.status_linha,
    )) {
      throw new Error("A competência ou a folha está encerrada, enviada, em análise ou aprovada. Reabra-a pela rotina oficial antes de restaurar o profissional.");
    }

    const { data: folhasIrmas, error: irmasError } = await supabase.from("frequencias")
      .select("id").eq("competencia_unidade_id", folha.competencia_unidade_id)
      .eq("tipo", "efetivos").is("deleted_at", null);
    if (irmasError) throw new Error(irmasError.message);
    const idsFolhas = (folhasIrmas ?? []).map((row: any) => row.id as string);

    const { data: ativas, error: ativasError } = await supabase.from("frequencia_profissional")
      .select("id").in("frequencia_id", idsFolhas)
      .eq("profissional_id", linha.profissional_id).is("deleted_at", null).limit(1);
    if (ativasError) throw new Error(ativasError.message);
    if ((ativas ?? []).length) {
      throw new Error("O profissional já possui um lançamento ativo nesta competência. A restauração foi bloqueada para evitar duplicidade.");
    }

    const agora = new Date().toISOString();
    const detalhes = detalhesComRestauracaoAdministrativa(linha.detalhes, userId, agora);
    let restaurarQuery = supabase.from("frequencia_profissional")
      .update({ deleted_at: null, deleted_by: null, updated_by: userId, detalhes } as never)
      .eq("id", linha.id).not("deleted_at", "is", null);
    restaurarQuery = linha.updated_at
      ? restaurarQuery.eq("updated_at", linha.updated_at)
      : restaurarQuery.is("updated_at", null);
    const { data: restaurada, error } = await restaurarQuery.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!restaurada) throw new Error("A linha foi alterada por outra sessão. Atualize a lista e tente novamente.");

    await emitEvento(supabase, EVENTOS.FREQUENCIA_LINHA_RESTAURADA, "frequencia_profissional", linha.id, {
      competencia_id: data.competencia_id,
      unidade_id: vinculo.unidade_id,
      frequencia_id: folha.id,
      profissional_id: linha.profissional_id,
      setor_id: folha.setor_id,
    });
    return { ok: true };
  });

const ListaContratadosSchema = z.object({
  competencia_id: z.string().uuid(),
  unidade_id: z.string().uuid().optional(),
});
const ExcluirContratadoSchema = z.object({
  competencia_id: z.string().uuid(),
  linha_id: z.string().uuid(),
  motivo: z.string().trim().min(5, "Informe um motivo com pelo menos 5 caracteres.").max(500),
});
const RestaurarContratadoSchema = z.object({
  competencia_id: z.string().uuid(),
  linha_id: z.string().uuid(),
});

async function obterLinhaContratadoEContexto(supabase: any, linhaId: string, competenciaId: string) {
  const { data: linha, error: linhaError } = await supabase.from("frequencias_contratados")
    .select("id,profissional_id,competencia_id,unidade_id,status,deleted_at,updated_at,justificativa_devolucao")
    .eq("id", linhaId).maybeSingle();
  if (linhaError) throw new Error(linhaError.message);
  if (!linha) throw new Error("Lançamento não encontrado.");
  if (linha.competencia_id !== competenciaId) {
    throw new Error("O lançamento não pertence à competência selecionada.");
  }

  const { data: competencia, error: competenciaError } = await supabase.from("competencias")
    .select("id,status").eq("id", competenciaId).maybeSingle();
  if (competenciaError) throw new Error(competenciaError.message);
  if (!competencia) throw new Error("Competência não encontrada.");

  const { data: vinculo, error: vinculoError } = await supabase.from("competencia_unidades")
    .select("id,unidade_id").eq("competencia_id", competenciaId)
    .eq("unidade_id", linha.unidade_id).is("deleted_at", null).maybeSingle();
  if (vinculoError) throw new Error(vinculoError.message);
  if (!vinculo) throw new Error("A unidade do lançamento não está vinculada à competência.");

  const { data: profissional, error: profissionalError } = await supabase.from("profissionais")
    .select("id,setor_id").eq("id", linha.profissional_id).maybeSingle();
  if (profissionalError) throw new Error(profissionalError.message);
  if (!profissional) throw new Error("O profissional vinculado ao lançamento não foi localizado. A operação foi bloqueada.");

  const folhaBase = supabase.from("frequencias").select("id,status,setor_id")
    .eq("competencia_unidade_id", vinculo.id).eq("tipo", "contratados").is("deleted_at", null);
  const { data: folha, error: folhaError } = profissional?.setor_id
    ? await folhaBase.eq("setor_id", profissional.setor_id).maybeSingle()
    : await folhaBase.is("setor_id", null).maybeSingle();
  if (folhaError) throw new Error(folhaError.message);

  return { linha, competencia, vinculo, profissional, folha };
}

/** Lista retiradas administrativas de Contratados na competência/unidade. */
export const listarExclusoesAdministrativasContratados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ListaContratadosSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensureMaster(supabase, userId);

    const { data: competencia, error: competenciaError } = await supabase.from("competencias")
      .select("id,status").eq("id", data.competencia_id).maybeSingle();
    if (competenciaError) throw new Error(competenciaError.message);
    if (!competencia) throw new Error("Competência não encontrada.");

    let vinculosQuery = supabase.from("competencia_unidades")
      .select("id,unidade_id,unidades(nome)")
      .eq("competencia_id", data.competencia_id).is("deleted_at", null);
    if (data.unidade_id) vinculosQuery = vinculosQuery.eq("unidade_id", data.unidade_id);
    const { data: vinculos, error: vinculosError } = await vinculosQuery.limit(5001);
    if (vinculosError) throw new Error(vinculosError.message);
    if ((vinculos ?? []).length > 5000) {
      throw new Error("Selecione uma unidade para consultar as exclusões desta competência.");
    }

    const cuIds = (vinculos ?? []).map((row: any) => row.id as string);
    if (!cuIds.length) return { competencia_status: competencia.status, exclusoes: [] };

    const { data: cabecalhos, error: cabecalhosError } = await supabase.from("frequencias")
      .select("id,status,setor_id,competencia_unidade_id")
      .eq("tipo", "contratados").in("competencia_unidade_id", cuIds)
      .is("deleted_at", null);
    if (cabecalhosError) throw new Error(cabecalhosError.message);

    const statusPorCuSetor = new Map<string, string>();
    for (const cabecalho of cabecalhos ?? []) {
      statusPorCuSetor.set(`${cabecalho.competencia_unidade_id}:${cabecalho.setor_id ?? ""}`, String(cabecalho.status ?? "indisponivel"));
    }

    let linhasQuery = supabase.from("frequencias_contratados")
      .select("id,profissional_id,unidade_id,status,deleted_at,justificativa_devolucao")
      .eq("competencia_id", data.competencia_id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false });
    if (data.unidade_id) linhasQuery = linhasQuery.eq("unidade_id", data.unidade_id);
    const { data: linhas, error: linhasError } = await linhasQuery.limit(1000);
    if (linhasError) throw new Error(linhasError.message);

    const administrativas = (linhas ?? []).flatMap((linha: any) => {
      const marcador = lerMarcadorExclusaoContratado(linha.justificativa_devolucao);
      return marcador ? [{ linha, marcador }] : [];
    });
    if (!administrativas.length) return { competencia_status: competencia.status, exclusoes: [] };

    const profissionalIds = [...new Set(administrativas.map(({ linha }) => linha.profissional_id as string))];
    const { data: pessoas, error: pessoasError } = await supabase.from("profissionais")
      .select("id,nome_completo,nome_social,matricula,setor_id,setores(nome)")
      .in("id", profissionalIds);
    if (pessoasError) throw new Error(pessoasError.message);

    const pessoaPorId = new Map((pessoas ?? []).map((row: any) => [row.id, row]));
    const vinculoPorUnidade = new Map((vinculos ?? []).map((row: any) => [row.unidade_id, row]));

    return {
      competencia_status: competencia.status,
      exclusoes: administrativas.map(({ linha, marcador }) => {
        const pessoa = pessoaPorId.get(linha.profissional_id) as any;
        const vinculo = vinculoPorUnidade.get(linha.unidade_id) as any;
        const unidade = Array.isArray(vinculo?.unidades) ? vinculo.unidades[0] : vinculo?.unidades;
        const setor = Array.isArray(pessoa?.setores) ? pessoa.setores[0] : pessoa?.setores;
        const statusFolha =
          statusPorCuSetor.get(`${vinculo?.id}:${pessoa?.setor_id ?? ""}`) ??
          "indisponivel";
        return {
          id: linha.id,
          profissional_id: linha.profissional_id,
          nome: pessoa?.nome_social || pessoa?.nome_completo || "Profissional não localizado",
          matricula: pessoa?.matricula ?? null,
          unidade: unidade?.nome ?? "Unidade",
          setor: setor?.nome ?? "Folha Geral",
          motivo: marcador.motivo_exclusao || null,
          excluido_em: linha.deleted_at,
          status_folha: statusFolha,
          pode_restaurar: podeAlterarExclusaoAdministrativa(
            String(competencia.status), statusFolha, linha.status,
          ),
        };
      }),
    };
  });

/** Retira uma linha de Contratados somente desta competência. */
export const excluirLinhaAdministrativamenteContratados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ExcluirContratadoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensureMaster(supabase, userId);
    const { linha, competencia, vinculo, folha } =
      await obterLinhaContratadoEContexto(supabase, data.linha_id, data.competencia_id);
    if (!folha) {
      throw new Error("Não foi possível confirmar o cabeçalho da folha de Contratados deste setor. Atualize a competência e tente novamente; nenhum lançamento foi alterado.");
    }

    if (linha.deleted_at || lerMarcadorExclusaoContratado(linha.justificativa_devolucao)) {
      throw new Error("O lançamento já foi removido ou não está disponível.");
    }
    if (!podeAlterarExclusaoAdministrativa(
      String(competencia.status), String(folha.status), linha.status,
    )) {
      throw new Error("A competência ou a folha está encerrada, enviada, em análise ou aprovada. Reabra-a pela rotina oficial antes de alterar os profissionais.");
    }

    const agora = new Date().toISOString();
    const justificativa = serializarMarcadorExclusaoContratado(
      data.motivo, linha.justificativa_devolucao ?? null, userId, agora,
    );
    let excluirQuery = supabase.from("frequencias_contratados")
      .update({
        deleted_at: agora, deleted_by: userId, updated_by: userId,
        justificativa_devolucao: justificativa,
      } as never)
      .eq("id", linha.id).is("deleted_at", null);
    excluirQuery = linha.updated_at
      ? excluirQuery.eq("updated_at", linha.updated_at)
      : excluirQuery.is("updated_at", null);
    const { data: atualizada, error } = await excluirQuery.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!atualizada) throw new Error("O lançamento foi alterado por outra sessão. Atualize a folha e tente novamente.");

    await emitEvento(supabase, EVENTOS.FREQUENCIA_LINHA_EXCLUIDA, "frequencia_contratados", linha.id, {
      competencia_id: data.competencia_id,
      unidade_id: vinculo.unidade_id,
      frequencia_id: folha.id,
      profissional_id: linha.profissional_id,
      setor_id: folha.setor_id,
      folha: "contratados",
      motivo: data.motivo,
    });
    return { ok: true };
  });

/** Restaura a linha de Contratados e devolve a justificativa original. */
export const restaurarLinhaAdministrativamenteContratados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => RestaurarContratadoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await ensureMaster(supabase, userId);
    const { linha, competencia, vinculo, folha } =
      await obterLinhaContratadoEContexto(supabase, data.linha_id, data.competencia_id);
    if (!folha) {
      throw new Error("Não foi possível confirmar o cabeçalho da folha de Contratados deste setor. Atualize a competência e tente novamente; nenhum lançamento foi restaurado.");
    }

    const marcador = lerMarcadorExclusaoContratado(linha.justificativa_devolucao);
    if (!linha.deleted_at || !marcador) {
      throw new Error("A linha não está marcada como exclusão administrativa desta competência.");
    }
    if (!podeAlterarExclusaoAdministrativa(
      String(competencia.status), String(folha.status), linha.status,
    )) {
      throw new Error("A competência ou a folha está encerrada, enviada, em análise ou aprovada. Reabra-a pela rotina oficial antes de restaurar o profissional.");
    }

    const { data: ativas, error: ativasError } = await supabase.from("frequencias_contratados")
      .select("id").eq("competencia_id", data.competencia_id)
      .eq("unidade_id", linha.unidade_id).eq("profissional_id", linha.profissional_id)
      .is("deleted_at", null).limit(1);
    if (ativasError) throw new Error(ativasError.message);
    if ((ativas ?? []).length) {
      throw new Error("O profissional já possui um lançamento ativo nesta competência. A restauração foi bloqueada para evitar duplicidade.");
    }

    const agora = new Date().toISOString();
    let restaurarQuery = supabase.from("frequencias_contratados")
      .update({
        deleted_at: null, deleted_by: null, updated_by: userId,
        justificativa_devolucao: marcador.justificativa_original,
      } as never)
      .eq("id", linha.id).not("deleted_at", "is", null);
    restaurarQuery = linha.updated_at
      ? restaurarQuery.eq("updated_at", linha.updated_at)
      : restaurarQuery.is("updated_at", null);
    const { data: restaurada, error } = await restaurarQuery.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!restaurada) throw new Error("A linha foi alterada por outra sessão. Atualize a lista e tente novamente.");

    await emitEvento(supabase, EVENTOS.FREQUENCIA_LINHA_RESTAURADA, "frequencia_contratados", linha.id, {
      competencia_id: data.competencia_id,
      unidade_id: vinculo.unidade_id,
      frequencia_id: folha.id,
      profissional_id: linha.profissional_id,
      setor_id: folha.setor_id,
      folha: "contratados",
      motivo_original: marcador.motivo_exclusao || null,
      restauracao_em: agora,
    });
    return { ok: true };
  });
