// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QueryFeedback } from "./query-feedback";
afterEach(cleanup);
it("distinguishes request failure from loading and retries without hiding the failure", () => {
  const retry = vi.fn();
  const { rerender } = render(<QueryFeedback loading error onRetry={retry} label="as folhas" />);
  expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar as folhas");
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(retry).toHaveBeenCalledTimes(1);
  rerender(<QueryFeedback loading onRetry={retry} label="as folhas" />);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Carregando");
  rerender(<QueryFeedback onRetry={retry} />);
  expect(screen.queryByRole("status")).toBeNull();
});
