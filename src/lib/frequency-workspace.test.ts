import { describe, expect, it } from "vitest";
import { countVisibleFrequencySheets, frequencyContextSearch, frequencySheetTarget, frequencyTabSearch, frequencyWorkspaceSearchSchema, matchesFrequencyQuickView, resolveFrequencyLookupState, resolveFrequencySheetLookupState, resolveWorkspaceUnit } from "./frequency-workspace";

const competenciaId = "00000000-0000-4000-8000-000000000001";
const unidadeId = "00000000-0000-4000-8000-000000000002";
const setores = ["00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004"];
describe("contexto da Gestão de Frequências", () => {
  it("preserva competência, unidade e seleção múltipla entre folhas", () => {
    expect(frequencyTabSearch("contratados", { competenciaId, unidadeId, setores })).toEqual({ aba: "contratados", competenciaId, unidadeId, setores });
  });
  it("mantém URLs antigas com setorId único", () => {
    expect(frequencyWorkspaceSearchSchema.parse({ competenciaId, unidadeId, setorId: setores[0] }).setorId).toBe(setores[0]);
  });
  it("descarta setores na visão consolidada", () => {
    expect(frequencyTabSearch("efetivos", { competenciaId, unidadeId: "all", setores }).setores).toBeUndefined();
  });
  it("não encaminha valores inválidos ou parâmetros arbitrários aos painéis", () => {
    const search = frequencyWorkspaceSearchSchema.parse({ aba: "apagar", unidadeId: "invalido", competenciaId: "invalido", setores: ["invalido"], permissao: "MASTER" });
    expect(search).toEqual({ aba: undefined, unidadeId: undefined, competenciaId: undefined, setores: undefined });
  });
});

describe("destino das folhas a partir da Visão geral", () => {
  it("abre Efetivos na tela específica mantendo competência, unidade do cartão e setores válidos", () => {
    expect(frequencySheetTarget("efetivos", { competenciaId, unidadeId, setores })).toEqual({
      to: "/frequencia/efetivos",
      search: { competenciaId, unidadeId, setores },
    });
  });

  it("abre Contratados na tela específica mantendo o contexto selecionado", () => {
    expect(frequencySheetTarget("contratados", { competenciaId, unidadeId })).toEqual({
      to: "/frequencia/contratados",
      search: { competenciaId, unidadeId, setores: undefined },
    });
  });

  it("não carrega filtros de setor para uma visão consolidada", () => {
    expect(frequencySheetTarget("efetivos", { competenciaId, unidadeId: "all", setores })).toEqual({
      to: "/frequencia/efetivos",
      search: { competenciaId, unidadeId: "all", setores: undefined },
    });
  });
});

describe("atualização do contexto compartilhado", () => {
  it("preserva aba e competência, mas limpa setores ao trocar unidade", () => {
    const current = {
      aba: "efetivos" as const,
      competenciaId,
      unidadeId,
      setorId: setores[0],
      setores,
    };
    expect(frequencyContextSearch(current, { unidadeId: "00000000-0000-4000-8000-000000000005" })).toEqual({
      aba: "efetivos",
      competenciaId,
      unidadeId: "00000000-0000-4000-8000-000000000005",
    });
  });


  it("limpa os setores quando remove uma unidade inválida", () => {
    const current = { aba: "efetivos" as const, competenciaId, unidadeId, setores };
    expect(frequencyContextSearch(current, { unidadeId: undefined })).toEqual({
      aba: "efetivos",
      competenciaId,
    });
  });

  it("preserva seleção de setor ao alterar somente a competência", () => {
    const current = { aba: "contratados" as const, competenciaId, unidadeId, setores };
    const novaCompetencia = "00000000-0000-4000-8000-000000000006";
    expect(frequencyContextSearch(current, { competenciaId: novaCompetencia })).toEqual({
      ...current,
      competenciaId: novaCompetencia,
    });
  });
});


