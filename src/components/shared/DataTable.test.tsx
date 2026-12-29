// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DataTable } from "./DataTable";
afterEach(cleanup);
it("opens a focused row with the keyboard without consuming a child control's key", () => {
  const open = vi.fn();
  const row = { id: "a", name: "PROFISSIONAL TESTE" };
  render(<DataTable rows={[row]} getRowKey={r => r.id} onRowClick={open} columns={[
    { key: "name", header: "Nome", cell: r => r.name },
    { key: "action", header: "Ações", cell: () => <button type="button">Anexos</button> },
  ]} />);
  const tr = screen.getByText(row.name).closest("tr")!;
  expect(tr.tabIndex).toBe(0);
  fireEvent.keyDown(tr, { key: "Enter" });
  expect(open).toHaveBeenCalledExactlyOnceWith(row);
  fireEvent.keyDown(screen.getByRole("button", { name: "Anexos" }), { key: "Enter" });
  expect(open).toHaveBeenCalledTimes(1);
});

it("provides a scrollable sticky-header viewport and keeps soft zebra rows", () => {
  const rows = [
    { id: "p1", name: "Profissional A" },
    { id: "p2", name: "Profissional B" },
  ];
  render(
    <DataTable
      rows={rows}
      getRowKey={(row) => row.id}
      stickyHeader
      stickyHeaderLabel="Tabela de profissionais"
      columns={[{ key: "name", header: "Nome", cell: (row) => row.name }]}
    />,
  );

  const viewport = screen.getByRole("region", { name: "Tabela de profissionais" });
  expect(viewport.className).toContain("overflow-auto");
  expect(viewport.className).toContain("max-h-[min(68vh,44rem)]");
  expect(viewport.querySelector("thead")?.className).toContain("sticky");
  expect(viewport.querySelector("table")?.className).toContain("min-w-[820px]");

  const bodyRows = viewport.querySelectorAll("tbody tr");
  expect(bodyRows).toHaveLength(2);
  expect(bodyRows[1].className).toContain("bg-muted/15");
});

it("marks the sticky list viewport as busy while the table skeleton is shown", () => {
  render(
    <DataTable
      rows={[]}
      getRowKey={(row: { id: string }) => row.id}
      loading
      stickyHeader
      stickyHeaderLabel="Tabela de profissionais"
      columns={[{ key: "name", header: "Nome", cell: () => "—" }]}
    />,
  );

  expect(screen.getByRole("region", { name: "Tabela de profissionais" }).getAttribute("aria-busy"))
    .toBe("true");
});
