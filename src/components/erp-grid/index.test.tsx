// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ErpGridProvider, InconsistenciasPanel, KpiFolhaBar, NumberCell, TextCell } from "./index";
afterEach(cleanup);

function renderCell(props: {
  value: string;
  onChange: (value: number | string) => void | Promise<void>;
  onInput?: (value: number | string) => void;
  ariaLabel?: string;
  inputMode?: ComponentProps<"input">["inputMode"];
  validate?: (value: number | string) => string | null;
}) {
  return render(
    <ErpGridProvider rowIds={["p1"]} colKeys={["dias"]} onPaste={() => {}}>
      <NumberCell
        rowId="p1"
        colKey="dias"
        value={props.value}
        onChange={props.onChange}
        onInput={props.onInput}
        ariaLabel={props.ariaLabel}
        inputMode={props.inputMode}
        validate={props.validate}
      />
    </ErpGridProvider>,
  );
}

function renderNavigationGrid({
  rowIds,
  colKeys,
  disabled = [],
  missing = [],
  onChange = () => {},
}: {
  rowIds: string[];
  colKeys: string[];
  disabled?: string[];
  missing?: string[];
  onChange?: (value: number | string) => void | Promise<void>;
}) {
  const disabledCells = new Set(disabled);
  const missingCells = new Set(missing);
  return render(
    <ErpGridProvider rowIds={rowIds} colKeys={colKeys} onPaste={() => {}}>
      <div>
        {rowIds.map((rowId) => (
          <div key={rowId}>
            {colKeys.map((colKey) => {
              const cellId = `${rowId}:${colKey}`;
              if (missingCells.has(cellId)) return null;
              return (
                <NumberCell
                  key={cellId}
                  rowId={rowId}
                  colKey={colKey}
                  value="0"
                  disabled={disabledCells.has(cellId)}
                  ariaLabel={cellId}
                  onChange={onChange}
                />
              );
            })}
          </div>
        ))}
      </div>
    </ErpGridProvider>,
  );
}

describe("Indicadores e conferência operacional da folha", () => {
  it("agrupa os mesmos indicadores por situação funcional e lançamentos", () => {
    render(
      <KpiFolhaBar
        k={{
          total: 18,
          ativos: 12,
          ferias: 2,
          licenca: 1,
          afastados: 1,
          pendencias: 3,
          naoElegiveis: 1,
          totalHE50: 4,
          totalHE100: 2,
          totalPlantoes: 6,
          totalFaltas: 5,
        }}
      />,
    );

    expect(screen.getByRole("group", { name: "Indicadores operacionais da folha" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Situação funcional" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Lançamentos da folha" })).toBeTruthy();
    expect(screen.getByText("Total")).toBeTruthy();
    expect(screen.getByText("18")).toBeTruthy();
    expect(screen.getByText("HE 50%")).toBeTruthy();
    expect(screen.getByText("Plantões")).toBeTruthy();
  });

  it("identifica claramente quando a conferência não encontra inconsistências", () => {
    render(<InconsistenciasPanel rows={[]} />);

    expect(screen.getByRole("group", { name: "Conferência de inconsistências cadastrais" })).toBeTruthy();
    expect(screen.getByText("Nenhum profissional com alerta cadastral identificado nesta folha.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Abrir lista de inconsistências: 0 profissionais" })).toBeTruthy();
  });
});

describe("ErpGridProvider keyboard navigation", () => {
  it("Tab pula células bloqueadas e mantém a ordem dos lançamentos", () => {
    renderNavigationGrid({
      rowIds: ["p1", "p2"],
      colKeys: ["dias", "faltas", "att"],
      disabled: ["p1:faltas"],
    });
    const first = screen.getByRole("textbox", { name: "p1:dias" });
    const next = screen.getByRole("textbox", { name: "p1:att" });

    first.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    fireEvent(first, event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(next);
  });

  it("Enter pula uma célula sem lançamento editável na mesma coluna", () => {
    renderNavigationGrid({
      rowIds: ["p1", "p2", "p3"],
      colKeys: ["dias"],
      missing: ["p2:dias"],
    });
    const first = screen.getByRole("textbox", { name: "p1:dias" });
    const next = screen.getByRole("textbox", { name: "p3:dias" });

    first.focus();
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    fireEvent(first, event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(next);
  });

  it("seta para baixo ignora o lançamento bloqueado de outro profissional", () => {
    renderNavigationGrid({
      rowIds: ["p1", "p2", "p3"],
      colKeys: ["dias"],
      disabled: ["p2:dias"],
    });
    const first = screen.getByRole("textbox", { name: "p1:dias" });
    const next = screen.getByRole("textbox", { name: "p3:dias" });

    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });

    expect(document.activeElement).toBe(next);
  });

  it("permite sair da grade com Tab e Shift+Tab nos limites", () => {
    renderNavigationGrid({ rowIds: ["p1"], colKeys: ["dias", "faltas"] });
    const first = screen.getByRole("textbox", { name: "p1:dias" });
    const last = screen.getByRole("textbox", { name: "p1:faltas" });

    first.focus();
    const reverseEvent = new KeyboardEvent("keydown", {
      key: "Tab", shiftKey: true, bubbles: true, cancelable: true,
    });
    fireEvent(first, reverseEvent);
    expect(reverseEvent.defaultPrevented).toBe(false);

    last.focus();
    const forwardEvent = new KeyboardEvent("keydown", {
      key: "Tab", bubbles: true, cancelable: true,
    });
    fireEvent(last, forwardEvent);
    expect(forwardEvent.defaultPrevented).toBe(false);
  });

  it("confirma a última célula ao pressionar Enter", async () => {
    const onChange = vi.fn();
    renderNavigationGrid({ rowIds: ["p1"], colKeys: ["dias"], onChange });
    const last = screen.getByRole("textbox", { name: "p1:dias" });

    last.focus();
    fireEvent.change(last, { target: { value: "19" } });
    fireEvent.keyDown(last, { key: "Enter" });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("19"));
    expect(document.activeElement).not.toBe(last);
  });

  it("confirma a célula editada ao avançar com Enter para a próxima linha", async () => {
    const onChange = vi.fn();
    renderNavigationGrid({ rowIds: ["p1", "p2"], colKeys: ["dias"], onChange });
    const first = screen.getByRole("textbox", { name: "p1:dias" });
    const next = screen.getByRole("textbox", { name: "p2:dias" });

    first.focus();
    fireEvent.change(first, { target: { value: "23" } });
    fireEvent.keyDown(first, { key: "Enter" });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("23"));
    expect(document.activeElement).toBe(next);
  });
});

