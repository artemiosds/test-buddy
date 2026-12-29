// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => <a href={String(to ?? "#")} {...props}>{children}</a>,
}));

import { FolhaBreadcrumb, ResumoDiasFaltasAtt } from "./resumo-dias-faltas-att";

afterEach(() => cleanup());

describe("resumo e navegação das folhas", () => {
  it("apresenta os totais com hierarquia e semântica visual", () => {
    const { container } = render(
      <ResumoDiasFaltasAtt totais={{ dias: 20, faltas: 2, att: 1 }} />,
    );

    expect(screen.getByText("Resumo dos lançamentos exibidos")).toBeTruthy();
    expect(screen.getByText("Somatório das linhas que permanecem na grade após os filtros atuais.")).toBeTruthy();
    expect(screen.getByText("Dias trabalhados")).toBeTruthy();
    expect(screen.getByText("20")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(container.querySelectorAll(".frequency-attendance-metric")).toHaveLength(3);
  });

  it("mostra o profissional selecionado sem mudar os valores da linha", () => {
    render(
      <ResumoDiasFaltasAtt
        totais={{ dias: 20, faltas: 2, att: 1 }}
        selecionado={{ nome: "Maria da Silva", valores: { dias: 18, faltas: 0, att: 2 } }}
      />,
    );

    expect(screen.getByText("Resumo do profissional selecionado")).toBeTruthy();
    expect(screen.getByText("Maria da Silva")).toBeTruthy();
    expect(screen.getByText("18")).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("apresenta totais compactos no dock inferior da grade", () => {
    const { container } = render(
      <ResumoDiasFaltasAtt variant="compact" totais={{ dias: 31, faltas: 2, att: 4 }} />,
    );
    const dock = container.querySelector(".frequency-summary-compact");
    expect(dock?.textContent).toContain("Dias: 31");
    expect(dock?.textContent).toContain("Faltas: 2");
    expect(dock?.textContent).toContain("Atestados: 4");
    expect(dock?.textContent).toContain("Totais da grade");
    expect(dock?.getAttribute("aria-label")).toBe("Totais das linhas exibidas");
  });

  it("mantém os destinos do breadcrumb com estados de foco e tema", () => {
    render(<FolhaBreadcrumb current="Folha — Efetivos" />);

    expect(screen.getByRole("link", { name: /Dashboard/i }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: /Gestão de Pessoas/i }).getAttribute("href")).toBe("/frequencias");
    expect(screen.getByText("Folha — Efetivos").getAttribute("aria-current")).toBe("page");
  });
});
