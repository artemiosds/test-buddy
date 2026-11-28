import { folhaFinal, MSG_FOLHA_FINAL } from "./folha-protecao-operacional";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACOES, ensurePermission } from "./authz.server";

const Schema = z.object({
  competencia_id: z.string().uuid(),
  unidade_id: z.string().uuid(),
  profissional_id: z.string().uuid(),
  folha: z.enum(["efetivos", "contratados"]),
});

/**
 * Garante que exista a LINHA da folha (efetivos ou contratados) para
 * (competência, unidade, profissional) e devolve o seu id.
 *
 * Usada para permitir o anexo individual de documentos numa linha que o
 * usuário ainda não salvou — a linha é criada em rascunho com zeros.
 */
export const garantirLinhaFolha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof Schema>) => Schema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    // Usamos supabaseAdmin para garantir a criação da linha mesmo se o RLS do usuário estiver restritivo,
    // já que o controle de permissão é feito explicitamente via ensurePermission acima.
    const { supabaseAdmin: supabase } = await import("@/integrations/supabase/client.server");
    
    await ensurePermission(supabase, userId, ACOES.FREQUENCIA_EDITAR);

    const { data: comp, error: cErr } = await supabase
      .from("competencias")
      .select("id, status")
      .eq("id", data.competencia_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!comp) throw new Error("Competência não encontrada.");
    const st = (comp as any).status;
    if (st === "encerrada" || st === "arquivada") {
      throw new Error("Competência encerrada — folha em modo somente leitura.");
    }

    try {
      if (data.folha === "contratados") {
        // Já existe? devolve o id sem sobrescrever os valores digitados.
        const { data: existente, error: exErr } = await supabase
          .from("frequencias_contratados")
          .select("id")
          .eq("competencia_id", data.competencia_id)
          .eq("unidade_id", data.unidade_id)
          .eq("profissional_id", data.profissional_id)
          .maybeSingle();
        if (exErr) throw new Error(exErr.message);
        if (existente) return { id: (existente as any).id as string };

        // A criação para anexos não pode reabrir uma folha finalizada.
        const { data: cuAtual, error: cuAtualErr } = await supabase.from("competencia_unidades")
          .select("id").eq("competencia_id", data.competencia_id).eq("unidade_id", data.unidade_id)
          .is("deleted_at", null).maybeSingle();
        if (cuAtualErr) throw new Error(cuAtualErr.message);
        if (cuAtual) {
          const { data: prof, error: profErr } = await supabase.from("profissionais")
            .select("setor_id, unidade_id").eq("id", data.profissional_id).maybeSingle();
          if (profErr) throw new Error(profErr.message);
          const { data: cabecalhos, error: cabErr } = await supabase.from("frequencias")
            .select("status, setor_id").eq("competencia_unidade_id", cuAtual.id)
            .eq("tipo", "contratados").is("deleted_at", null);
          if (cabErr) throw new Error(cabErr.message);
          if ((cabecalhos ?? []).some(f => folhaFinal(f.status) && (!f.setor_id || (prof?.unidade_id === data.unidade_id && f.setor_id === prof.setor_id)))) throw new Error(MSG_FOLHA_FINAL);
        }
        // Em uma corrida de criação, nunca substitui a linha existente por zeros.
        const { data: upserted, error: uErr } = await (supabase.from("frequencias_contratados") as any)
          .upsert({
            competencia_id: data.competencia_id,
            unidade_id: data.unidade_id,
            profissional_id: data.profissional_id,
            status: "rascunho",
            dias_trabalhados: "0",
            dias_falta: "0",
            atestado: "0",
            he_50: "0",
            he_100: "0",
            adn: "0",
            plantoes: "0",
            sobreaviso: "0",
            incentivo: "0",
            created_by: userId,
            deleted_at: null // Garante que estamos lidando com registros ativos no contexto da constraint
          }, { 
            onConflict: "competencia_id, unidade_id, profissional_id",
            ignoreDuplicates: true // A linha concorrente deve permanecer intacta.
          })
          .select("id")
          .maybeSingle();

        if (uErr) throw new Error("Erro ao garantir linha de contratado: " + uErr.message);
        if (upserted?.id) return { id: upserted.id as string };
        const { data: concorrente, error: concErr } = await supabase.from("frequencias_contratados")
          .select("id").eq("competencia_id", data.competencia_id).eq("unidade_id", data.unidade_id)
          .eq("profissional_id", data.profissional_id).is("deleted_at", null).maybeSingle();
        if (concErr || !concorrente) throw new Error("A linha mudou durante a operação. Atualize a página.");
        return { id: concorrente.id };
      }

      // ---- efetivos: competencia_unidades → frequencias → frequencia_profissional
      let { data: cu, error: cuErr } = await supabase
        .from("competencia_unidades")
        .select("id")
        .eq("competencia_id", data.competencia_id)
        .eq("unidade_id", data.unidade_id)
        .is("deleted_at", null)
        .maybeSingle();
      if (cuErr) throw new Error(cuErr.message);
      if (!cu) {
        const { data: ins, error } = await supabase
          .from("competencia_unidades")
          .insert({
            competencia_id: data.competencia_id,
            unidade_id: data.unidade_id,
            status: "nao_iniciada",
            created_by: userId,
          } as never)
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        cu = ins as any;
      }

      let { data: freq, error: fErr } = await supabase
        .from("frequencias")
        .select("id")
        .eq("competencia_unidade_id", (cu as any).id)
        .eq("tipo", "efetivos")
        .is("deleted_at", null)
        .maybeSingle();
      if (fErr) throw new Error(fErr.message);
      if (!freq) {
        const { data: ins, error } = await supabase
          .from("frequencias")
          .insert({
            competencia_unidade_id: (cu as any).id,
            tipo: "efetivos",
            status: "rascunho",
            created_by: userId,
          } as never)
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        freq = ins as any;
      }

      const { data: existenteEf, error: exEfErr } = await supabase
        .from("frequencia_profissional")
        .select("id")
        .eq("frequencia_id", (freq as any).id)
        .eq("profissional_id", data.profissional_id)
        .maybeSingle();
      if (exEfErr) throw new Error(exEfErr.message);
      if (existenteEf) return { id: (existenteEf as any).id as string };

      // Reconsulta o cabeçalho antes de criar uma linha nova.
      const { data: cabAtual, error: cabAtualErr } = await supabase.from("frequencias")
        .select("status").eq("id", (freq as any).id).is("deleted_at", null).maybeSingle();
      if (cabAtualErr || !cabAtual) throw new Error("Não foi possível confirmar a situação atual da folha.");
      if (folhaFinal(cabAtual.status)) throw new Error(MSG_FOLHA_FINAL);
      // Em uma corrida de criação, nunca substitui a linha existente por zeros.
      const { data: upserted, error: uErr } = await (supabase.from("frequencia_profissional") as any)
        .upsert({
          frequencia_id: (freq as any).id,
          profissional_id: data.profissional_id,
          dias_trabalhados: "0",
          faltas_justificadas: "0",
          faltas_injustificadas: "0",
          ferias: "0",
          licencas: "0",
          afastamentos: "0",
          horas_extras: "0",
          adicional_noturno: "0",
          plantoes_extras: "0",
          atestado: "0",
          he_50: "0",
          he_100: "0",
          sobreaviso: "0",
          incentivo: "0",
          licenca_premio: "0",
          ferias_terco: "0",
          ferias_integral: "0",
          sal_sub_h: "0",
          created_by: userId,
          deleted_at: null
        }, { 
          onConflict: "frequencia_id, profissional_id",
          ignoreDuplicates: true
        })
        .select("id")
        .maybeSingle();

      if (uErr) throw new Error("Erro ao garantir linha de efetivo: " + uErr.message);
      if (upserted?.id) return { id: upserted.id as string };
      const { data: concorrente, error: concErr } = await supabase.from("frequencia_profissional")
        .select("id").eq("frequencia_id", (freq as any).id).eq("profissional_id", data.profissional_id)
        .is("deleted_at", null).maybeSingle();
      if (concErr || !concorrente) throw new Error("A linha mudou durante a operação. Atualize a página.");
      return { id: concorrente.id };
    } catch (err: any) {
      console.error("[garantirLinhaFolha] Erro crítico:", err);
      // Retornamos um objeto de erro em vez de lançar exceção para evitar tela branca no React
      return { 
        success: false, 
        error: "Falha ao gerar linha de folha: " + (err.message || "Erro desconhecido"),
        id: null 
      } as any;
    }
  });
