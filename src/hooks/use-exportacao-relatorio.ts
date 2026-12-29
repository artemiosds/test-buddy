import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import {
  MSG_SEM_PERMISSAO_EXPORTAR,
  podeExportarRelatorio,
} from "@/lib/exportacao-relatorio";
import { toast } from "sonner";

/**
 * Trava única de exportação: `relatorio.exportar` (ou MASTER).
 * Botões de CSV/XLSX/PDF/DOCX usam `canExport` no `disabled`/`title` e
 * `guardExportacao()` no início da função que gera o arquivo.
 */
export function useExportacaoRelatorio() {
  const { has, isLoading: permLoading } = usePermissions();
  const { data: me, isLoading: meLoading } = useCurrentUser();
  const isMaster = !!me?.is_master;
  const canExport = podeExportarRelatorio({ isMaster, has });
  return {
    canExport,
    isMaster,
    isLoading: permLoading || meLoading,
    tituloSemPermissao: canExport ? undefined : MSG_SEM_PERMISSAO_EXPORTAR,
    guardExportacao: (): boolean => {
      if (canExport) return true;
      toast.error(MSG_SEM_PERMISSAO_EXPORTAR);
      return false;
    },
  };
}
