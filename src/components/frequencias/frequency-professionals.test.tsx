// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  has: vi.fn(),
  professionals: {
    data: { rows: [], count: 0 } as { rows: any[]; count: number } | undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  },
  statuses: {
    data: new Map(),
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === "consulta-profissionais-frequencia") return state.professionals;
    if (queryKey[0] === "consulta-status-frequencia") return state.statuses;
    return { data: [], isLoading: false, isError: false, isFetching: false };
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => <a href={String(to ?? "#")} {...props}>{children}</a>,
  useSearch: () => ({ competenciaId: "competencia-1", unidadeId: "unidade-1" }),
}));

vi.mock("@/hooks/use-permissions", () => ({
  useCurrentUser: () => ({ data: { id: "user-1" } }),
  usePermissions: () => ({ has: state.has }),
}));

vi.mock("@/hooks/use-unit-scope", () => ({
  useUnitScope: () => ({
    isGlobal: false, isLoading: false, unidadePadraoId: "unidade-1",
    unidadesPermitidas: ["unidade-1"],
  }),
}));

vi.mock("@/hooks/use-competencia-ativa", () => ({
  useCompetenciaAtiva: () => ({ data: { id: "competencia-1" } }),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/shared", () => ({
  UnidadeFilter: () => null,
  StatusBadge: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("./frequency-workspace-nav", () => ({ FrequencyWorkspaceNav: () => null }));
vi.mock("./frequency-professional-dossier", () => ({ FrequencyProfessionalDossier: () => null }));

import { FrequencyProfessionals } from "./frequency-professionals";

afterEach(() => {
  cleanup();
  state.has.mockReset();
  state.has.mockReturnValue(true);
  state.professionals = {
    data: { rows: [], count: 0 }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
  };
  state.statuses = {
    data: new Map(), isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
  };
});

describe("FrequencyProfessionals", () => {
  it("mantém o bloqueio de acesso sem as permissões de consulta", () => {
    state.has.mockReturnValue(false);
    render(<FrequencyProfessionals contextManaged showWorkspaceNav={false} />);
    expect(screen.getByRole("alert").textContent).toMatch(/não possui permissão/i);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("apresenta estado vazio somente depois de uma consulta bem-sucedida", () => {
    render(<FrequencyProfessionals contextManaged showWorkspaceNav={false} />);
    expect(screen.getByRole("status").textContent).toMatch(/nenhum profissional encontrado/i);
    expect(screen.getByText(/Exibindo 0–0 de 0 profissionais/i)).toBeTruthy();
  });

  it("não confunde falha da consulta com ausência de profissionais", () => {
    state.professionals = {
      data: undefined, isLoading: false, isError: true, isFetching: false, refetch: vi.fn(),
    };
    render(<FrequencyProfessionals contextManaged showWorkspaceNav={false} />);
    expect(screen.getByRole("alert").textContent).toMatch(/não foi possível carregar a lista/i);
    expect(screen.queryByText(/nenhum profissional encontrado/i)).toBeNull();
  });
});
