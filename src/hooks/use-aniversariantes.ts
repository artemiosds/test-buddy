import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { calcularAniversariantes, podeConsultarAniversariantes, type PessoaAniv } from "@/lib/aniversariantes";

/** Aniversariantes ativos no escopo do usuário (diretor: suas unidades; global: rede, ou unidade escolhida). */
export function useAniversariantes(unidadeFiltro?: string | null) {
  const { isGlobal, unidadesPermitidas, isResolved } = useUnitScope();
  const ids = isGlobal ? (unidadeFiltro ? [unidadeFiltro] : null) : unidadesPermitidas;
  // Perfis globais não precisam de unidade selecionada para ver os aniversários.
  const enabled = podeConsultarAniversariantes(isGlobal, isResolved, unidadesPermitidas);
  const [hojeLocal, setHojeLocal] = useState(() => new Date());
  const diaLocal = `${hojeLocal.getFullYear()}-${hojeLocal.getMonth() + 1}-${hojeLocal.getDate()}`;

  // Recalcula o aniversário na virada do dia, inclusive se a aba ficou aberta.
  // O polling evita depender de temporizadores de longa duração pausados pelo navegador.
  useEffect(() => {
    const atualizarDia = () => {
      const agora = new Date();
      setHojeLocal(anterior =>
        anterior.getFullYear() === agora.getFullYear() &&
        anterior.getMonth() === agora.getMonth() &&
        anterior.getDate() === agora.getDate()
          ? anterior : agora
      );
    };
    const interval = window.setInterval(atualizarDia, 60_000);
    window.addEventListener("focus", atualizarDia);
    document.addEventListener("visibilitychange", atualizarDia);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", atualizarDia);
      document.removeEventListener("visibilitychange", atualizarDia);
    };
  }, []);

  const q = useQuery({
    queryKey: ["aniversariantes", isGlobal, ids],
    enabled,
    staleTime: 10 * 60 * 1000,
    refetchInterval: 10 * 60 * 1000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<PessoaAniv[]> => {
      let query = supabase
        .from("profissionais")
        .select("id, nome_completo, nome_social, data_nascimento, unidade_id, cargo:cargo_id(nome), setor:setor_id(nome), unidade:unidade_id(nome, sigla)")
        .eq("status", "ativo")
        .is("deleted_at", null)
        .not("data_nascimento", "is", null)
        .limit(5000);
      if (ids) query = query.in("unidade_id", ids);
      const { data, error } = await query;
      if (error) throw error;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ((data ?? []) as any[]).map((p) => ({
        id: p.id,
        nome: p.nome_social || p.nome_completo,
        data_nascimento: p.data_nascimento,
        cargo: p.cargo?.nome ?? null,
        setor: p.setor?.nome ?? null,
        unidade: p.unidade?.sigla || p.unidade?.nome || null,
      }));
    },
  });

  const calc = useMemo(() => calcularAniversariantes(q.data ?? [], hojeLocal), [q.data, diaLocal]);
  return { ...calc, isLoading: q.isLoading, error: q.error, isEnabled: enabled };
}
