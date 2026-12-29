import { Clock } from "lucide-react";
import { describe, expect, it } from "vitest";
import { hasStatus, statusMeta, statusOptions } from "./status";

describe("catálogo de status de frequência", () => {
  it("registra envio setorial parcial com metadados semânticos", () => {
    expect(hasStatus("frequencia", "parcialmente_enviada")).toBe(true);
    expect(statusMeta("frequencia", "parcialmente_enviada")).toMatchObject({
      label: "Parcialmente enviada",
      variant: "secondary",
      icon: Clock,
      colorToken: "warning",
      description: "Parte dos setores já foi enviada; os demais ainda aguardam envio.",
    });
    expect(statusOptions("frequencia")).toContainEqual({
      value: "parcialmente_enviada",
      label: "Parcialmente enviada",
    });
  });
});
