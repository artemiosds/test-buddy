// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FiltrosAprovacoes } from "./FiltrosAprovacoes";
import type { FreqRow } from "./tipos";

afterEach(() => cleanup());

const rows: FreqRow[] = [{
  id: "f1",
  tipo: "efetivos",
  status: "enviada",
  data_envio: null,
  total_profissionais: 2,
  competencia_unidade_id: "cu1",
  setor_id: "s1",
  competencia_unidades: {
    unidade_id: "u1",
    competencia_id: "c1",
    unidades: { id: "u1", nome: "Unidade Teste" },
    competencias: { ano: 2026, mes: 12 },
  },
  setores: { id: "s1", nome: "Enfermagem" },
}];

describe("filtros da Central de Aprovações", () => {
  it("apresenta contagem filtrada, filtros ativos e busca profissional", () => {
    render(
      <FiltrosAprovacoes
        valores={{ q: "Maria", unidade: "todas", setor: "todos", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={rows}
        totalRows={7}
        visibleRows={2}
        onChange={vi.fn()}
        onLimpar={vi.fn()}
      />,
    );
    expect(screen.getByText("Exibindo 2 de 7 folhas")).toBeTruthy();
    expect(screen.getByLabelText("Buscar por unidade, setor ou profissional")).toBeTruthy();
    expect(screen.getByText("1 filtro ativo")).toBeTruthy();
  });

  it("exibe o filtro setorial e envia a seleção sem alterar outros filtros", () => {
    const onChange = vi.fn();
    render(
      <FiltrosAprovacoes
        valores={{ q: "", unidade: "todas", setor: "todos", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={rows}
        setores={[{ id: "s1", nome: "Enfermagem" }, { id: "s2", nome: "Administrativo" }]}
        onChange={onChange}
        onLimpar={vi.fn()}
      />,
    );

    const combobox = screen.getByRole("combobox", { name: "Filtrar por setor" });
    expect(combobox).toBeTruthy();

    // No Radix Select sob JSDOM, abrir via ArrowDown
    fireEvent.keyDown(combobox, { key: "ArrowDown", code: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "Enfermagem" }));
    expect(onChange).toHaveBeenCalledWith({ setor: "s1" });
  });

  it("conta o filtro setorial como filtro ativo", () => {
    render(
      <FiltrosAprovacoes
        valores={{ q: "", unidade: "todas", setor: "s1", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={rows}
        setores={[{ id: "s1", nome: "Enfermagem" }]}
        onChange={vi.fn()}
        onLimpar={vi.fn()}
      />,
    );
    expect(screen.getByText("1 filtro ativo")).toBeTruthy();
  });

  it("aciona a limpeza quando existem filtros ativos", () => {
    const onLimpar = vi.fn();
    render(
      <FiltrosAprovacoes
        valores={{ q: "Ana", unidade: "todas", setor: "todos", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={rows}
        onChange={vi.fn()}
        onLimpar={onLimpar}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros (1)" }));
    expect(onLimpar).toHaveBeenCalledTimes(1);
  });
});

describe("filtro da fila de reanálise", () => {
  it("apresenta a contagem de reenvios e aplica o filtro de histórico", () => {
    const onChange = vi.fn();
    render(
      <FiltrosAprovacoes
        valores={{ q: "", unidade: "todas", setor: "todos", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={[{ ...rows[0], reenvioEm: "2026-12-22T10:00:00.000Z" }]}
        onChange={onChange}
        onLimpar={vi.fn()}
      />,
    );
    const situacao = screen.getAllByRole("combobox")[3];
    fireEvent.keyDown(situacao, { key: "ArrowDown", code: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "Reenviadas — aguardando RH (1)" }));
    expect(onChange).toHaveBeenCalledWith({ status: "reanalise" });
  });

  it("mostra contagem indisponível enquanto o histórico carrega ou falha", () => {
    const { rerender } = render(
      <FiltrosAprovacoes
        valores={{ q: "", unidade: "todas", setor: "todos", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={rows}
        reenvioHistoricoLoading
        onChange={vi.fn()}
        onLimpar={vi.fn()}
      />,
    );
    const abrirSituacao = () => {
      const situacao = screen.getAllByRole("combobox", { hidden: true })[3];
      fireEvent.keyDown(situacao, { key: "ArrowDown", code: "ArrowDown" });
    };
    abrirSituacao();
    expect(screen.getByRole("option", { name: "Reenviadas — aguardando RH (—)" })).toBeTruthy();
    rerender(
      <FiltrosAprovacoes
        valores={{ q: "", unidade: "todas", setor: "todos", tipo: "todos", status: "todas", de: "", ate: "" }}
        rows={rows}
        reenvioHistoricoError
        onChange={vi.fn()}
        onLimpar={vi.fn()}
      />,
    );
    abrirSituacao();
    expect(screen.getByRole("option", { name: "Reenviadas — aguardando RH (—)" })).toBeTruthy();
  });
});
