// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PermissionGate } from "./permission-gate";
import { usePermissions } from "@/hooks/use-permissions";

vi.mock("@/hooks/use-permissions", () => ({
  usePermissions: vi.fn(),
}));

const mockPermissions = vi.mocked(usePermissions);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PermissionGate", () => {
  it("não monta o conteúdo protegido enquanto as permissões estão carregando", () => {
    mockPermissions.mockReturnValue({
      isLoading: true,
      has: vi.fn(() => false),
      hasAny: vi.fn(() => false),
    } as never);

    render(
      <PermissionGate permission="profissional.visualizar" fallback={<span>Sem acesso</span>}>
        <span>Conteúdo protegido</span>
      </PermissionGate>,
    );

    expect(screen.queryByText("Conteúdo protegido")).toBeNull();
    expect(screen.queryByText("Sem acesso")).toBeNull();
  });

  it("exibe o fallback quando falta a permissão exigida", () => {
    mockPermissions.mockReturnValue({
      isLoading: false,
      has: vi.fn(() => false),
      hasAny: vi.fn(() => false),
    } as never);

    render(
      <PermissionGate permission="profissional.visualizar" fallback={<span>Sem acesso</span>}>
        <span>Conteúdo protegido</span>
      </PermissionGate>,
    );

    expect(screen.queryByText("Conteúdo protegido")).toBeNull();
    expect(screen.getByText("Sem acesso")).toBeTruthy();
  });

  it("libera conteúdo quando qualquer permissão autorizada está presente", () => {
    mockPermissions.mockReturnValue({
      isLoading: false,
      has: vi.fn(() => false),
      hasAny: vi.fn((permissions: string[]) => permissions.includes("unidade.visualizar")),
    } as never);

    render(
      <PermissionGate
        anyOf={["unidade.visualizar", "profissional.visualizar"]}
        fallback={<span>Sem acesso</span>}
      >
        <span>Conteúdo protegido</span>
      </PermissionGate>,
    );

    expect(screen.getByText("Conteúdo protegido")).toBeTruthy();
    expect(screen.queryByText("Sem acesso")).toBeNull();
  });

  it("nega por padrão quando a rota esquece de declarar uma permissão", () => {
    mockPermissions.mockReturnValue({
      isLoading: false,
      has: vi.fn(() => true),
      hasAny: vi.fn(() => true),
    } as never);

    render(
      <PermissionGate fallback={<span>Sem acesso</span>}>
        <span>Conteúdo protegido</span>
      </PermissionGate>,
    );

    expect(screen.queryByText("Conteúdo protegido")).toBeNull();
    expect(screen.getByText("Sem acesso")).toBeTruthy();
  });
});
