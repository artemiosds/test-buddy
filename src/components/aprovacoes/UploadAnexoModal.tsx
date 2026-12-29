import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { MailWarning } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { OfflineButton } from "@/components/shared/OfflineButton";
import { AnexosEntidade } from "@/components/frequencias/anexos-entidade";
import { usePermissions } from "@/hooks/use-permissions";
import { solicitarReenvioAnexos } from "@/lib/reenvio-anexos.functions";

interface UploadAnexoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entidadeId: string;
  subtipo: string;
  unidadeId: string;
  setorId?: string | null;
  titulo?: string;
}

export function UploadAnexoModal({
  open,
  onOpenChange,
  entidadeId,
  subtipo,
  unidadeId,
  setorId,
  titulo = "Documentos Comprobatórios",
}: UploadAnexoModalProps) {
  const { has, hasAny } = usePermissions();
  const canEdit = has("documento.upload");
  const podeSolicitar = hasAny(["frequencia.aprovar"]);
  const [notificarEmail, setNotificarEmail] = useState(false);

  const solicitar = useServerFn(solicitarReenvioAnexos);
  const mSolicitar = useMutation({
    mutationFn: async () =>
      solicitar({
        data: {
          entidade_id: entidadeId,
          tipo_entidade: "frequencia_submissao" as const,
          subtipo,
          setor_id: setorId ?? undefined,
          notificar_email: notificarEmail,
        },
      }),
    onSuccess: (res) => {
      if (!res.ausentes.length) {
        toast.success("Nenhum anexo ausente — todos os documentos estão disponíveis.");
        return;
      }
      toast.success(
        `Reenvio solicitado a ${res.destinatarios} responsável(is) para ${res.ausentes.length} anexo(s).` +
          (notificarEmail ? ` E-mails enviados: ${res.emails}.` : ""),
      );
    },
    onError: (e: unknown) =>
      toast.error((e as Error)?.message ?? "Falha ao solicitar o reenvio dos anexos."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-[640px]">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-base sm:text-lg">{titulo}</DialogTitle>
          <DialogDescription className="leading-relaxed">
            Gerencie os documentos e comprovantes vinculados a esta submissão.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <AnexosEntidade
            entidadeId={entidadeId}
            tipoEntidade="frequencia_submissao"
            subtipo={subtipo}
            unidadeId={unidadeId}
            setorId={setorId}
            canEdit={canEdit}
            mostrarLixeira={true}
            titulo="Arquivos da Folha"
          />
        </div>

        {podeSolicitar && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.055] p-3 sm:p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300">
                <MailWarning className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-2.5">
                <div>
                  <p className="text-sm font-semibold text-foreground">Anexos ausentes?</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Se algum documento aparecer como <strong className="font-semibold text-foreground">Arquivo indisponível</strong>, solicite o reenvio ao diretor responsável.
                  </p>
                </div>
                <div className="flex min-h-10 items-center gap-2 rounded-lg px-2 transition-colors hover:bg-muted/40">
                  <Checkbox
                    id="notificar-email-reenvio"
                    checked={notificarEmail}
                    onCheckedChange={(v) => setNotificarEmail(v === true)}
                  />
                  <Label htmlFor="notificar-email-reenvio" className="cursor-pointer text-xs font-normal text-muted-foreground">
                    Notificar também por e-mail (opcional)
                  </Label>
                </div>
                <OfflineButton
                  requireOnline
                  variant="outline"
                  size="sm"
                  className="h-10 rounded-lg"
                  disabled={mSolicitar.isPending}
                  onClick={() => mSolicitar.mutate()}
                >
                  {mSolicitar.isPending ? "Solicitando…" : "Solicitar reenvio dos anexos ausentes"}
                </OfflineButton>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 border-t border-border/60 pt-3 sm:gap-2">
          <OfflineButton variant="outline" className="h-10 rounded-lg" onClick={() => onOpenChange(false)}>
            Fechar
          </OfflineButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
