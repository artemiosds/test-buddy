// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFolhaContingencia } from "./use-folha-contingencia";
import { chaveContingencia } from "@/lib/folha-contingencia-cache";

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
const contexto = { usuarioId: "diretor-a", tipo: "contratados" as const, competenciaId: "novembro", unidadeId: "ubs-a", setores: [] };
const base: Record<string, { profissional_id: string; dias_trabalhados: string; status: string; _dirty?: boolean }> = { p: { profissional_id: "p", dias_trabalhados: "10", status: "rascunho" } };
const edited = { p: { ...base.p, dias_trabalhados: "12", _dirty: true } };

describe("recuperação opcional", () => {
  it("mantém cópia após desmontar, não restaura sozinho e limpa após salvar", () => {
    const aplicar = vi.fn();
    const options = { contexto, enabled: true, ready: true, linhas: base, editavel: () => true, aplicar };
    const primeiro = renderHook(() => useFolhaContingencia(options));
    act(() => primeiro.result.current.checkpoint(base, edited));
    primeiro.unmount();
    expect(localStorage.getItem(chaveContingencia(contexto))).toContain('"valor":"12"');
    const segundo = renderHook(({ linhas }) => useFolhaContingencia({ ...options, linhas }), { initialProps: { linhas: base } });
    expect(segundo.result.current.pendentes).toBe(1);
    expect(aplicar).not.toHaveBeenCalled();
    act(() => segundo.result.current.restaurar());
    expect(aplicar).toHaveBeenCalledWith(edited);
    segundo.rerender({ linhas: edited });
    expect(localStorage.getItem(chaveContingencia(contexto))).not.toBeNull();
    segundo.rerender({ linhas: { p: { ...edited.p, _dirty: false } } });
    expect(localStorage.getItem(chaveContingencia(contexto))).toBeNull();
  });
  it("descartar exige confirmação e nunca modifica a folha", () => {
    const aplicar = vi.fn();
    const { result } = renderHook(() => useFolhaContingencia({ contexto, enabled: true, ready: true, linhas: base, editavel: () => true, aplicar }));
    act(() => result.current.checkpoint(base, edited));
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    act(() => result.current.descartar());
    expect(localStorage.getItem(chaveContingencia(contexto))).not.toBeNull();
    act(() => result.current.descartar());
    expect(localStorage.getItem(chaveContingencia(contexto))).toBeNull();
    expect(aplicar).not.toHaveBeenCalled();
  });
  it("não restaura após perda de permissão ou mudança de usuário", () => {
    const aplicar = vi.fn();
    const { result, rerender } = renderHook(({ enabled, usuarioId }) => useFolhaContingencia({ contexto: { ...contexto, usuarioId }, enabled, ready: true, linhas: base, editavel: () => true, aplicar }), { initialProps: { enabled: true, usuarioId: contexto.usuarioId } });
    act(() => result.current.checkpoint(base, edited));
    rerender({ enabled: false, usuarioId: contexto.usuarioId });
    act(() => result.current.restaurar());
    expect(aplicar).not.toHaveBeenCalled();
    rerender({ enabled: true, usuarioId: "outro" });
    expect(result.current.pendentes).toBe(0);
  });
  it("grava checkpoint durante refetch sem liberar restauração ou limpar a cópia prematuramente", () => {
    const aplicar = vi.fn();
    const { result, rerender } = renderHook(
      ({ ready, linhas }) => useFolhaContingencia({
        contexto,
        enabled: true,
        checkpointEnabled: true,
        ready,
        linhas,
        editavel: () => true,
        aplicar,
      }),
      { initialProps: { ready: false as boolean, linhas: base } },
    );

    act(() => result.current.checkpoint(base, edited));

    const copiaDuranteRefetch = localStorage.getItem(chaveContingencia(contexto));
    expect(copiaDuranteRefetch).toContain('"valor":"12"');
    expect(result.current.podeRestaurar).toBe(false);

    act(() => result.current.restaurar());
    expect(aplicar).not.toHaveBeenCalled();
    expect(localStorage.getItem(chaveContingencia(contexto))).toBe(copiaDuranteRefetch);

    // Quando o refetch termina, a cópia só é retirada após a confirmação
    // de que o estado está limpo e contém exatamente o valor salvo.
    rerender({ ready: true, linhas: edited });
    expect(localStorage.getItem(chaveContingencia(contexto))).not.toBeNull();

    rerender({ ready: true, linhas: { p: { ...edited.p, _dirty: false } } });
    expect(localStorage.getItem(chaveContingencia(contexto))).toBeNull();
  });

  it("falha de armazenamento não interrompe o manipulador de edição", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("quota"); });
    const { result } = renderHook(() => useFolhaContingencia({ contexto, enabled: true, ready: true, linhas: base, editavel: () => true, aplicar: vi.fn() }));
    expect(() => act(() => result.current.checkpoint(base, edited))).not.toThrow();
  });
});