describe("NumberCell", () => {
  it("permite teclado decimal opcional sem trocar o campo de texto", () => {
    renderCell({ value: "0", onChange: () => {}, inputMode: "decimal" });
    const input = screen.getByRole("textbox") as HTMLInputElement;

    expect(input.type).toBe("text");
    expect(input.inputMode).toBe("decimal");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "4,5" } });
    expect(input.value).toBe("4,5");
  });

  it("mantém teclado de texto como padrão para os demais consumidores", () => {
    renderCell({ value: "0", onChange: () => {} });
    const input = screen.getByRole("textbox") as HTMLInputElement;

    expect(input.type).toBe("text");
    expect(input.inputMode).toBe("text");
  });
  it("mantém o valor digitado durante refetch enquanto a célula está focada", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = renderCell({ value: "0", onChange, onInput });
    const input = screen.getByRole("textbox") as HTMLInputElement;

    input.focus();
    fireEvent.change(input, { target: { value: "17" } });
    expect(input.value).toBe("17");
    expect(onInput).toHaveBeenLastCalledWith("17");

    view.rerender(
      <ErpGridProvider rowIds={["p1"]} colKeys={["dias"]} onPaste={() => {}}>
        <NumberCell
          rowId="p1"
          colKey="dias"
          value="0"
          onChange={onChange}
          onInput={onInput}
        />
      </ErpGridProvider>,
    );

    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("17");
  });

  it("faz commit no blur sem exigir onInput, preservando compatibilidade", async () => {
    const onChange = vi.fn();
    renderCell({ value: "0", onChange });
    const input = screen.getByRole("textbox") as HTMLInputElement;

    input.focus();
    fireEvent.change(input, { target: { value: "23" } });
    expect(input.value).toBe("23");

    fireEvent.blur(input);

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith("23");
    });
  });

  it("não faz commit ao apenas focar e sair sem editar", async () => {
    const onChange = vi.fn();
    renderCell({ value: "8", onChange });
    const input = screen.getByRole("textbox") as HTMLInputElement;

    input.focus();
    fireEvent.blur(input);

    await waitFor(() => {
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  it("preserva decimais e texto na atualização imediata e no commit", () => {
    const onInput = vi.fn();
    const onChange = vi.fn();
    renderCell({ value: "0", onInput, onChange });
    const input = screen.getByRole("textbox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "4,5" } });
    expect(onInput).toHaveBeenLastCalledWith("4,5");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith("4,5");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "FÉRIAS" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith("FÉRIAS");
  });

  it("expõe o profissional e o campo no nome acessível da célula numérica", () => {
    const label = "Dias trabalhados de Maria da Silva";
    renderCell({ value: "0", onChange: () => {}, ariaLabel: label });
    expect(screen.getByRole("textbox", { name: label })).toBeTruthy();
  });

  it("expõe observações com rótulo acessível", () => {
    render(
      <ErpGridProvider rowIds={["p1"]} colKeys={["dias"]} onPaste={() => {}}>
        <TextCell rowId="p1" value="" onChange={() => {}} ariaLabel="Observações de Maria da Silva" />
      </ErpGridProvider>,
    );
    expect(screen.getByRole("textbox", { name: "Observações de Maria da Silva" })).toBeTruthy();
  });

  it("mantém colagem TSV com posição e matriz originais", () => {
    const onPaste = vi.fn();
    render(<ErpGridProvider rowIds={["p1"]} colKeys={["dias"]} onPaste={onPaste}>
      <NumberCell rowId="p1" colKey="dias" value="0" onChange={() => {}} />
    </ErpGridProvider>);
    fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { getData: () => "4,5\t2\n7\tFÉRIAS\n" } });
    expect(onPaste).toHaveBeenCalledWith("p1", "dias", [["4,5", "2"], ["7", "FÉRIAS"]]);
  });

  it("associa o aviso de validação à célula para tecnologias assistivas", () => {
    const message = "Faltas acima de 31 dias";
    renderCell({
      value: "32",
      onChange: () => {},
      validate: value => Number(value) > 31 ? message : null,
    });
    const input = screen.getByRole("textbox");

    expect(input.getAttribute("aria-invalid")).toBe("true");
    const descriptionId = input.getAttribute("aria-describedby");
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(descriptionId!)?.textContent).toBe(message);
    expect(input.getAttribute("title")).toBe(message);
    expect(input.getAttribute("data-invalid")).toBe("true");
  });

  it("não associa mensagem de erro quando o valor está válido", () => {
    renderCell({
      value: "12",
      onChange: () => {},
      validate: value => Number(value) > 31 ? "Faltas acima de 31 dias" : null,
    });
    const input = screen.getByRole("textbox");

    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(input.hasAttribute("data-invalid")).toBe(false);
  });

});
