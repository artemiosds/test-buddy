import type { ReactNode } from "react";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";

type Props = {
  permission?: string;
  anyOf?: string[];
  /** Somente MASTER (mesma regra masterOnly do menu/Administração). */
  masterOnly?: boolean;
  fallback?: ReactNode;
  children: ReactNode;
};

/**
 * Renderiza o conteúdo somente se o usuário autenticado tiver a permissão indicada.
 * Uso:
 *   <PermissionGate permission="unidade.criar">...</PermissionGate>
 *   <PermissionGate anyOf={["frequencia.aprovar", "frequencia.rejeitar"]}>...</PermissionGate>
 */
export function PermissionGate({ permission, anyOf, masterOnly, fallback = null, children }: Props) {
  const { has, hasAny, isLoading } = usePermissions();
  const { data: me, isLoading: meLoading } = useCurrentUser();
  if (isLoading || meLoading) return null;
  // MASTER tem acesso total (mesmo critério `isMaster || has(...)` das telas);
  // sem isto, um MASTER sem o código no JWT via tela vazia em vez do conteúdo.
  const allowed = masterOnly
    ? !!me?.is_master
    : !!me?.is_master || (permission ? has(permission) : anyOf ? hasAny(anyOf) : false);
  return <>{allowed ? children : fallback}</>;
}
