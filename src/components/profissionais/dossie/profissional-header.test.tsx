// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...props }: any) => {
    const href = params?.id ? String(to).replace("$id", params.id) : String(to ?? "#");
    return <a href={href} {...props}>{children}</a>;
  },
}));

vi.mock("@/components/ui/card", () => ({
  Card: ({ children, ...props }: any) => <section {...props}>{children}</section>,
}));
vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children }: any) => <span>{children}</span>,
}));
vi.mock("@/components/ui/avatar", () => ({
  Avatar: ({ children }: any) => <div>{children}</div>,
  AvatarFallback: ({ children }: any) => <span>{children}</span>,
}));
vi.mock("@/components/shared", () => ({
  StatusBadge: ({ value }: { value: string }) => <span>{value}</span>,
}));

import { DossieSectionHeader, ProfissionalHeader, type ProfHeaderData } from "./index";

afterEach(() => cleanup());

describe("ProfissionalHeader", () => {
  const professional: ProfHeaderData = {
    nome_completo: "Maria Silva",
    nome_social: "Maria",
    matricula: "000123",
    cpf: "12345678901",
    status: "ativo",
    situacao_funcional: "ativo",
    data_admissao: "2020-01-10",
    cargo: { nome: "Enfermeira" },
    funcao: { nome: "Atenção Básica" },
    unidade: { id: "unidade-1", nome: "UBS Centro", sigla: "UBS C." },
    setor: { id: "setor-1", nome: "Atenção Básica" },
    vinculo: { nome: "Efetivo", natureza: "Estatutário" },
  };

  it("organiza identificação e dados funcionais e mantém os atalhos de unidade e setor", () => {
    render(<ProfissionalHeader p={professional} />);

    expect(screen.getByRole("heading", { level: 1, name: "Maria" })).toBeTruthy();
    expect(screen.getByText("Nome de registro: Maria Silva")).toBeTruthy();
    expect(screen.getByText("000123")).toBeTruthy();
    expect(screen.getByText("Enfermeira")).toBeTruthy();
    expect(screen.getByRole("link", { name: "UBS C." }).getAttribute("href")).toBe("/unidades/unidade-1");
    expect(screen.getByRole("link", { name: "Atenção Básica" }).getAttribute("href")).toBe("/setores/setor-1");
    expect(screen.getByText("Tempo de serviço")).toBeTruthy();
  });

  it("mantém a identificação básica quando dados opcionais não estão disponíveis", () => {
    render(
      <ProfissionalHeader
        p={{
          ...professional,
          nome_social: null,
          matricula: null,
          cpf: null,
          cargo: null,
          funcao: null,
          unidade: null,
          setor: null,
          vinculo: null,
        }}
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Maria Silva" })).toBeTruthy();
    expect(screen.queryByText("CPF")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("apresenta cabeçalho padronizado para as áreas internas das abas", () => {
    render(
      <DossieSectionHeader
        eyebrow="Ficha funcional"
        title="Dados gerais"
        description="Identificação, contato e vínculo."
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Dados gerais" })).toBeTruthy();
    expect(screen.getByText("Ficha funcional")).toBeTruthy();
    expect(screen.getByText("Identificação, contato e vínculo.")).toBeTruthy();
  });
});
