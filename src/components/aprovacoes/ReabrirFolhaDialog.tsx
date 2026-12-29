import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const MOTIVO_REABERTURA_MIN = 10;

/** Reabertura institucional de folha aprovada (Master/Gestor) com motivo auditado. */
export function ReabrirFolhaDialog({
  freqId,
  titulo,
  onClose,
}: {
  freqId: string | null;
  titulo?: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const valido = motivo.trim().length >= MOTIVO_REABERTURA_MIN;

  async function confirmar() {
    if (!freqId || !valido) return;
    setEnviando(true);
    const { error } = await (supabase as any).rpc("reabrir_folha_aprovada", {
      _frequencia_id: freqId,
      _motivo: motivo.trim(),
    });
    setEnviando(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Folha reaberta para retificação. Após os ajustes, aprove novamente.");
    setMotivo("");
    qc.invalidateQueries();
    onClose();
  }

  return (
    <Dialog open={!!freqId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-[560px]">
        <DialogHeader className="pr-7">
          <DialogTitle className="text-base font-semibold sm:text-lg">
            Reabrir folha aprovada para retificação
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            {titulo ? `${titulo}. ` : ""}A folha voltará para "Em análise" e os campos serão liberados
            para correção. Será preciso aprovar novamente — o resumo financeiro será atualizado
            nessa nova aprovação, mantendo o histórico anterior.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <label htmlFor="motivo-reabertura-folha" className="text-sm font-medium text-foreground">
            Motivo da reabertura <span className="text-destructive">*</span>
          </label>
          <Textarea
            id="motivo-reabertura-folha"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Descreva o motivo da retificação. Este texto ficará registrado na trilha de auditoria."
            rows={4}
            className="min-h-28 resize-y rounded-xl leading-relaxed"
            aria-required="true"
            aria-invalid={motivo.trim().length > 0 && !valido}
            aria-describedby="ajuda-motivo-reabertura"
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p id="ajuda-motivo-reabertura" className="text-xs leading-relaxed text-muted-foreground">
              Mínimo de {MOTIVO_REABERTURA_MIN} caracteres, desconsiderando espaços nas extremidades.
            </p>
            <span
              className="shrink-0 text-xs tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {motivo.trim().length}/{MOTIVO_REABERTURA_MIN} caracteres mínimos
            </span>
          </div>
        </div>

        <DialogFooter className="gap-2 border-t border-border/60 pt-3 sm:gap-2">
          <Button variant="outline" className="h-10 rounded-lg" onClick={onClose} disabled={enviando}>
            Cancelar
          </Button>
          <Button
            className="h-10 rounded-lg"
            onClick={confirmar}
            disabled={!valido || enviando}
          >
            {enviando ? "Reabrindo..." : "Reabrir folha"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
