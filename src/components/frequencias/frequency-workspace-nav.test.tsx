// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ALL_UNITS } from "@/lib/unidade-escopo";

const permissions = vi.hoisted(() => ({ has: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, ...props }: any) => (
    <a href={String(to ?? "#")} data-search={JSON.stringify(search ?? {})} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/hooks/use-permissions", () => ({
  usePermissions: () => ({ has: permissions.has }),
}));

import { FrequencyWorkspaceNav } from "./frequency-workspace-nav";

afterEach(() => {
  cleanup();
  permissions.has.mockReset();
});

describe("FrequencyWorkspaceNav", () => {
  it("exibe fluxos institucionais somente com as permissões correspondentes e preserva o contexto", () => {
    permissions.has.mockImplementation((permission: string) =>
      ["profissional.visualizar", "frequencia.aprovar", "pendencia.gerenciar"].includes(permission),
    );

    render(
      <FrequencyWorkspaceNav
        active="efetivos"
        competenciaId="competencia-id"
        unidadeId="unidade-id"
        setores={["setor-id"]}
        embedded
      />,
    );

    const approvals = screen.getByRole("link", { name: /Central de Aprovações/i });
    const approvalsSearch = JSON.parse(approvals.getAttribute("data-search") ?? "{}");
    expect(approvalsSearch).toMatchObject({
      competencia: "competencia-id",
      unidade: "unidade-id",
      status: "todas",
      tipo: "todos",
    });

    const pendencias = screen.getByRole("link", { name: /Pendências institucionais/i });
    expect(JSON.parse(pendencias.getAttribute("data-search") ?? "{}")).toEqual({
      unidade_id: "unidade-id",
    });

    expect(screen.getByRole("link", { name: /Efetivos.*Lançamento e conferência/i }).getAttribute("aria-current")).toBe("page");
  });

  it("renderiza os módulos em cards grandes, legíveis e identifica o card atual", () => {
    permissions.has.mockImplementation((permission: string) =>
      ["profissional.visualizar", "frequencia.aprovar", "pendencia.gerenciar"].includes(permission),
    );

    render(<FrequencyWorkspaceNav active="efetivos" competenciaId="competencia-id" unidadeId="unidade-id" embedded />);

    const overview = screen.getByRole("link", { name: /Visão geral.*Folhas e pendências/i });
    const effective = screen.getByRole("link", { name: /Efetivos.*Lançamento e conferência/i });
    const contractors = screen.getByRole("link", { name: /Contratados.*Lançamento e conferência/i });
    const professionals = screen.getByRole("link", { name: /Consultar profissionais.*Cadastro e histórico/i });

    for (const card of [overview, effective, contractors, professionals]) {
      expect(card.className).toContain("min-h-[4.5rem]");
      expect(card.className).toContain("rounded-xl");
    }
    expect(effective.getAttribute("aria-current")).toBe("page");
    expect(effective.textContent).toContain("Atual");
    expect(screen.getByRole("link", { name: /Central de Aprovações/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Pendências institucionais/i })).toBeTruthy();
  });

  it("não apresenta atalhos institucionais quando o perfil não possui as permissões", () => {
    permissions.has.mockReturnValue(false);

    render(<FrequencyWorkspaceNav active="geral" embedded />);

    expect(screen.queryByRole("link", { name: /Central de Aprovações/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Pendências institucionais/i })).toBeNull();
    expect(screen.queryByText("Fluxos institucionais")).toBeNull();
  });

  it("não passa um identificador global de unidade como filtro UUID", () => {
    permissions.has.mockImplementation((permission: string) =>
      permission === "pendencia.gerenciar",
    );

    render(<FrequencyWorkspaceNav active="geral" unidadeId={ALL_UNITS} embedded />);

    const pendencias = screen.getByRole("link", { name: /Pendências institucionais/i });
    expect(JSON.parse(pendencias.getAttribute("data-search") ?? "{}")).toEqual({});
  });
});
