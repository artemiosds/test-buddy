import { Button } from "@/components/ui/button";

/** A failed request must not be presented as an empty or successful result. */
export function QueryFeedback({ loading, error, onRetry, label = "os dados" }: {
  loading?: boolean; error?: boolean; onRetry: () => unknown; label?: string;
}) {
  if (error) return <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
    <span>Não foi possível carregar {label}.</span>
    <Button type="button" size="sm" variant="outline" onClick={() => void onRetry()}>Tentar novamente</Button>
  </div>;
  if (loading) return <p role="status" className="p-3 text-sm text-muted-foreground">Carregando {label}…</p>;
  return null;
}
