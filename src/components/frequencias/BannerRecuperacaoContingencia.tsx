import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BannerRecuperacaoContingencia({ quantidade, disabled, onRestore, onDiscard }: {
  quantidade: number; disabled: boolean; onRestore: () => void; onDiscard: () => void;
}) {
  if (!quantidade) return null;
  return (
    <div role="status" className="flex flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100 sm:flex-row sm:items-center">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <div className="flex-1">
        <p className="font-medium">Foram encontradas alterações não enviadas ao servidor neste dispositivo.</p>
        <p className="text-xs">{quantidade} campo(s). A recuperação confere os valores atuais do servidor e não envia a folha para análise.</p>
        {disabled && <p className="text-xs">Aguarde o carregamento ou libere as alterações pendentes antes de restaurar.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={disabled} onClick={onRestore}>Restaurar alterações</Button>
        <Button type="button" variant="outline" size="sm" onClick={onDiscard}>Descartar</Button>
      </div>
    </div>
  );
}