describe("unidade preferida no escopo autorizado", () => {
  it("preserva a última unidade selecionada de um perfil com múltiplas unidades", () => {
    expect(resolveWorkspaceUnit(unidadeId, false, [unidadeId, "00000000-0000-4000-8000-000000000005"], []))
      .toBe(unidadeId);
  });

  it("usa a primeira unidade autorizada apenas quando a seleção salva não é mais válida", () => {
    expect(resolveWorkspaceUnit("00000000-0000-4000-8000-000000000006", false, [unidadeId], []))
      .toBe(unidadeId);
  });

  it("mantém unidade salva disponível para perfil global ou inicia em todas", () => {
    expect(resolveWorkspaceUnit(unidadeId, true, [], [unidadeId, setores[0]])).toBe(unidadeId);
    expect(resolveWorkspaceUnit(null, true, [], [unidadeId])).toBe("all");
  });
});

describe("filtros rápidos da visão geral de frequências", () => {
  const folhas = [
    { freq: { id: "folha-1" } },
    { freq: null },
  ];
  const pendencias = new Map([
    ["folha-1", 2],
  ]);

  it("mantém todas as unidades na visão padrão", () => {
    expect(matchesFrequencyQuickView(folhas, "todas", pendencias)).toBe(true);
  });

  it("separa unidades com folhas iniciadas e sem folhas iniciadas", () => {
    expect(matchesFrequencyQuickView(folhas, "com_folhas", pendencias)).toBe(true);
    expect(matchesFrequencyQuickView([{ freq: null }], "sem_folhas", pendencias)).toBe(true);
    expect(matchesFrequencyQuickView(folhas, "sem_folhas", pendencias)).toBe(false);
  });

  it("localiza somente unidades com pendências registradas nas folhas", () => {
    expect(matchesFrequencyQuickView(folhas, "com_pendencias", pendencias)).toBe(true);
    expect(matchesFrequencyQuickView([{ freq: { id: "folha-2" } }], "com_pendencias", pendencias)).toBe(false);
  });

  it("não classifica unidade sem folha como pendente", () => {
    expect(matchesFrequencyQuickView([{ freq: null }], "com_pendencias", pendencias)).toBe(false);
  });
});

describe("contagem de folhas visíveis no painel geral", () => {
  it("respeita os tipos de folha que permanecem visíveis após o filtro", () => {
    const efetivosVisiveis = [{ folhas: [{ freq: { id: "efetivos-1" } }] }];
    const contratadosVisiveis = [{ folhas: [{ freq: { id: "contratados-1" } }] }];
    const todosVisiveis = [{ folhas: [{ freq: { id: "efetivos-1" } }, { freq: { id: "contratados-1" } }] }];

    expect(countVisibleFrequencySheets(efetivosVisiveis)).toBe(1);
    expect(countVisibleFrequencySheets(contratadosVisiveis)).toBe(1);
    expect(countVisibleFrequencySheets(todosVisiveis)).toBe(2);
  });

  it("não contabiliza tipos sem folha nem unidades fora do resultado visível", () => {
    const gruposVisiveis = [
      { folhas: [{ freq: { id: "folha-iniciada" } }, { freq: null }] },
      { folhas: [{ freq: null }] },
    ];

    expect(countVisibleFrequencySheets(gruposVisiveis)).toBe(1);
    expect(countVisibleFrequencySheets([])).toBe(0);
  });
});


describe("estados de consulta da Visão Geral de Frequências", () => {
  it("diferencia carregamento, erro e consulta concluída", () => {
    expect(resolveFrequencyLookupState(true, false)).toBe("loading");
    expect(resolveFrequencyLookupState(false, true)).toBe("error");
    expect(resolveFrequencyLookupState(false, false)).toBe("ready");
  });

  it("só classifica uma folha como não iniciada após sucesso sem registro", () => {
    expect(resolveFrequencySheetLookupState({
      isLoading: true,
      isError: false,
      hasFrequency: false,
    })).toBe("loading");
    expect(resolveFrequencySheetLookupState({
      isLoading: false,
      isError: true,
      hasFrequency: false,
    })).toBe("error");
    expect(resolveFrequencySheetLookupState({
      isLoading: false,
      isError: false,
      hasFrequency: true,
    })).toBe("started");
    expect(resolveFrequencySheetLookupState({
      isLoading: false,
      isError: false,
      hasFrequency: false,
    })).toBe("not_started");
  });

  it("prioriza a falha mesmo quando há dados antigos em cache", () => {
    expect(resolveFrequencySheetLookupState({
      isLoading: false,
      isError: true,
      hasFrequency: true,
    })).toBe("error");
  });
});
