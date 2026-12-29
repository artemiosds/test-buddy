// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewNavigation } from "./review-navigation";

afterEach(() => cleanup());

describe("ReviewNavigation", () => {
  it("apresenta o progresso e encaminha a direção solicitada", () => {
    const move = vi.fn().mockResolvedValue(undefined);
    render(
      <ReviewNavigation
        navigation={{ position: 2, total: 4, canPrevious: true, canNext: true, move }}
      />,
    );

    const progress = screen.getByRole("progressbar", { name: "Progresso da revisão" });
    expect(progress.getAttribute("aria-valuenow")).toBe("2");
    expect(progress.getAttribute("aria-valuemax")).toBe("4");
    expect(progress.getAttribute("aria-valuetext")).toBe("Folha 2 de 4");
    expect(screen.getByText("50%")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
    expect(move).toHaveBeenCalledWith(1);
  });

  it("identifica a sequência de profissionais sem alterar o padrão da fila de aprovação", () => {
    const move = vi.fn().mockResolvedValue(undefined);
    render(
      <ReviewNavigation
        navigation={{ position: 2, total: 17, canPrevious: true, canNext: true, move }}
        itemLabel="Profissional"
        nextLabel="Salvar e próximo"
      />,
    );

    expect(screen.getByRole("region", { name: "Navegação entre profissionais" })).toBeTruthy();
    expect(screen.getByText("Fila de profissionais")).toBeTruthy();
    expect(screen.getByText("Profissional 2 de 17")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Progresso da navegação de profissionais" })
      .getAttribute("aria-valuetext")).toBe("Profissional 2 de 17");
    fireEvent.click(screen.getByRole("button", { name: /Salvar e próximo/ }));
    expect(move).toHaveBeenCalledWith(1);
  });

  it("bloqueia novos avanços enquanto aguarda a confirmação da operação", async () => {
    let finish!: () => void;
    const move = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const onBusyChange = vi.fn();
    render(
      <ReviewNavigation
        navigation={{ position: 1, total: 3, canPrevious: false, canNext: true, move }}
        onBusyChange={onBusyChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
    const busyButton = screen.getByRole("button", { name: /Confirmando salvamento/ });
    expect(busyButton.hasAttribute("disabled")).toBe(true);
    fireEvent.click(busyButton);
    expect(move).toHaveBeenCalledTimes(1);
    expect(onBusyChange).toHaveBeenLastCalledWith(true);

    await act(async () => finish());
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
  });
});
