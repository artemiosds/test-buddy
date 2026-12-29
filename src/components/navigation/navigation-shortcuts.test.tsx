// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClipboardList, Users } from "lucide-react";
import { useNavigationShortcuts, type ShortcutItem } from "./navigation-shortcuts";

const items: ShortcutItem[] = [
  { to: "/frequencias", label: "Gestão de Frequências", icon: ClipboardList, group: "Operação" },
  { to: "/profissionais", label: "Cadastro de Profissionais", icon: Users, group: "Gestão da Saúde" },
];

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe("atalhos de navegação preservam usuário, permissões e busca única", () => {
  it("não exibe um favorito após revogação do acesso", () => {
    const { result, rerender } = renderHook(({ allowed }) =>
      useNavigationShortcuts("u", "/frequencias", allowed, vi.fn()),
      { initialProps: { allowed: items } },
    );
    act(() => result.current.toggleFavorite("/profissionais"));
    expect(result.current.favorites.map(item => item.to)).toEqual(["/profissionais"]);
    rerender({ allowed: items.slice(0, 1) });
    expect(result.current.favorites).toEqual([]);
    act(() => result.current.toggleFavorite("/profissionais"));
    expect(result.current.favorites).toEqual([]);
  });

  it("isola preferências ao trocar o usuário sem sobrescrever o anterior", () => {
    const { result, rerender } = renderHook(({ user }) =>
      useNavigationShortcuts(user, "/frequencias", items, vi.fn()),
      { initialProps: { user: "A" } },
    );
    act(() => result.current.toggleFavorite("/profissionais"));
    rerender({ user: "B" });
    expect(result.current.favorites).toEqual([]);
    expect(JSON.parse(localStorage.getItem("hsm:navigation:v1:A")!).favorites).toEqual(["/profissionais"]);
    rerender({ user: "A" });
    expect(result.current.favorites.map(item => item.to)).toEqual(["/profissionais"]);
  });

  it("ignora atalhos injetados no armazenamento e não registra URLs de detalhes pessoais", () => {
    localStorage.setItem("hsm:navigation:v1:u", JSON.stringify({ favorites: ["https://outro.site", "/sem-permissao"], recent: [] }));
    const { result } = renderHook(() =>
      useNavigationShortcuts("u", "/profissionais/identificador", items, vi.fn()),
    );
    expect(result.current.favorites).toEqual([]);
    expect(result.current.recent.map(item => item.to)).toEqual(["/profissionais"]);
    expect(localStorage.getItem("hsm:navigation:v1:u")).not.toContain("identificador");
  });

  it("mantém navegação utilizável quando o navegador bloqueia armazenamento", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { result } = renderHook(() =>
      useNavigationShortcuts("u", "/frequencias", items, vi.fn()),
    );
    act(() => result.current.toggleFavorite("/profissionais"));
    expect(result.current.favorites).toHaveLength(1);
  });

  it("encaminha Ctrl+K para o campo único de busca e remove o listener ao desmontar", () => {
    const onSearchShortcut = vi.fn();
    const { unmount } = renderHook(() =>
      useNavigationShortcuts("u", "/frequencias", items, onSearchShortcut),
    );
    const event = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true });
    act(() => { window.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(onSearchShortcut).toHaveBeenCalledTimes(1);
    unmount();
    const afterUnmount = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true });
    window.dispatchEvent(afterUnmount);
    expect(afterUnmount.defaultPrevented).toBe(false);
    expect(onSearchShortcut).toHaveBeenCalledTimes(1);
  });

  it("não intercepta combinações com Alt nem atalhos durante composição de texto", () => {
    const onSearchShortcut = vi.fn();
    renderHook(() => useNavigationShortcuts("u", "/frequencias", items, onSearchShortcut));
    const altK = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, altKey: true, cancelable: true });
    const composingK = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, isComposing: true, cancelable: true });
    act(() => {
      window.dispatchEvent(altK);
      window.dispatchEvent(composingK);
    });
    expect(altK.defaultPrevented).toBe(false);
    expect(composingK.defaultPrevented).toBe(false);
    expect(onSearchShortcut).not.toHaveBeenCalled();
  });
});
