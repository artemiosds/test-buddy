import { describe, expect, it } from "vitest";
import {
  alternarFavorito,
  correspondeBusca,
  interpretarPreferencias,
  normalizarBusca,
  registrarRecente,
  secoesDoSeletor,
  situacaoCompetencia,
  situacaoEnvioFolha,
} from "./frequency-context-bar-utils";

describe("situacaoCompetencia", () => {
  it("competência encerrada/arquivada é FECHADA mesmo com folha aprovada", () => {
    expect(situacaoCompetencia("encerrada", ["aprovada"]).label).toBe("FECHADA");
    expect(situacaoCompetencia("arquivada", []).label).toBe("FECHADA");
  });

  it("deriva APROVADA/ENVIADA das folhas da unidade", () => {
    expect(situacaoCompetencia("aberta", ["aprovada", "arquivada"]).label).toBe("APROVADA");
    expect(situacaoCompetencia("aberta", ["enviada", "aprovada"]).label).toBe("ENVIADA");
    expect(situacaoCompetencia("aberta", ["enviada", "rascunho"]).label).toBe(
      "ENVIADA PARCIAL 1/2",
    );
  });

  it("sem folhas consultáveis usa só o status cadastrado, sem inventar envio", () => {
    expect(situacaoCompetencia("aberta", null).label).toBe("ABERTA");
    expect(situacaoCompetencia("aberta", []).label).toBe("ABERTA");
    expect(situacaoCompetencia("em_processamento", null).label).toBe("EM PROCESSAMENTO");
    expect(situacaoCompetencia("aberta", ["rascunho"]).label).toBe("ABERTA");
    expect(situacaoCompetencia("aberta", ["devolvida"]).label).toBe("COM PENDÊNCIA");
  });
});

describe("situacaoEnvioFolha", () => {
  it("distingue sem folha, rascunho, parcial, enviada e aprovada", () => {
    expect(situacaoEnvioFolha(null)).toBeNull();
    expect(situacaoEnvioFolha([])?.label).toBe("SEM FOLHA");
    expect(situacaoEnvioFolha(["rascunho"])?.label).toBe("RASCUNHO");
    expect(situacaoEnvioFolha(["enviada", "rascunho"])?.label).toBe("ENVIADA PARCIAL 1/2");
    expect(situacaoEnvioFolha(["em_analise"])?.label).toBe("ENVIADA");
    expect(situacaoEnvioFolha(["aprovada"])?.label).toBe("APROVADA");
    expect(situacaoEnvioFolha(["rejeitada"])?.label).toBe("COM PENDÊNCIA");
  });
});

describe("busca e preferências locais", () => {
  it("busca ignora acento e caixa", () => {
    expect(normalizarBusca("  Farmácia ")).toBe("farmacia");
    expect(correspondeBusca("farmacia", "FARMÁCIA CENTRAL")).toBe(true);
    expect(correspondeBusca("ubs", "FARMÁCIA CENTRAL")).toBe(false);
    expect(correspondeBusca("", "qualquer")).toBe(true);
  });

  it("preferências inválidas voltam vazias e recentes têm limite", () => {
    expect(interpretarPreferencias(null).unidadesFavoritas).toEqual([]);
    expect(interpretarPreferencias("{quebrado").unidadesRecentes).toEqual([]);
    const prefs = interpretarPreferencias(
      JSON.stringify({
        unidadesFavoritas: ["a", "a", 1],
        unidadesRecentes: ["1", "2", "3", "4", "5", "6"],
        setoresFavoritos: { u1: ["s1"], u2: "x" },
      }),
    );
    expect(prefs.unidadesFavoritas).toEqual(["a"]);
    expect(prefs.unidadesRecentes).toHaveLength(5);
    expect(prefs.setoresFavoritos).toEqual({ u1: ["s1"] });
  });

  it("recente vai para o topo sem duplicar e favorito alterna", () => {
    expect(registrarRecente(["a", "b"], "b")).toEqual(["b", "a"]);
    expect(alternarFavorito(["a"], "b")).toEqual(["a", "b"]);
    expect(alternarFavorito(["a", "b"], "a")).toEqual(["b"]);
  });

  it("seções não repetem item e a busca vira lista única", () => {
    const itens = [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }];
    const secoes = secoesDoSeletor(itens, ["2"], ["2", "3"], "", () => true, "TODAS");
    expect(secoes.map((s) => [s.titulo, s.itens.map((i) => i.id)])).toEqual([
      ["FAVORITAS", ["2"]],
      ["ÚLTIMAS USADAS", ["3"]],
      ["TODAS", ["1", "4"]],
    ]);
    const busca = secoesDoSeletor(itens, ["2"], [], "x", (i) => i.id === "4", "TODAS");
    expect(busca).toEqual([{ titulo: "RESULTADO DA BUSCA", itens: [{ id: "4" }] }]);
  });
});
