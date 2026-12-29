// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FrequencyGridState, FrequencyGridTools, FrequencyPasteReview, FrequencyPendingIndicator } from "./frequency-grid-tools";

afterEach(() => cleanup());

function renderTools() {
  const onCompactChange = vi.fn();
  const onPendingChange = vi.fn();
  const onPdfCompactChange = vi.fn();
  const result = render(
    <FrequencyGridTools
      filters={<span>Busca rápida</span>}
      actions={<button type="button">Exportar</button>}
      compact={false}
      onCompactChange={onCompactChange}
      pendingOnly={false}
      onPendingChange={onPendingChange}
      pdfCompact={false}
      onPdfCompactChange={onPdfCompactChange}
      count={2}
      totalCount={5}
    />,
  );
  return { ...result, onCompactChange, onPendingChange, onPdfCompactChange };
}

describe("ferramentas da grade de frequência", () => {
  it("reúne compactação, filtro de apontamentos e PDF compacto no mesmo painel", () => {
    const handlers = renderTools();

    fireEvent.click(screen.getByRole("button", { name: "Compactar grade" }));
    fireEvent.click(screen.getByRole("button", { name: /Apenas pendências/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: "PDF Oficial compacto" }));

    expect(handlers.onCompactChange).toHaveBeenCalledWith(true);
    expect(handlers.onPendingChange).toHaveBeenCalledWith(true);
    expect(handlers.onPdfCompactChange).toHaveBeenCalledWith(true);
  });

  it("mantém a barra de ferramentas no fluxo normal, sem sticky ou backdrop", () => {
    const { container } = renderTools();
    const toolbar = container.querySelector('[aria-label="Ferramentas da grade de frequência"]');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.className).toContain("frequency-grid-tools");
    expect(toolbar?.className).not.toMatch(/\bsticky\b|\btop-0\b|\bz-30\b|\bbackdrop-blur\b/);
    expect(toolbar?.querySelector(".frequency-grid-tools-actions")).not.toBeNull();
    expect(toolbar?.querySelector(".frequency-grid-tools-meta")).not.toBeNull();
  });

  it("informa a quantidade de profissionais após os filtros e recolhe as instruções de teclado", () => {
    const { container } = renderTools();
    expect(screen.getByText("Busca rápida")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 de 5 profissionais exibidos");
    expect(container.querySelector(".frequency-grid-tools-filter")?.textContent).toBe("Busca rápida");
    const help = screen.getByText("Atalhos de teclado").closest("details");
    expect(help).not.toBeNull();
    expect(help?.open).toBe(false);
  });

  it("mantém a contagem singular quando apenas um profissional está no contexto", () => {
    render(
      <FrequencyGridTools
        compact={false}
        onCompactChange={() => {}}
        pendingOnly={false}
        onPendingChange={() => {}}
        pdfCompact={false}
        onPdfCompactChange={() => {}}
        count={1}
        totalCount={1}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe("1 profissional no contexto atual");
  });
});

describe("estados da grade de frequência", () => {
  it("anuncia carregamento com indicador visual acessível", () => {
    render(<FrequencyGridState mode="loading" title="Carregando folha..." description="Buscando os lançamentos da competência." />);
    expect(screen.getByRole("status").getAttribute("data-state")).toBe("loading");
    expect(screen.getByText("Carregando folha...")).toBeTruthy();
    expect(screen.getByRole("status").querySelector(".frequency-grid-state-spinner")).not.toBeNull();
  });

  it("permite limpar filtros quando nenhum profissional corresponde à seleção", () => {
    const onAction = vi.fn();
    render(<FrequencyGridState mode="empty" filtered title="Nenhum profissional corresponde aos filtros" description="Ajuste os filtros ou limpe a seleção." actionLabel="Limpar filtros" onAction={onAction} />);
    expect(screen.getByRole("status").getAttribute("data-filtered")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("oferece nova tentativa no estado de erro", () => {
    const onAction = vi.fn();
    render(<FrequencyGridState mode="error" title="Não foi possível carregar a folha" description="Verifique a conexão e tente novamente." actionLabel="Tentar novamente" onAction={onAction} />);
    expect(screen.getByRole("status").getAttribute("data-state")).toBe("error");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe("prévia paginada da colagem em lote", () => {
  it("permite revisar todas as alterações em páginas de 100 sem alterar o plano confirmado", () => {
    const plan = {
      context: "competencia-unidade",
      changes: Array.from({ length: 205 }, (_, index) => ({
        rowId: String(index),
        field: "dias_trabalhados",
        before: "0",
        value: String(index + 1),
      })),
      skipped: 2,
    };
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <FrequencyPasteReview
        plan={plan}
        onCancel={onCancel}
        onConfirm={onConfirm}
        rowName={id => "Profissional " + id}
        fieldName={field => field}
      />,
    );

    expect(screen.getByText("Exibindo 1–100 de 205 alterações · Página 1 de 3")).toBeTruthy();
    expect(screen.getByText("Profissional 0")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Próxima página de alterações" }));
    expect(screen.getByText("Exibindo 101–200 de 205 alterações · Página 2 de 3")).toBeTruthy();
    expect(screen.getByText("Profissional 100")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Próxima página de alterações" }));
    expect(screen.getByText("Exibindo 201–205 de 205 alterações · Página 3 de 3")).toBeTruthy();
    expect(screen.getByText("Profissional 204")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Próxima página de alterações" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Página anterior de alterações" }));
    expect(screen.getByText("Exibindo 101–200 de 205 alterações · Página 2 de 3")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Página anterior de alterações" }));
    expect(screen.getByText("Exibindo 1–100 de 205 alterações · Página 1 de 3")).toBeTruthy();
    expect(plan.changes).toHaveLength(205);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar e salvar alterações" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});


describe("indicador de alterações pendentes da frequência", () => {
  it("identifica visual e semanticamente a linha ainda não confirmada pelo servidor", () => {
    render(<FrequencyPendingIndicator pending />);
    expect(screen.getByTitle("Alterações aguardando salvamento")).toBeTruthy();
    expect(screen.getByText("Este profissional possui alterações aguardando salvamento.")).toBeTruthy();
  });

  it("não exibe indicador depois que a linha deixa de estar pendente", () => {
    render(<FrequencyPendingIndicator pending={false} />);
    expect(screen.queryByTitle("Alterações aguardando salvamento")).toBeNull();
    expect(screen.queryByText("Este profissional possui alterações aguardando salvamento.")).toBeNull();
  });
});
