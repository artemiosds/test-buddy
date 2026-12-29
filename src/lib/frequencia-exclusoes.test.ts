import { describe, expect, it } from "vitest";
import {
  detalhesComExclusaoAdministrativa,
  detalhesComRestauracaoAdministrativa,
  ehExclusaoAdministrativa,
  lerMarcadorExclusaoContratado,
  podeAlterarExclusaoAdministrativa,
  serializarMarcadorExclusaoContratado,
} from "./frequencia-exclusoes";

describe("exclusão administrativa por competência", () => {
  it("preserva os detalhes originais", () => {
    const result = detalhesComExclusaoAdministrativa({ observacao: "legado" }, "motivo", "master", "agora");
    expect(result.observacao).toBe("legado");
    expect(ehExclusaoAdministrativa(result)).toBe(true);
  });
  it("remove o marcador ao restaurar, sem apagar o histórico", () => {
    const excluida = detalhesComExclusaoAdministrativa({}, "motivo", "master", "antes");
    const result = detalhesComRestauracaoAdministrativa(excluida, "master", "depois");
    expect(ehExclusaoAdministrativa(result)).toBe(false);
    expect(result.motivo_exclusao).toBe("motivo");
  });
  it("só permite mudanças em competência e folha abertas para correção", () => {
    expect(podeAlterarExclusaoAdministrativa("aberta", "rascunho")).toBe(true);
    expect(podeAlterarExclusaoAdministrativa("em_processamento", "rascunho")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("encerrada", "rascunho")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("aberta", "aprovada")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("aberta", "rascunho", "aprovada")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("aberta", "rascunho", "APROVADO")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("aberta", "rascunho", "aprovadas")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("aberta", "indisponivel")).toBe(false);
    expect(podeAlterarExclusaoAdministrativa("aberta", "")).toBe(false);
  });
});

describe("marcador de exclusão de Contratados", () => {
  it("serializa e lê o motivo preservando a justificativa original", () => {
    const original = "Justificativa anterior da devolução";
    const serializado = serializarMarcadorExclusaoContratado("motivo administrativo", original, "master", "agora");
    const lido = lerMarcadorExclusaoContratado(serializado);
    expect(lido?.motivo_exclusao).toBe("motivo administrativo");
    expect(lido?.justificativa_original).toBe(original);
    expect(lido?.exclusao_por).toBe("master");
  });

  it("ignora textos comuns e JSON inválido", () => {
    expect(lerMarcadorExclusaoContratado("Devolvida por falta de documento")).toBeNull();
    expect(lerMarcadorExclusaoContratado("{invalido")).toBeNull();
    expect(lerMarcadorExclusaoContratado(null)).toBeNull();
  });

  it("não confunde outro objeto JSON com exclusão administrativa", () => {
    expect(lerMarcadorExclusaoContratado(JSON.stringify({ motivo: "qualquer" }))).toBeNull();
  });
});
