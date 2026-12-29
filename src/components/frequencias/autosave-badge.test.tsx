// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AutosaveBadge } from "./autosave-badge";

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: online });
  fireEvent(window, new Event(online ? "online" : "offline"));
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  vi.restoreAllMocks();
});

describe("AutosaveBadge", () => {
  it("não mostra status quando a fila está ociosa", () => {
    const { container } = render(<AutosaveBadge status="idle" />);
    expect(container.firstChild).toBeNull();
  });

  it("distingue alterações pendentes e acompanha a conexão sem esconder o estado", () => {
    setOnline(true);
    render(<AutosaveBadge status="pending" />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("data-autosave-status")).toBe("pending");
    expect(status.textContent).toContain("Alterações aguardando salvamento");
    setOnline(false);
    expect(status.textContent).toContain("Sem conexão — alterações pendentes");
    expect(status.getAttribute("data-network")).toBe("offline");
    setOnline(true);
    expect(status.textContent).toContain("Alterações aguardando salvamento");
    expect(status.getAttribute("data-network")).toBe("online");
  });

  it("informa quando a gravação está em andamento e a conexão fica indisponível", () => {
    setOnline(false);
    render(<AutosaveBadge status="saving" />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("data-autosave-status")).toBe("saving");
    expect(status.textContent).toContain("Salvamento em andamento — conexão indisponível");
  });

  it("só apresenta confirmação depois do estado salvo informado pelo hook", () => {
    render(<AutosaveBadge status="saved" />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("data-autosave-status")).toBe("saved");
    expect(status.textContent).toContain("Todas as alterações confirmadas pelo servidor");
  });

  it("mantém o erro visível offline e libera a nova tentativa após reconexão", () => {
    setOnline(false);
    const onRetry = vi.fn();
    render(<AutosaveBadge status="error" onRetry={onRetry} />);
    const retry = screen.getByRole("button", {
      name: "Falha ao salvar — reconecte para tentar novamente",
    }) as HTMLButtonElement;
    expect(retry.disabled).toBe(true);
    expect(retry.getAttribute("data-autosave-status")).toBe("error");
    setOnline(true);
    expect(retry.disabled).toBe(false);
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("não apresenta botão de retry aparentemente ativo sem callback", () => {
    render(<AutosaveBadge status="error" />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
