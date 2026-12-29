import { useId } from "react";

export function FrequencyPrintOptions({ compact, onChange }: { compact: boolean; onChange: (value: boolean) => void }) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="flex min-h-12 w-full max-w-full items-start gap-3 rounded-xl border border-border/70 bg-card px-3 py-3 text-sm shadow-sm sm:max-w-md"
    >
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
        checked={compact}
        onChange={event => onChange(event.target.checked)}
      />
      <span className="min-w-0">
        <span className="block font-semibold text-foreground">PDF Oficial compacto</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
          Ajusta a densidade automaticamente para grupos pequenos; preserva assinaturas e acrescenta páginas quando o conteúdo não couber com segurança.
        </span>
      </span>
    </label>
  );
}
