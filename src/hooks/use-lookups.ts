import { useQuery, queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { aplicarEscopoUnidades, type EscopoUnidades } from "@/lib/escopo-unidades";
import { caixaAlta } from "@/lib/caixa-alta";

/**
 * Hooks de lookup — listas curtas e estáveis usadas em filtros e selects.
 * Fonte única de verdade para as consultas simples de cadastros.
 *
 * Convenções:
 *  - `staleTime: 5 min` (FIVE_MIN), reduzindo pressão no banco.
 *  - Retornam apenas colunas mínimas (id/nome/sigla/…) para bundle enxuto.
 *  - `select` sempre exclui `deleted_at` quando a coluna existe.
 */

const FIVE_MIN = 5 * 60_000;

export type LookupOption = { id: string; nome: string; sigla?: string | null };

// ---------- Unidades ----------

export type UnidadeLookup = { id: string; nome: string; sigla: string | null };

export type UnidadesLookupOpts = {
  ativasOnly?: boolean;
  /** Legado: lista de IDs permitidos. Prefira `escopo` (tipado). */
  unidadesPermitidas?: string[];
  isMaster?: boolean;
  /**
   * Escopo tipado GLOBAL | UNIDADES | NENHUMA. Quando informado, manda:
   * NENHUMA retorna lista vazia sem consultar — nunca "todas".
   */
  escopo?: EscopoUnidades;
};

export const unidadesLookupOptions = (opts?: UnidadesLookupOpts) =>
  queryOptions({
    queryKey: ["lookup", "unidades", {
      ativas: !!opts?.ativasOnly,
      permitidas: opts?.unidadesPermitidas,
      isMaster: !!opts?.isMaster,
      escopo: opts?.escopo ?? null,
    }],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      if (opts?.escopo?.tipo === "NENHUMA") return [] as UnidadeLookup[];
      let q = supabase
        .from("unidades")
        .select("id, nome, sigla")
        .is("deleted_at", null)
        .order("nome");

      if (opts?.escopo) {
        q = aplicarEscopoUnidades(q, "id", opts.escopo);
      } else if (!opts?.isMaster && opts?.unidadesPermitidas && opts.unidadesPermitidas.length > 0) {
        // Legado sem escopo tipado: só filtra com lista explícita.
        q = q.in("id", opts.unidadesPermitidas);
      }

      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as UnidadeLookup[]).map((u) => ({ ...u, nome: caixaAlta(u.nome) }));
    },
  });

export function useUnidadesLookup(opts?: UnidadesLookupOpts) {
  return useQuery(unidadesLookupOptions(opts));
}

// ---------- Setores ----------

export type SetorLookup = { id: string; nome: string; unidade_id: string | null };

export function useSetoresLookup(opts?: { unidadeId?: string | null; isMaster?: boolean }) {
  return useQuery({
    queryKey: ["lookup", "setores", opts?.unidadeId ?? null, !!opts?.isMaster],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      let q = supabase
        .from("setores")
        .select("id, nome, unidade_id")
        .is("deleted_at", null)
        .order("nome");

      if (!opts?.isMaster && opts?.unidadeId) {
        q = q.eq("unidade_id", opts.unidadeId);
      }

      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as SetorLookup[]).map((x) => ({ ...x, nome: caixaAlta(x.nome) }));
    },
  });
}

// ---------- Cargos / Funções / Vínculos ----------

export function useCargosLookup() {
  return useQuery({
    queryKey: ["lookup", "cargos"],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cargos")
        .select("id, nome")
        .is("deleted_at", null)
        .order("nome");
      if (error) throw error;
      return ((data ?? []) as LookupOption[]).map((x) => ({ ...x, nome: caixaAlta(x.nome) }));
    },
  });
}

export function useFuncoesLookup() {
  return useQuery({
    queryKey: ["lookup", "funcoes"],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("funcoes")
        .select("id, nome")
        .is("deleted_at", null)
        .order("nome");
      if (error) throw error;
      return ((data ?? []) as LookupOption[]).map((x) => ({ ...x, nome: caixaAlta(x.nome) }));
    },
  });
}

