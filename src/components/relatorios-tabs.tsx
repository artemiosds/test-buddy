import { Link, useLocation } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "@/hooks/use-permissions";

const OPERACIONAIS = [
  { to: "/relatorios", label: "Frequências" },
  { to: "/relatorios-executivo", label: "Executivo" },
  { to: "/relatorios-consolidado", label: "Consolidado" },
  { to: "/relatorios-status", label: "Status por Unidade" },
  { to: "/relatorios-profissional", label: "Por Profissional" },
  { to: "/relatorios-cadastro", label: "Cadastro por Categoria" },
  { to: "/relatorios-piso", label: "Piso Enfermagem" },
] as const;

const GERENCIAIS = [
  { to: "/relatorios-gerenciais/profissionais", label: "Profissionais" },
  { to: "/relatorios-gerenciais/unidades", label: "Unidades" },
  { to: "/relatorios-gerenciais/setores", label: "Setores" },
  { to: "/relatorios-gerenciais/cargos", label: "Cargos" },
  { to: "/relatorios-gerenciais/funcoes", label: "Funções" },
  { to: "/relatorios-gerenciais/estrutura", label: "Estrutura" },
  { to: "/relatorios-gerenciais/piso", label: "Piso (gerencial)" },
  { to: "/relatorios-gerenciais/salarios", label: "Dados Salariais" },
  { to: "/relatorios-gerenciais/auditoria", label: "Auditoria" },
  { to: "/relatorio-inteligente", label: "⭐ Relatório Geral Inteligente" },
  { to: "/relatorios-gerenciais/geral-cargos", label: "Geral Cargos" },
  { to: "/relatorios-gerenciais/planilha-geral-servidores", label: "Planilha Geral de Servidores" },
] as const;

function Row({
  tabs,
  activeGroup,
  currentPath,
}: {
  tabs: ReadonlyArray<{ to: string; label: string }>;
  activeGroup: boolean;
  currentPath: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap gap-1 rounded-lg border bg-card p-1",
        activeGroup ? "ring-1 ring-primary/40" : "opacity-90",
      )}
    >
      {tabs.map((t) => {
        const active = currentPath === t.to || currentPath.startsWith(t.to + "/");
        return (
          <Link
            key={t.to}
            to={t.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}

export function RelatoriosTabs() {
  const { pathname } = useLocation();
  const { data: user } = useCurrentUser();
  const isMaster = !!user?.is_master;

  const isGerencial =
    pathname.startsWith("/relatorios-gerenciais") || pathname.startsWith("/relatorio-inteligente");
  
  // Se não for master, ocultamos abas estritamente globais se houver (por enquanto mantemos mas adaptamos o texto)
  
  return (
    <div className="space-y-2">
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Operacionais{" "}
          <span className="font-normal normal-case text-muted-foreground/70">
            (por competência)
          </span>
        </div>
        <Row tabs={OPERACIONAIS} activeGroup={!isGerencial} currentPath={pathname} />
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {isMaster ? "Gerenciais (Secretaria)" : "Gerenciais (Unidade)"}{" "}
          <span className="font-normal normal-case text-muted-foreground/70">
            (cadastros atuais)
          </span>
        </div>
        <Row tabs={GERENCIAIS} activeGroup={isGerencial} currentPath={pathname} />
      </div>
    </div>
  );
}
