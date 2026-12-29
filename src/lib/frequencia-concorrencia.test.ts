import { describe, expect, it } from "vitest";
import { serializarPayloadSemVersao, versaoDesatualizada } from "./frequencia-concorrencia";

describe("concorrência otimista das linhas de frequência", () => {
  it("aceita a versão exata que a tela carregou", () => {
    expect(versaoDesatualizada("2026-12-11T03:00:00.123Z", "2026-12-11T03:00:00.123Z")).toBe(false);
  });
  it("detecta linha alterada em outra sessão", () => {
    expect(versaoDesatualizada("2026-12-11T03:00:00.456Z", "2026-12-11T03:00:00.123Z")).toBe(true);
  });
  it("bloqueia linha existente quando a tela não enviou a versão", () => {
    expect(versaoDesatualizada("2026-12-11T03:00:00.123Z", null)).toBe(true);
    expect(versaoDesatualizada("2026-12-11T03:00:00.123Z", undefined)).toBe(true);
  });
  it("permite inserir linha que ainda não existe", () => {
    expect(versaoDesatualizada(null, null)).toBe(false);
  });
  it("não confunde uma nova versão do servidor com conteúdo digitado", () => {
    expect(serializarPayloadSemVersao({ profissional_id: "p1", dias: "10", updated_at: "v1" }))
      .toBe(serializarPayloadSemVersao({ profissional_id: "p1", dias: "10", updated_at: "v2" }));
  });
});
