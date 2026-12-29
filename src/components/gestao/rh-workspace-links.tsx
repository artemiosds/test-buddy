import { Link } from "@tanstack/react-router";
import { usePermissions } from "@/hooks/use-permissions";

const links = [
  { to: "/gestao-rh", label: "Dashboard RH" },
  { to: "/profissionais", label: "Profissionais", permission: "profissional.visualizar" },
  { to: "/unidades", label: "Unidades", permission: "unidade.visualizar" },
  { to: "/setores", label: "Setores", permission: "unidade.editar" },
  { to: "/cargos-funcoes", label: "Cargos e funções", permission: "configuracao.editar" },
] as const;

export function RhWorkspaceLinks() {
  const { has } = usePermissions();
  return (
    <nav
      aria-label="Gestão de pessoas e estrutura"
      className="flex gap-1 overflow-x-auto rounded-2xl border bg-card p-2 shadow-sm"
    >
      {links
        .filter((link) => !("permission" in link) || has(link.permission))
        .map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="inline-flex min-h-9 shrink-0 items-center rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            activeProps={{
              className:
                "bg-primary text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground",
              "aria-current": "page",
            }}
            activeOptions={{ exact: true }}
          >
            {link.label}
          </Link>
        ))}
    </nav>
  );
}
