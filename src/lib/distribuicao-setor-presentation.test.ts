import { describe, expect, it } from "vitest";
import { normalizeDistribuicaoSetorTab } from "./distribuicao-setor-presentation";

describe("normalizeDistribuicaoSetorTab", () => {
  it("defaults to the ranking when no tab is provided", () => {
    expect(normalizeDistribuicaoSetorTab()).toBe("distribuicao");
  });

  it("preserves each supported tab value from the URL", () => {
    expect(normalizeDistribuicaoSetorTab("distribuicao")).toBe("distribuicao");
    expect(normalizeDistribuicaoSetorTab("cobertura")).toBe("cobertura");
    expect(normalizeDistribuicaoSetorTab("pendencias")).toBe("pendencias");
    expect(normalizeDistribuicaoSetorTab("setores-vazios")).toBe("setores-vazios");
  });

  it("falls back safely for unknown or empty values", () => {
    expect(normalizeDistribuicaoSetorTab("inexistente")).toBe("distribuicao");
    expect(normalizeDistribuicaoSetorTab("")).toBe("distribuicao");
  });
});
