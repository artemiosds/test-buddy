import { describe, expect, it } from "vitest";
import {
  formatarCpfPontuado, nomeArquivoFopag, nomeArquivoPisoFinal,
  nomeArquivoPrestadoresOficial, nomeMaiusculas, parseCompetenciaPiso,
} from "./piso-nomes-arquivos";

describe("nomes oficiais dos arquivos do Piso (guia operacional)", () => {
  it("gera os 3 nomes exatos a partir da competência ISO", () => {
    expect(nomeArquivoFopag("2026-12")).toBe("CALCULO_PISO_FOPAG_12_2026.xlsx");
    expect(nomeArquivoPrestadoresOficial("2026-12"))
      .toBe("PRESTADORES_ENFERMAGEM_DEZEMBRO_2026_COMPLETO.xlsx");
    expect(nomeArquivoPisoFinal("2026-12"))
      .toBe("piso-enfermagem (12) - DEZEMBRO 2026.xlsx");
  });

  it("aceita competência brasileira e textual, março sem acento no nome", () => {
    expect(nomeArquivoFopag("03/2026")).toBe("CALCULO_PISO_FOPAG_03_2026.xlsx");
    expect(nomeArquivoPrestadoresOficial("Março 2026"))
      .toBe("PRESTADORES_ENFERMAGEM_MARCO_2026_COMPLETO.xlsx");
    expect(nomeArquivoPisoFinal("julho/2026"))
      .toBe("piso-enfermagem (07) - JULHO 2026.xlsx");
  });

  it("sem competência reconhecível não inventa mês", () => {
    expect(parseCompetenciaPiso("")).toBeNull();
    expect(parseCompetenciaPiso("competência atual")).toBeNull();
    expect(nomeArquivoFopag(null)).toBe("CALCULO_PISO_FOPAG_MM_AAAA.xlsx");
    expect(nomeArquivoPisoFinal(undefined)).toBe("piso-enfermagem (MM) - MES AAAA.xlsx");
  });

  it("CPF da FOPAG sai com pontuação e zero à esquerda recuperado", () => {
    expect(formatarCpfPontuado("01234567890")).toBe("012.345.678-90");
    expect(formatarCpfPontuado("1234567890")).toBe("012.345.678-90");
    expect(formatarCpfPontuado("012.345.678-90")).toBe("012.345.678-90");
    expect(formatarCpfPontuado("")).toBe("");
  });

  it("nome do profissional em maiúsculas", () => {
    expect(nomeMaiusculas("Maria da Conceição")).toBe("MARIA DA CONCEIÇÃO");
    expect(nomeMaiusculas(null)).toBe("");
  });
});
