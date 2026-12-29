import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type FormDialogSize = "sm" | "md" | "lg" | "xl";

const SIZE_CLASS: Record<FormDialogSize, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  onSubmit?: () => void;
  submitLabel?: string;
  cancelLabel?: string;
  submitDisabled?: boolean;
  loading?: boolean;
  size?: FormDialogSize;
  footer?: ReactNode;
  contentClassName?: string;
};

/**
 * Diálogo padrão para criação/edição, com cabeçalho e ações persistentes.
 * O corpo usa rolagem própria para formulários extensos e telas baixas.
 *
 * - Passe footer quando precisar de ações totalmente customizadas.
 * - Para fluxos multi-step ou fechamento condicional, continue usando Dialog.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  onSubmit,
  submitLabel = "Salvar",
  cancelLabel = "Cancelar",
  submitDisabled,
  loading,
  size = "md",
  footer,
  contentClassName,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          SIZE_CLASS[size],
          "flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border-border/80 bg-card shadow-[var(--shadow-card-hover)]",
          contentClassName,
        )}
      >
        <DialogHeader className="shrink-0 border-b border-border/60 pb-4 pr-8 text-left">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1 pr-1">
          <div className="space-y-3">{children}</div>
        </div>
        <DialogFooter className="shrink-0 border-t border-border/60 pt-4">
          {footer ?? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                {cancelLabel}
              </Button>
              {onSubmit && (
                <Button onClick={onSubmit} disabled={submitDisabled || loading}>
                  {submitLabel}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default FormDialog;
