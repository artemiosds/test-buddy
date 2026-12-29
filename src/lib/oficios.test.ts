import { describe, expect, it } from "vitest";
import {
  numeroFormatado,
  prazoVencido,
  rotuloEmissor,
  validarOficio,
} from "./oficios";

describe("numeroFormatado", () => {
  it("formata com 3 dígitos e ano", () => {
    expect(numeroFormatado(1, 2027)).toBe("001/2027");
    expect(numeroFormatado(42, 2026)).toBe("042/2026");
    expect(numeroFormatado(1234, 2026)).toBe("1234/2026");
  });
  it("rascunho não tem número", () => {
    expect(numeroFormatado(null, null)).toBe("SEM NÚMERO");
  });
});

describe("validarOficio", () => {
  it("assunto e destinatário são obrigatórios", () => {
    expect(validarOficio("", "PREFEITURA")).not.toBeNull();
    expect(validarOficio("SOLICITAÇÃO DE MATERIAL", "")).not.toBeNull();
    expect(validarOficio("SOLICITAÇÃO DE MATERIAL", "PREFEITURA")).toBeNull();
  });
});

describe("rotuloEmissor", () => {
  it("secretaria é sequência geral; unidade usa sigla/nome em caixa alta", () => {
    expect(rotuloEmissor({ tipo: "secretaria", unidade_nome: "CER II" })).toBe("SECRETARIA");
    expect(
      rotuloEmissor({ tipo: "unidade", unidade_nome: "Centro de Reabilitação", unidade_sigla: "cer ii" }),
    ).toBe("CER II");
  });
});

describe("prazoVencido", () => {
  it("só emitido aguardando resposta com prazo passado", () => {
    const base = { situacao: "emitido" as const, acompanhamento: "aguardando_resposta" as const };
    expect(prazoVencido({ ...base, prazo_resposta: "2026-12-01" }, "2026-12-29")).toBe(true);
    expect(prazoVencido({ ...base, prazo_resposta: "2027-01-10" }, "2026-12-29")).toBe(false);
    expect(
      prazoVencido(
        { situacao: "emitido", acompanhamento: "respondido", prazo_resposta: "2026-12-01" },
        "2026-12-29",
      ),
    ).toBe(false);
    expect(prazoVencido({ ...base, prazo_resposta: null }, "2026-12-29")).toBe(false);
  });
});
