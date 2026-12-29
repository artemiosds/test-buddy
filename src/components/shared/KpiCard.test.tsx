// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KpiCard } from "./KpiCard";

afterEach(cleanup);

describe("KpiCard", () => {
  it.each([
    { tone: "success" as const, accent: "success" },
    { tone: "warning" as const, accent: "warning" },
    { tone: "danger" as const, accent: "danger" },
  ])("aplica faixa semântica para o estado $tone", ({ tone, accent }) => {
    const { container } = render(
      <KpiCard label="Indicador" value={12} tone={tone} />,
    );

    expect(container.querySelector(`[data-kpi-accent="${accent}"]`)).not.toBeNull();
  });

  it("usa a cor do ícone quando o valor não possui estado semântico", () => {
    const { container } = render(
      <KpiCard label="Informativo" value="—" iconTone="info" />,
    );

    expect(container.querySelector('[data-kpi-accent="info"]')).not.toBeNull();
  });

  it("expõe seleção acessível e responde a clique, Enter e Espaço", () => {
    const onClick = vi.fn();
    render(
      <KpiCard
        label="Em análise"
        value={7}
        onClick={onClick}
        pressed
      />,
    );

    const card = screen.getByRole("button", { name: /em análise 7/i });
    expect(card.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(card);
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.keyDown(card, { key: " " });
    fireEvent.keyDown(card, { key: "Escape" });

    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("mantém indicadores informativos fora da ordem de foco", () => {
    render(<KpiCard label="Total" value={42} />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("42").getAttribute("tabindex")).toBeNull();
  });

  it("expõe aria-pressed somente quando o cartão representa um filtro", () => {
    const onClick = vi.fn();
    const { unmount } = render(
      <KpiCard label="Abrir detalhes" value={3} onClick={onClick} />,
    );

    expect(screen.getByRole("button", { name: /abrir detalhes 3/i }).getAttribute("aria-pressed")).toBeNull();

    unmount();
    render(
      <KpiCard label="Filtrar pendentes" value={2} onClick={onClick} pressed={false} />,
    );

    expect(screen.getByRole("button", { name: /filtrar pendentes 2/i }).getAttribute("aria-pressed")).toBe("false");
  });

  it("isola links, campos e controles internos da ação do cartão", () => {
    const onCardClick = vi.fn();
    const onBadgeClick = vi.fn();

    render(
      <KpiCard
        label="Resumo"
        value={5}
        onClick={onCardClick}
        badge={
          <div>
            <button type="button" onClick={onBadgeClick}>Detalhes</button>
            <a href="#detalhes" onClick={(event) => event.preventDefault()}>Abrir link</a>
            <input aria-label="Campo interno" />
            <select aria-label="Seleção interna" defaultValue="a">
              <option value="a">Opção A</option>
            </select>
            <textarea aria-label="Texto interno" />
            <span role="button" tabIndex={0}>Ação interna</span>
            <span role="link" tabIndex={0}>Link interno</span>
            <div contentEditable suppressContentEditableWarning data-testid="editavel">
              Texto editável
            </div>
          </div>
        }
      />,
    );

    const controles = [
      screen.getByRole("button", { name: "Detalhes" }),
      screen.getByRole("link", { name: "Abrir link" }),
      screen.getByLabelText("Campo interno"),
      screen.getByLabelText("Seleção interna"),
      screen.getByLabelText("Texto interno"),
      screen.getByRole("button", { name: "Ação interna" }),
      screen.getByRole("link", { name: "Link interno" }),
      screen.getByTestId("editavel"),
    ];

    for (const controle of controles) fireEvent.click(controle);
    fireEvent.keyDown(screen.getByRole("button", { name: "Detalhes" }), { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("button", { name: "Ação interna" }), { key: " " });

    expect(onBadgeClick).toHaveBeenCalledTimes(1);
    expect(onCardClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /resumo 5/i }));
    expect(onCardClick).toHaveBeenCalledTimes(1);
  });
});
