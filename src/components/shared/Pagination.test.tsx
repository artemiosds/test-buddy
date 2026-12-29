// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Pagination } from "./Pagination";

afterEach(cleanup);

it("announces the current page inside a labelled navigation landmark", () => {
  render(
    <Pagination
      page={2}
      pageSize={25}
      total={55}
      onPageChange={vi.fn()}
    />,
  );

  const navigation = screen.getByRole("navigation", { name: "Paginação" });
  expect(navigation).toBeTruthy();
  expect(screen.getByText("Página 2 de 3").getAttribute("aria-current")).toBe("page");
});

it("keeps previous/next keyboard-operable and disables unavailable directions", () => {
  const onPageChange = vi.fn();
  render(<Pagination page={1} pageSize={25} total={55} onPageChange={onPageChange} />);

  const previous = screen.getByRole("button", { name: "Página anterior" });
  const next = screen.getByRole("button", { name: "Próxima página" });
  expect((previous as HTMLButtonElement).disabled).toBe(true);
  expect((next as HTMLButtonElement).disabled).toBe(false);

  fireEvent.click(next);
  expect(onPageChange).toHaveBeenCalledExactlyOnceWith(2);
});

it("shows the institutional page-size selector when the list supplies a page-size callback", () => {
  render(
    <Pagination
      page={1}
      pageSize={25}
      total={80}
      onPageChange={vi.fn()}
      onPageSizeChange={vi.fn()}
    />,
  );

  expect(screen.getByText("por página")).toBeTruthy();
  expect(screen.getByRole("combobox").textContent).toContain("25");
});
