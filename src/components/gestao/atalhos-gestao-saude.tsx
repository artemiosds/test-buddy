import { Link } from "@tanstack/react-router";
import { Activity, Building2, LayoutDashboard, Network, UserCheck } from "lucide-react";

const ATALHOS = [
  { to: "/gestao-pessoas", label: "Resumo da Secretaria", icon: LayoutDashboard },
  { to: "/sala-situacao", label: "Situação das unidades", icon: Activity },
  { to: "/gestao-pessoas/situacao-funcional", label: "Férias, licenças e afastamentos", icon: UserCheck },
  { to: "/controle-forca-trabalho", label: "Equipe por unidade e setor", icon: Activity },
  { to: "/gestao-pessoas/lotacao", label: "Profissionais por unidade", icon: Building2 },
  { to: "/gestao-pessoas/distribuicao-setor", label: "Profissionais por setor", icon: Network },
] as const;

/** Atalhos para as visões analíticas retiradas do menu lateral. */
export function AtalhosGestaoSaude() {
  return (
    <nav
      aria-label="Navegação de pessoas e unidades"
      className="mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-border/70 bg-card p-2 shadow-sm"
    >
      {ATALHOS.map((a) => (
        <Link
          key={a.to}
          to={a.to}
          className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          activeProps={{
            className:
              "bg-primary text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground",
            "aria-current": "page",
          }}
          activeOptions={{ exact: true }}
        >
          <a.icon className="h-4 w-4" />
          {a.label}
        </Link>
      ))}
    </nav>
  );
}
