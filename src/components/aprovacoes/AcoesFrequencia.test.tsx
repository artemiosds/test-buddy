// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { AcoesFrequencia } from "./AcoesFrequencia";
import type { AcoesHandlers, FreqRow } from "./tipos";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const row = (status: FreqRow["status"] = "enviada"): FreqRow => ({
  id: "f1", tipo: "efetivos", status, data_envio: null, total_profissionais: 3,
  competencia_unidade_id: "cu", setor_id: "s1", grupo_ids: ["f1", "f2"],
  competencia_unidades: { competencia_id: "comp", unidade_id: "u1", unidades: { id: "u1", nome: "UNIDADE TESTE" }, competencias: { ano: 2026, mes: 12 } },
});
async function mount(item: FreqRow, capabilities: Partial<AcoesHandlers> = {}) {
  const h: AcoesHandlers = { canAnalisar: false, canAprovar: false, canRejeitar: false, canReabrir: false,
    onAcao: vi.fn(), onAnexos: vi.fn(), onTrilha: vi.fn(), onLinhas: vi.fn(), onReabrir: vi.fn(), ...capabilities };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = createRoute({ getParentRoute: () => root, path: "/", component: () => <AcoesFrequencia r={item} h={h} /> });
  const router = createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory({ initialEntries: ["/"] }), defaultPendingMinMs: 0 });
  await router.load();
  render(<RouterProvider router={router} />);
  await screen.findByRole("link", { name: "Abrir" });
  return h;
}
const manager = { canAnalisar: true, canAprovar: true, canRejeitar: true, canReabrir: true };
describe("ações operacionais com capacidades por perfil", () => {
  it.each(["Master", "Gestor"])("%s: só dispara a decisão escolhida e preserva o conjunto consolidado", async () => {
    const h = await mount(row(), manager);
    expect(h.onAcao).not.toHaveBeenCalled();
    for (const [label, action] of [["Analisar", "em_analise"], ["Aprovar", "aprovar"], ["Retornar", "retornar"], ["Rejeitar", "rejeitar"]]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(h.onAcao).toHaveBeenLastCalledWith("f1", action, ["f1", "f2"]);
    }
    expect(h.onAcao).toHaveBeenCalledTimes(4);
    expect(h.onLinhas).not.toHaveBeenCalled();
  });
  it("Diretor sem capacidades de gestão consulta sem receber botões de decisão", async () => {
    const h = await mount(row());
    expect(screen.getByRole("link", { name: "Abrir" }).getAttribute("href")).toContain("competenciaId=comp");
    expect(screen.getByRole("link", { name: "Abrir" }).getAttribute("href")).toContain("setorId=s1");
    for (const name of ["Analisar", "Aprovar", "Retornar", "Rejeitar"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(h.onAcao).not.toHaveBeenCalled();
  });
  it.each(["aprovada", "arquivada", "devolvida", "com_pendencias"] as const)("não oferece nova decisão direta para folha %s", async status => {
    const h = await mount(row(status), manager);
    expect(screen.queryByRole("button", { name: "Aprovar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retornar" })).toBeNull();
    expect(h.onAcao).not.toHaveBeenCalled();
  });
  it("bloqueia decisões offline mantendo a consulta", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const h = await mount(row(), manager);
    for (const name of ["Analisar", "Aprovar", "Retornar", "Rejeitar"]) {
      const button = screen.getByRole("button", { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(h.onAcao).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Abrir" })).toBeTruthy();
  });
  it("oferece o menu secundário com nome acessível e preserva a ação de anexos", async () => {
    const item = row();
    const h = await mount(item, manager);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mais ações da folha" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
    const anexos = await screen.findByRole("menuitem", { name: "Anexos" });
    expect(anexos).toBeTruthy();
    fireEvent.click(anexos);
    expect(h.onAnexos).toHaveBeenCalledWith(item);
  });

});
