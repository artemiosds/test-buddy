import { describe, expect, it } from "vitest";
import { KPI_CARD_TOKENS } from "./kpi-visual";

describe("tokens visuais compartilhados dos cartões KPI", () => {
  it.each(["info", "success", "warning", "danger", "primary", "purple", "neutral"] as const)(
    "mantém ícone, faixa e brilho definidos para o tom %s",
    (tone) => {
      expect(KPI_CARD_TOKENS[tone].icon).toBeTruthy();
      expect(KPI_CARD_TOKENS[tone].accent).toContain("from-");
      expect(KPI_CARD_TOKENS[tone].glow).toMatch(/^bg-/);
    },
  );

  it("diferencia a semântica de aprovação, correção e espera", () => {
    expect(KPI_CARD_TOKENS.success.accent).not.toBe(KPI_CARD_TOKENS.danger.accent);
    expect(KPI_CARD_TOKENS.warning.accent).not.toBe(KPI_CARD_TOKENS.primary.accent);
  });
});
