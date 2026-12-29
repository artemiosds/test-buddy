import { describe, expect, it } from "vitest";
import {
  ajustarModeloAoEscopo,
  nomeModeloValido,
  podeGerarModeloRelatorio,
  sanitizarConfiguracaoModelo,
  todasColunasRelatorio,
} from "./relatorios-modelos";

describe("modelos salvos de relatório — regras puras", () => {
  it("sanitiza JSON inválido para padrões seguros", () => {
    const c = sanitizarConfiguracaoModelo({ tipo: "x", formato: "exe", colunas: ["cpf"] });
    expect(c.tipo).toBe("all");
    expect(c.formato).toBe("xlsx");
    expect(c.colunas).toEqual(todasColunasRelatorio());
    expect(sanitizarConfiguracaoModelo(null).competenciaId).toBe("all");
  });

  it("mantém só colunas conhecidas, na ordem da tela e sem duplicar", () => {
    const c = sanitizarConfiguracaoModelo({ colunas: ["faltas", "unidade", "faltas", "zzz"] });
    expect(c.colunas).toEqual(["unidade", "faltas"]);
  });

  it("usuário restrito não abre unidade fora do escopo pelo modelo", () => {
    const config = sanitizarConfiguracaoModelo({ unidadeId: "unidade-de-outro" });
    const { config: ajustada, ajustes } = ajustarModeloAoEscopo(config, {
      isMaster: false,
      unidadesPermitidas: ["minha-unidade"],
      unidadePadraoId: "minha-unidade",
      locked: true,
    });
    expect(ajustada.unidadeId).toBe("minha-unidade");
    expect(ajustes).toHaveLength(1);
  });

  it("GESTOR amplo (sem vínculo restritivo) não é cortado", () => {
    const config = sanitizarConfiguracaoModelo({ unidadeId: "qualquer" });
    const { config: ajustada, ajustes } = ajustarModeloAoEscopo(config, {
      isMaster: false,
      unidadesPermitidas: [],
      unidadePadraoId: null,
      locked: false,
    });
    expect(ajustada.unidadeId).toBe("qualquer");
    expect(ajustes).toEqual([]);
  });

  it("modelo de todas as unidades cai para a unidade de quem é travado nela", () => {
    const config = sanitizarConfiguracaoModelo({ unidadeId: "all" });
    const { config: ajustada } = ajustarModeloAoEscopo(config, {
      isMaster: false,
      unidadesPermitidas: ["minha-unidade"],
      unidadePadraoId: "minha-unidade",
      locked: true,
    });
    expect(ajustada.unidadeId).toBe("minha-unidade");
  });

  it("gerar exige permissão de exportação; nome tem tamanho válido", () => {
    expect(podeGerarModeloRelatorio({ isMaster: false, canExport: false })).toBe(false);
    expect(podeGerarModeloRelatorio({ isMaster: false, canExport: true })).toBe(true);
    expect(podeGerarModeloRelatorio({ isMaster: true, canExport: false })).toBe(true);
    expect(nomeModeloValido(" a ")).toBe(false);
    expect(nomeModeloValido("Fechamento do mês")).toBe(true);
  });
});
