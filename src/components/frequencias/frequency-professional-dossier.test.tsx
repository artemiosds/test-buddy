// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  history: {
    data: [{
      key: "efetivos:linha-1",
      competencia: "11/2026",
      ordem: 202611,
      tipo: "efetivos",
      status: "aprovada",
      unidade: "UBS Centro",
      setor: "Atenção Básica",
      atualizado: "2026-11-30T12:00:00Z",
      dias: 22,
      faltas: 0,
      atestado: 1,
      he50: 2,
      he100: 0,
      adicionalNoturno: 0,
      plantoes: 0,
      sobreaviso: 0,
    }],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => state.history,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => <a href={String(to ?? "#")} {...props}>{children}</a>,
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/shared", () => ({
  StatusBadge: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, children }: any) => open ? <div role="dialog">{children}</div> : null,
  SheetContent: ({ children }: any) => <div>{children}</div>,
  SheetHeader: ({ children }: any) => <div>{children}</div>,
  SheetTitle: ({ children }: any) => <h2>{children}</h2>,
  SheetDescription: ({ children }: any) => <p>{children}</p>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, asChild, ...props }: any) => asChild ? <>{children}</> : <button {...props}>{children}</button>,
}));
vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children }: any) => <span>{children}</span>,
}));

import { FrequencyProfessionalDossier } from "./frequency-professional-dossier";

afterEach(() => {
  cleanup();
  state.history = {
    data: [{
      key: "efetivos:linha-1",
      competencia: "11/2026",
      ordem: 202611,
      tipo: "efetivos",
      status: "aprovada",
      unidade: "UBS Centro",
      setor: "Atenção Básica",
      atualizado: "2026-11-30T12:00:00Z",
      dias: 22,
      faltas: 0,
      atestado: 1,
      he50: 2,
      he100: 0,
      adicionalNoturno: 0,
      plantoes: 0,
      sobreaviso: 0,
    }],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  };
});

describe("FrequencyProfessionalDossier", () => {
  const professional = {
    id: "professional-1",
    nome_completo: "Maria da Silva",
    matricula: "00125",
    status: "ativo",
    unidade_id: "unit-1",
    setor_id: "sector-1",
    cargos: { nome: "Auxiliar Administrativo" },
    funcoes: { nome: "Apoio Administrativo" },
    setores: { nome: "Atenção Básica" },
    unidades: { nome: "UBS Centro" },
    vinculos: { nome: "Efetivo", natureza: "Estatutário" },
  };

  it("apresenta cadastro, competência e histórico sem controles de edição", () => {
    render(
      <FrequencyProfessionalDossier
        professional={professional}
        open
        onOpenChange={vi.fn()}
        competenciaId="competencia-12-2026"
        competenciaLabel="12/2026"
        currentStatuses={["pendente"]}
      />,
    );

    expect(screen.getByText("Maria da Silva")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Dados cadastrais e vínculo" })).toBeTruthy();
    expect(screen.getByText("Auxiliar Administrativo")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Competência selecionada" })).toBeTruthy();
    expect(screen.getByText("12/2026")).toBeTruthy();
    expect(screen.getByText("pendente")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Histórico de frequências" })).toBeTruthy();
    expect(screen.getByText("11/2026")).toBeTruthy();
    expect(screen.getByText("Somente leitura")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("distingue consulta de competência com erro de um mês sem lançamento", () => {
    render(
      <FrequencyProfessionalDossier
        professional={professional}
        open
        onOpenChange={vi.fn()}
        competenciaId="competencia-12-2026"
        currentStatusesError
        onRetryCurrentStatuses={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert").textContent).toMatch(/não foi possível consultar a situação/i);
    expect(screen.queryByText(/nenhum lançamento encontrado/i)).toBeNull();
  });
});
