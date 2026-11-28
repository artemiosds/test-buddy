import { RotateCcw, Trash2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BannerRecuperacaoContingencia({ pendentes, podeRestaurar, restaurar, descartar }: {
  pendentes: number; podeRestaurar: boolean; restaurar: () => void; descartar: () => void;
}) {
  if (!pendentes) return null;
  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-md border border-warning/40 bg-warning-soft p-3 text-warning-soft-foreground">
      <ShieldAlert className="h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Alterações recuperáveis neste navegador</p>
        <p>{pendentes} linha(s) com cópia local. A recuperação preserva os dados já salvos e respeita as permissões atuais.</p>
        {!podeRestaurar && <p>A recuperação está indisponível enquanto esta folha não puder ser editada.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!podeRestaurar} onClick={restaurar}><RotateCcw className="h-4 w-4" />Restaurar</Button>
        <Button size="sm" variant="outline" onClick={descartar}><Trash2 className="h-4 w-4" />Descartar cópia</Button>
      </div>
    </div>
  );
}