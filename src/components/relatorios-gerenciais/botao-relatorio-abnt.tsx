/**
 * Botão único de exportação em layout ABNT para as telas de
 * Relatórios Gerenciais. Recebe os dados já exibidos na tela — não altera
 * consultas, filtros ou qualquer fluxo do sistema.
 */
import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import type { AbntRelatorio } from "@/lib/relatorio-abnt";

export function BotaoRelatorioAbnt<T>({
  relatorio,
  label = "PDF ABNT",
  size = "sm",
  variant = "default",
  disabled,
  permissaoExportar = "relatorio.exportar",
}: {
  relatorio: () =>
    | Omit<AbntRelatorio<T>, "emitidoPor">
    | Promise<Omit<AbntRelatorio<T>, "emitidoPor">>;
  label?: string;
  size?: "sm" | "default";
  variant?: "default" | "outline" | "secondary";
  disabled?: boolean;
  /** Permissão exigida para exportar (padrão: relatorio.exportar; pendências usam pendencia.exportar). */
  permissaoExportar?: string;
}) {
  const [gerando, setGerando] = useState(false);
  const { data: me } = useCurrentUser();
  const { has } = usePermissions();
  const canExport = !!me?.is_master || has(permissaoExportar);

  async function gerar() {
    if (!canExport) {
      toast.error("Você não tem permissão para exportar relatórios.");
      return;
    }
    setGerando(true);
    try {
      const cfg = await relatorio();

      if (!cfg.linhas.length && !cfg.kpis?.length) {
        toast.error("Nada para exportar com os filtros atuais.");
        return;
      }
      const { gerarRelatorioAbnt } = await import("@/lib/relatorio-abnt");
      await gerarRelatorioAbnt({
        ...cfg,
        emitidoPor: {
          nome: me?.nome_completo ?? me?.email ?? "Gestão Saúde",
          identificador: me?.email ?? "—",
        },
      });
      toast.success("Relatório ABNT gerado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar o relatório.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <Button
      size={size}
      variant={variant}
      onClick={() => void gerar()}
      disabled={disabled || gerando || !canExport}
      title={canExport ? undefined : "Sem permissão para exportar"}
    >
      {gerando ? (
        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
      ) : (
        <FileText className="mr-1 h-4 w-4" />
      )}
      {label}
    </Button>
  );
}
