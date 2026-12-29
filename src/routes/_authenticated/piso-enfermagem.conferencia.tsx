import { createFileRoute, Link } from "@tanstack/react-router";
import { PermissionGate } from "@/components/permission-gate";
import { Button } from "@/components/ui/button";
import { PisoConferenciaWizard } from "@/components/piso/piso-conferencia-wizard";

export const Route = createFileRoute("/_authenticated/piso-enfermagem/conferencia")({
  // Competência vinda da página do Piso / painel de prazos, quando houver.
  validateSearch: (raw: Record<string, unknown>) => ({
    competencia:
      typeof raw.competencia === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(raw.competencia)
        ? raw.competencia
        : undefined,
  }),
  component: ConferenciaPiso,
});

function ConferenciaPiso() {
  const { competencia } = Route.useSearch();
  return (
    <PermissionGate permission="piso.importar" fallback={
      <p className="p-6 text-sm text-muted-foreground">Sem permissão para importar e conferir o Piso.</p>
    }>
      <main className="space-y-6 p-4 md:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Conferência do Piso de Enfermagem</h1>
            <p className="text-muted-foreground text-sm">
              Fechamento mensal em 3 etapas: 3 PDFs da FOPAG → 10 planilhas de prestadores →
              piso-enfermagem do mês anterior. O mesmo wizard abre na página do Piso.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/piso-enfermagem">Voltar</Link>
          </Button>
        </div>
        <PisoConferenciaWizard competenciaInicial={competencia} />
      </main>
    </PermissionGate>
  );
}
