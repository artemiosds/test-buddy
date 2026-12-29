// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/piso/UnidadeFilter", () => ({
  UnidadeFilter: () => <button type="button">Unidade selecionada</button>,
}));
vi.mock("@/components/shared/MultiSelect", () => ({
  MultiSelect: ({ placeholder }: { placeholder?: string }) => (
    <button type="button">{placeholder ?? "Todos"}</button>
  ),
}));

import {
  countProfessionalActiveFilters,
  PROFESSIONAL_SORT_OPTIONS,
  ProfessionalsAdvancedFilterFields,
  ProfessionalsAdvancedFilters,
  ProfessionalsListToolbar,
  type ProfessionalSortKey,
} from "./ProfessionalListControls";

afterEach(cleanup);

describe("controles da listagem de profissionais", () => {
  it("renderiza os 12 filtros reais, informa a quantidade ativa e permite limpar", () => {
    const onClear = vi.fn();

    render(
      <ProfessionalsAdvancedFilters filtersCount={3} onClear={onClear}>
        <ProfessionalsAdvancedFilterFields
          nome="" onNomeChange={vi.fn()}
          cpf="" onCpfChange={vi.fn()}
          matricula="" onMatriculaChange={vi.fn()}
          unidades={[]} onUnidadeChange={vi.fn()}
          vinculos={[]} onVinculoChange={vi.fn()} vinculosOptions={[]}
          status={[]} onStatusChange={vi.fn()}
          cargos={[]} onCargoChange={vi.fn()} cargosOptions={[]}
          funcoes={[]} onFuncaoChange={vi.fn()} funcoesOptions={[]}
          categoriasPiso={[]} onCategoriasPisoChange={vi.fn()}
          categoriasConsolidadas={[]} onCategoriasConsolidadasChange={vi.fn()}
          setores={[]} onSetorChange={vi.fn()} setoresOptions={[]}
          gestor="todos" onGestorChange={vi.fn()}
        />
      </ProfessionalsAdvancedFilters>,
    );

    for (const label of [
      "Nome", "CPF", "Matrícula", "Unidade", "Vínculo", "Status",
      "Cargo", "Função", "Categoria Piso", "Categoria Consolidada", "Setor", "Gestor",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByRole("status").textContent).toBe("3 filtros ativos");

    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("conta textos, seleções múltiplas e gestor sem contar filtros vazios", () => {
    expect(
      countProfessionalActiveFilters({
        nome: "  Maria  ",
        cpf: "",
        matricula: "  ",
        unidades: ["unidade-1"],
        vinculos: ["vinculo-1", "vinculo-2"],
        status: [],
        cargos: [],
        funcoes: ["funcao-1"],
        setores: [],
        categoriasPiso: ["tecnico"],
        categoriasConsolidadas: [],
        gestor: "sim",
      }),
    ).toBe(7);
  });

  it("mantém todas as opções de ordenação e expõe o critério selecionado", () => {
    const sortBy: ProfessionalSortKey = "admissao_desc";

    render(
      <ProfessionalsListToolbar
        search=""
        onSearchChange={vi.fn()}
        sortBy={sortBy}
        onSortChange={vi.fn()}
        viewMode="tabela"
        onViewModeChange={vi.fn()}
        status={[]}
        onStatusChange={vi.fn()}
      />,
    );

    expect(PROFESSIONAL_SORT_OPTIONS.map((option) => option.value)).toEqual([
      "nome_asc", "nome_desc", "matricula_asc", "matricula_desc",
      "unidade_asc", "admissao_desc", "admissao_asc",
    ]);
    expect(screen.getByRole("combobox", { name: "Ordenar profissionais" }).textContent)
      .toContain("Admissão (mais recente)");
    expect(screen.getByRole("button", { name: "Visualizar em tabela" }).getAttribute("aria-pressed"))
      .toBe("true");
    expect(screen.getByRole("button", { name: "Visualizar em cards" }).getAttribute("aria-pressed"))
      .toBe("false");
  });

  it("mantém busca global e atalhos de situação conectados aos estados existentes", () => {
    const onSearchChange = vi.fn();
    const onStatusChange = vi.fn();

    render(
      <ProfessionalsListToolbar
        search=""
        onSearchChange={onSearchChange}
        sortBy="nome_asc"
        onSortChange={vi.fn()}
        viewMode="cards"
        onViewModeChange={vi.fn()}
        status={["ferias"]}
        onStatusChange={onStatusChange}
      />,
    );

    fireEvent.change(
      screen.getByRole("textbox", { name: "Pesquisar profissionais por nome, CPF ou matrícula" }),
      { target: { value: "Maria" } },
    );
    expect(onSearchChange).toHaveBeenCalledWith("Maria");

    expect(screen.getByRole("button", { name: "Férias" }).getAttribute("aria-pressed"))
      .toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Afastados" }));
    expect(onStatusChange).toHaveBeenCalledWith(["afastado"]);
  });
});
