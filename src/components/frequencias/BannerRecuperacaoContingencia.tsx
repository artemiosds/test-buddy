import { useState } from "react";
import { RotateCcw, Trash2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BannerRecuperacaoContingencia({ pendentes, podeRestaurar, restaurar, descartar, descartarConfirmado }: {
  pendentes: number; podeRestaurar: boolean; restaurar: () => void; descartar: () => void;
  descartarConfirmado?: () => void;
}) {
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  if (!pendentes) return null;
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-warning/40 bg-warning-soft p-4 text-warning-soft-foreground shadow-sm sm:flex-row sm:items-start">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-warning/30 bg-background/70">
        <ShieldAlert className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="font-semibold">Alterações recuperáveis neste navegador</p>
        <p className="text-xs leading-relaxed">
          {pendentes} {pendentes === 1 ? "linha possui" : "linhas possuem"} uma cópia local. A recuperação preserva os dados já salvos e respeita as permissões atuais.
        </p>
        {!podeRestaurar && <p className="text-xs font-medium">A recuperação está indisponível enquanto esta folha não puder ser editada.</p>}
        {confirmandoDescarte && (
          <p className="text-xs font-medium">Descartar somente a cópia de recuperação deste navegador? Os dados da folha não serão apagados.</p>
        )}
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0">
        <Button size="sm" variant="outline" className="h-10 rounded-xl px-4" disabled={!podeRestaurar} onClick={restaurar}>
          <RotateCcw className="h-4 w-4" />Restaurar
        </Button>
        {confirmandoDescarte && descartarConfirmado ? (
          <>
            <Button size="sm" variant="outline" className="h-10 rounded-xl border-destructive/30 px-4 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => { descartarConfirmado(); setConfirmandoDescarte(false); }}>
              <Trash2 className="h-4 w-4" />Confirmar descarte
            </Button>
            <Button size="sm" variant="outline" className="h-10 rounded-xl px-4" onClick={() => setConfirmandoDescarte(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" className="h-10 rounded-xl border-destructive/30 px-4 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => descartarConfirmado ? setConfirmandoDescarte(true) : descartar()}>
            <Trash2 className="h-4 w-4" />Descartar cópia
          </Button>
        )}
      </div>
    </div>
  );
}
