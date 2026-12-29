import { useCurrentUser } from "./use-permissions";
import { isDiretorUnidade } from "@/lib/auth-helpers";
import { resolverEscopoUnidades, type EscopoUnidades } from "@/lib/escopo-unidades";
import { useMemo, useEffect, useSyncExternalStore, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Store global (fora do React) para a unidade ativa.
 * Necessário porque múltiplos componentes usam useUnitScope simultaneamente
 * e todos precisam compartilhar a MESMA unidade selecionada.
 */
const STORAGE_KEY = "hsm.unidade-ativa";
let currentUnitId: string | null = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  try {
    currentUnitId = window.localStorage.getItem(STORAGE_KEY) || null;
  } catch {
    currentUnitId = null;
  }
}

function setGlobalUnitId(id: string | null) {
  if (currentUnitId === id) return;
  currentUnitId = id;
  if (typeof window !== "undefined") {
    try {
      if (id) window.localStorage.setItem(STORAGE_KEY, id);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return currentUnitId;
}

function getServerSnapshot(): string | null {
  return null;
}

/**
 * Hook central de escopo de unidade.
 * Fonte da verdade: array `unidades` retornado por get_my_user_context().
 */
export function useUnitScope() {
  const { data: user, isLoading: isUserLoading } = useCurrentUser();

  // IDs autorizados vêm SEMPRE do contexto do usuário (RPC).
  const contextUnitIds = useMemo(
    () => (Array.isArray(user?.unidades) ? user!.unidades.filter(Boolean) : []),
    [user],
  );

  // Escopo tipado único: GLOBAL | UNIDADES | NENHUMA (ver escopo-unidades).
  // GESTOR sem vínculo é GLOBAL (amplo); vínculo do MASTER restringe;
  // sem vínculo e sem acesso amplo é NENHUMA — nunca "todas".
  const escopo: EscopoUnidades = useMemo(
    () => resolverEscopoUnidades(user ?? null),
    [user],
  );
  const isGlobal = escopo.tipo === "GLOBAL";

  // Nomes das unidades (apenas para exibição). Nunca bloqueia a seleção.
  // NENHUMA não consulta: lista vazia é o significado, não "todas".
  const { data: unidadesRows = [], isLoading: isLookupLoading } = useQuery({
    queryKey: ["lookup-unidades-scope", user?.id, escopo.tipo, contextUnitIds.join(",")],
    queryFn: async () => {
      let q = supabase
        .from("unidades")
        .select("id, nome, sigla")
        .is("deleted_at", null)
        .order("nome");
      if (escopo.tipo === "UNIDADES") {
        q = q.in("id", escopo.unidadeIds);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id && escopo.tipo !== "NENHUMA",
    staleTime: 5 * 60_000,
  });

  const selectedUnitId = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setSelectedUnitId = useCallback((id: string | null) => setGlobalUnitId(id), []);

  const isMaster = !!user?.is_master;

  // Lista efetiva: linhas do banco quando disponíveis, senão placeholders a partir dos IDs do contexto.
  const unidadesList = useMemo(() => {
    if (escopo.tipo === "NENHUMA") return [];
    if (unidadesRows.length > 0) return unidadesRows;
    if (escopo.tipo === "UNIDADES") {
      return escopo.unidadeIds.map((id) => ({ id, nome: "Unidade vinculada", sigla: null as string | null }));
    }
    return [];
  }, [unidadesRows, escopo]);

  // IDs permitidos: GLOBAL = todas as carregadas; UNIDADES = vinculadas;
  // NENHUMA = [] (zero). Lista vazia nunca significa "todas" fora do GLOBAL.
  const allowedIds = useMemo(() => {
    if (escopo.tipo === "GLOBAL") return unidadesList.map((u) => u.id);
    if (escopo.tipo === "UNIDADES") return escopo.unidadeIds;
    return [];
  }, [escopo, unidadesList]);

  // AUTO-SELEÇÃO FORÇADA: diretor com unidades nunca fica sem unidade ativa.
  // MASTER pode ficar sem unidade ativa (Visão Global).
  useEffect(() => {
    if (!user) return;
    if (isGlobal) return; // Master/Global não precisa de auto-seleção forçada
    if (allowedIds.length === 0) return;
    if (selectedUnitId && allowedIds.includes(selectedUnitId)) return;
    
    setGlobalUnitId(allowedIds[0]);
  }, [user, allowedIds, selectedUnitId, isGlobal]);

  const scopeState = escopo.tipo === "GLOBAL" ? "GLOBAL" : escopo.tipo === "UNIDADES" ? "UNIT" : "NONE";

  return {
    isMaster,
    isGlobal,
    isDiretor: isDiretorUnidade(user?.perfil_codigo),
    unidadesPermitidas: allowedIds,
    unidadesList,
    scopeState,
    escopo,
    hasMultipleUnits: allowedIds.length > 1,
    locked: !isMaster && allowedIds.length <= 1,
    isLoading: isUserLoading || !user || (escopo.tipo === "GLOBAL" && isLookupLoading && unidadesRows.length === 0),
    noScope: scopeState === "NONE",
    isResolved: !!user && (escopo.tipo !== "UNIDADES" || !!selectedUnitId),
    selectedUnitId,
    setSelectedUnitId,
    unidadePadraoId:
      selectedUnitId === "all" && isGlobal
        ? selectedUnitId
        : selectedUnitId && allowedIds.includes(selectedUnitId)
          ? selectedUnitId
          : allowedIds[0] || null,
  };
}
