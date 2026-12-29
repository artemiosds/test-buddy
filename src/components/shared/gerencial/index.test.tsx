// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const toastState = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: toastState }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/shared", () => ({
  StatusBadge: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: any) => children,
  Tooltip: ({ children }: any) => children,
  TooltipTrigger: ({ children }: any) => children,
  TooltipContent: () => null,
}));

import { ProfissionalEdicaoModal } from "./index";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type HarnessProps = {
  onBeforeClose: () => Promise<boolean>;
};

function ModalHarness({ onBeforeClose }: HarnessProps) {
  const [open, setOpen] = useState(true);

  return (
    <ProfissionalEdicaoModal
      prof={{
        id: "professional-1",
        nome: "Maria da Silva",
        matricula: "00125",
        cargo: "Auxiliar Administrativo",
        setor: "Atenção Básica",
        status: "ativo",
      }}
      linha={{}}
      open={open}
      onOpenChange={setOpen}
      campos={[]}
      onChangeCampo={vi.fn()}
      onSave={vi.fn()}
      onBeforeClose={onBeforeClose}
    />
  );
}

describe("ProfissionalEdicaoModal — fechamento protegido", () => {
  it("mantém a edição aberta quando o flush não confirma e bloqueia tentativas duplicadas", async () => {
    let finish!: (saved: boolean) => void;
    const onBeforeClose = vi.fn(
      () => new Promise<boolean>((resolve) => { finish = resolve; }),
    );

    render(<ModalHarness onBeforeClose={onBeforeClose} />);

    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]);
    expect(onBeforeClose).toHaveBeenCalledTimes(1);

    // Enquanto a fila está pendente, Escape não pode iniciar outro flush.
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    expect(onBeforeClose).toHaveBeenCalledTimes(1);

    await act(async () => { finish(false); });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("fecha pelo Escape somente depois da confirmação positiva do flush", async () => {
    let finish!: (saved: boolean) => void;
    const onBeforeClose = vi.fn(
      () => new Promise<boolean>((resolve) => { finish = resolve; }),
    );

    render(<ModalHarness onBeforeClose={onBeforeClose} />);

    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    expect(onBeforeClose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();

    await act(async () => { finish(true); });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("protege o modal também quando o usuário clica fora da janela", async () => {
    let finish!: (saved: boolean) => void;
    const onBeforeClose = vi.fn(
      () => new Promise<boolean>((resolve) => { finish = resolve; }),
    );

    render(<ModalHarness onBeforeClose={onBeforeClose} />);

    // O Radix Dialog renderiza o overlay com pointer-events: auto; o body fica com pointer-events: none
    const overlay =
      document.querySelector<HTMLElement>('[data-state="open"].fixed.inset-0') ??
      document.querySelector<HTMLElement>(".fixed.inset-0");

    expect(overlay).toBeTruthy();

    // Aguarda o Radix Dialog registrar os event listeners no document (setTimeout 0)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    fireEvent.pointerDown(overlay!, {
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    fireEvent.click(overlay!);

    await waitFor(() => expect(onBeforeClose).toHaveBeenCalledTimes(1));
    await act(async () => { finish(false); });

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("mantém o modal aberto e apresenta erro quando o flush rejeita", async () => {
    const onBeforeClose = vi.fn().mockRejectedValue(new Error("Falha de persistência"));

    render(<ModalHarness onBeforeClose={onBeforeClose} />);

    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]);

    await waitFor(() => {
      expect(toastState.error).toHaveBeenCalledWith("Falha de persistência");
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
