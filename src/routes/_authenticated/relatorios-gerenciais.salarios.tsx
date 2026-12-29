import { createFileRoute } from "@tanstack/react-router";
import { PermissionGate } from "@/components/permission-gate";
import { RelatorioInteligentePage } from "./relatorio-inteligente";

export const Route = createFileRoute(
  "/_authenticated/relatorios-gerenciais/salarios",
)({
  // Dados salariais: exige piso.visualizar ou profissional.dados_salariais
  // (relatorio.visualizar, sozinho, não abre esta rota).
  component: () => (
    <PermissionGate
      anyOf={["piso.visualizar", "profissional.dados_salariais"]}
      fallback={
        <div className="p-6">
          <h1 className="text-xl font-semibold mb-2">Acesso negado</h1>
          <p className="text-muted-foreground">
            Você não tem permissão para visualizar dados salariais.
          </p>
        </div>
      }
    >
      <RelatorioInteligentePage mode="salarios" />
    </PermissionGate>
  ),
});
