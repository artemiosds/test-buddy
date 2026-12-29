import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { withBreaker } from "@/lib/circuit-breaker";
import { normalizarPerfil, temAcessoGlobal } from "@/lib/auth-helpers";

export type UserContext = {
  id: string;
  nome_completo: string | null;
  email: string | null;
  status: string;
  perfil_id: string | null;
  perfil_codigo: string | null;
  perfil_nome: string | null;
  secretaria_id: string | null;
  acesso_todas_unidades: boolean;
  acesso_todas_secretarias: boolean;
  is_master: boolean;
  perfil_admin_2fa_required: boolean;
  unidades: string[];
  cpf?: string | null;
  matricula?: string | null;
};

export function useCurrentUser() {
  return useQuery({
    queryKey: ["current-user-context"],
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    queryFn: async (): Promise<UserContext | null> => {
      return withBreaker(
        "rpc.get_my_user_context",
        async () => {
          const { data, error } = await supabase.rpc("get_my_user_context");
          if (error) throw error;

          const row = data as unknown as UserContext;
          if (!row) return null;

          const normalizedPerfil = normalizarPerfil(row.perfil_codigo);
          
          // Se row.is_master for null ou undefined, o normalizarPerfil serve de fallback
          const isMaster = !!row.is_master || normalizedPerfil === "MASTER" || normalizedPerfil === "ADMINISTRADOR_MASTER" || normalizedPerfil === "ADMIN_SMS";
          
          // Normaliza unidades para garantir que seja um array
          const unidades = Array.isArray(row.unidades) ? row.unidades : [];

          return {
            ...row,
            perfil_codigo: normalizedPerfil,
            is_master: isMaster,
            unidades
          };
        },
        { fallback: () => null },
      );
    },

  });
}

export function usePermissions() {
  const userQuery = useQuery({
    queryKey: ["supabase-user"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return data.user;
    },
    staleTime: 5 * 60_000,
  });

  const rpcFallbackQuery = useQuery({
    queryKey: ["my-permissions-fallback", userQuery.data?.id],
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc("get_my_permissions");
      if (error) throw error;
      return (data as unknown as string[]) ?? [];
    },
    enabled: !!userQuery.data && !Array.isArray(userQuery.data.app_metadata?.permissions),
    staleTime: 5 * 60_000,
  });

  const codes = useMemo(() => {
    if (!userQuery.data || userQuery.isError) return new Set<string>();
    const jwtPerms = userQuery.data?.app_metadata?.permissions;
    if (Array.isArray(jwtPerms)) {
      return new Set(jwtPerms as string[]);
    }
    if (Array.isArray(rpcFallbackQuery.data)) {
      return new Set(rpcFallbackQuery.data);
    }
    return new Set<string>();
  }, [userQuery.data, userQuery.isError, rpcFallbackQuery.data]);

  const has = (code: string) => codes.has(code);
  const hasAny = (list: string[]) => list.some((c) => codes.has(c));

  const needsRefresh = !!userQuery.data && !Array.isArray(userQuery.data.app_metadata?.permissions);

  return { 
    ...userQuery,
    isLoading: userQuery.isLoading || (needsRefresh && rpcFallbackQuery.isLoading),
    isError: userQuery.isError || (needsRefresh && rpcFallbackQuery.isError),
    isSuccess: userQuery.isSuccess && (!needsRefresh || rpcFallbackQuery.isSuccess),
    error: userQuery.error ?? (needsRefresh ? rpcFallbackQuery.error : null),
    isFallback: needsRefresh,
    codes, 
    has, 
    hasAny,
    refresh: async () => {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) throw error;
      return data;
    }
  };
}
