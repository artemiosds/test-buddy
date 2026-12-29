// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BannerRecuperacaoContingencia } from "./BannerRecuperacaoContingencia";

afterEach(() => cleanup());

describe("BannerRecuperacaoContingencia", () => {
  it("apresenta a quantidade com concordância e preserva as ações", () => {
    const restaurar = vi.fn();
    const descartar = vi.fn();

    render(
      <BannerRecuperacaoContingencia
        pendentes={1}
        podeRestaurar
        restaurar={restaurar}
        descartar={descartar}
      />,
    );

    expect(screen.getByText(/1 linha possui uma cópia local/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Restaurar/ }));
    fireEvent.click(screen.getByRole("button", { name: /Descartar cópia/ }));
    expect(restaurar).toHaveBeenCalledTimes(1);
    expect(descartar).toHaveBeenCalledTimes(1);
  });

  it("informa o plural e impede restauração quando a folha não pode ser editada", () => {
    const restaurar = vi.fn();
    const descartar = vi.fn();

    render(
      <BannerRecuperacaoContingencia
        pendentes={3}
        podeRestaurar={false}
        restaurar={restaurar}
        descartar={descartar}
      />,
    );

    expect(screen.getByText(/3 linhas possuem uma cópia local/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Restaurar/ }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Descartar cópia/ }));
    expect(restaurar).not.toHaveBeenCalled();
    expect(descartar).toHaveBeenCalledTimes(1);
  });
});