export function useVinculosLookup() {
  return useQuery({
    queryKey: ["lookup", "vinculos"],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vinculos")
        .select("id, nome")
        .is("deleted_at", null)
        .order("nome");
      if (error) throw error;
      return ((data ?? []) as LookupOption[]).map((x) => ({ ...x, nome: caixaAlta(x.nome) }));
    },
  });
}

// ---------- Competências ----------

export type CompetenciaLookup = {
  id: string;
  mes: number;
  ano: number;
  status: string | null;
};

export function useCompetenciasLookup(opts?: { status?: string | null }) {
  return useQuery({
    queryKey: ["lookup", "competencias", opts?.status ?? null],
    staleTime: 60_000,
    queryFn: async () => {
      let q = supabase
        .from("competencias")
        .select("id, mes, ano, status")
        .is("deleted_at", null)
        .order("ano", { ascending: false })
        .order("mes", { ascending: false });
      if (opts?.status) q = q.eq("status", opts.status as never);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as CompetenciaLookup[];
    },
  });
}

// ---------- Tipos de unidade ----------

export function useTiposUnidadeLookup() {
  return useQuery({
    queryKey: ["lookup", "tipos-unidade"],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tipos_unidade")
        .select("id, nome")
        .is("deleted_at", null)
        .order("nome");
      if (error) throw error;
      return ((data ?? []) as LookupOption[]).map((x) => ({ ...x, nome: caixaAlta(x.nome) }));
    },
  });
}

// ---------- Profissionais (lookup enxuto) ----------

export type ProfissionalLookup = {
  id: string;
  nome_completo: string;
  cpf: string | null;
  matricula: string | null;
};

export function useProfissionaisLookup(opts?: { unidadeId?: string | null; limit?: number }) {
  return useQuery({
    queryKey: ["lookup", "profissionais", opts?.unidadeId ?? null, opts?.limit ?? 500],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      let q = supabase
        .from("profissionais")
        .select("id, nome_completo, cpf, matricula")
        .order("nome_completo")
        .limit(opts?.limit ?? 500);
      if (opts?.unidadeId) q = q.eq("unidade_id", opts.unidadeId);
      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as ProfissionalLookup[]).map((x) => ({ ...x, nome_completo: caixaAlta(x.nome_completo) }));
    },
  });
}

// ---------- Usuários (lookup enxuto) ----------

export type UsuarioLookup = { id: string; nome_completo: string; email: string };

export function useUsuariosLookup() {
  return useQuery({
    queryKey: ["lookup", "usuarios"],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("usuarios")
        .select("id, nome_completo, email")
        .is("deleted_at", null)
        .order("nome_completo");
      if (error) throw error;
      return (data ?? []) as UsuarioLookup[];
    },
  });
}

// ---------- Feriados / Calendário institucional ----------

export type FeriadoLookup = {
  id: string;
  data: string;
  descricao: string | null;
  tipo: string | null;
};

export function useFeriadosLookup(opts?: { ano?: number }) {
  return useQuery({
    queryKey: ["lookup", "feriados", opts?.ano ?? null],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      let q = supabase
        .from("calendario_institucional")
        .select("id, data, descricao, tipo")
        .order("data");
      if (opts?.ano) {
        q = q.gte("data", `${opts.ano}-01-01`).lte("data", `${opts.ano}-12-31`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as FeriadoLookup[];
    },
  });
}

// ---------- Assinaturas institucionais ----------

export type AssinaturaLookup = {
  id: string;
  titular_cargo: string | null;
  titular_nome: string;
  unidade_id: string | null;
  ativa: boolean;
};

export function useAssinaturasLookup(opts?: { unidadeId?: string | null; ativasOnly?: boolean }) {
  return useQuery({
    queryKey: ["lookup", "assinaturas", opts?.unidadeId ?? null, !!opts?.ativasOnly],
    staleTime: FIVE_MIN,
    queryFn: async () => {
      let q = supabase
        .from("assinaturas_institucionais")
        .select("id, titular_cargo, titular_nome, unidade_id, ativa")
        .is("deleted_at", null)
        .order("titular_nome");
      if (opts?.unidadeId) q = q.eq("unidade_id", opts.unidadeId);
      if (opts?.ativasOnly) q = q.eq("ativa", true);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as AssinaturaLookup[];
    },
  });
}
