// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ProfessionalFormTabsList } from "./ProfessionalFormTabsList";

afterEach(cleanup);

it("exposes the three cadastro stages with an accessible tab list", () => {
  render(
    <Tabs defaultValue="pessoais">
      <ProfessionalFormTabsList />
      <TabsContent value="pessoais">Conteúdo pessoal</TabsContent>
      <TabsContent value="vinculo">Conteúdo de vínculo</TabsContent>
      <TabsContent value="profissional">Conteúdo profissional</TabsContent>
    </Tabs>,
  );

  expect(screen.getByRole("tablist", { name: "Etapas do cadastro do profissional" })).toBeTruthy();
  expect(screen.getAllByRole("tab")).toHaveLength(3);
  expect(screen.getByRole("tab", { name: /Dados Pessoais/i })).toBeTruthy();
  expect(screen.getByRole("tab", { name: /Vínculo e Lotação/i })).toBeTruthy();
  expect(screen.getByRole("tab", { name: /Profissionais e Conselhos/i })).toBeTruthy();
});

it("switches the active stage without changing the tab contract", () => {
  render(
    <Tabs defaultValue="pessoais">
      <ProfessionalFormTabsList />
      <TabsContent value="pessoais">Conteúdo pessoal</TabsContent>
      <TabsContent value="vinculo">Conteúdo de vínculo</TabsContent>
      <TabsContent value="profissional">Conteúdo profissional</TabsContent>
    </Tabs>,
  );

  const tab = screen.getByRole("tab", { name: /Vínculo e Lotação/i });
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
  expect(tab.getAttribute("data-state")).toBe("active");
  expect(screen.getByText("Conteúdo de vínculo")).toBeTruthy();
});
