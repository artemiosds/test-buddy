import { describe, expect, it } from "vitest";
import { montarLinhaTempoProfissional } from "./linha-tempo-profissional";
import type { HistoricoEvento } from "./dossie";

const evento = (parcial: Partial<HistoricoEvento>): HistoricoEvento => ({
  id: "e1", tipo_evento: "transferencia", data_inicio: "2026-06-01", data_fim: null,
  motivo: null, observacoes: null, documento_referencia: null,
  unidade_novo_id: "u2", unidade_anterior_id: "u1", setor_novo_id: null, setor_anterior_id: null,
  cargo_novo_id: null, cargo_anterior_id: null, funcao_novo_id: null, funcao_anterior_id: null,
  vinculo_novo_id: null, vinculo_anterior_id: null, ...parcial,
});
const nomes = {
  unidades: new Map([["u2", "UBS Central"]]), setores: new Map<string, string>(),
  cargos: new Map<string, string>(), funcoes: new Map<string, string>(),
};

describe("montarLinhaTempoProfissional", () => {
  it("une atual, lotação, folha e afastamento em ordem decrescente", () => {
    const itens = montarLinhaTempoProfissional({
      historico: [evento({})], nomes, hoje: "2026-12-28",
      folhas: [
        { id: "f1", ano: 2026, mes: 11, tipo: "efetivos", unidadeNome: "UBS Central", statusFolha: "aprovada", diasTrabalhados: 20, ferias: 10 },
        { id: "f2", ano: 2026, mes: 11, tipo: "efetivos", unidadeNome: "UBS Central", statusFolha: "aprovada", diasTrabalhados: 5 },
      ],
      atual: { unidadeNome: "UBS Central", setorNome: null, cargoNome: "Enfermeiro", funcaoNome: null, cargaHorariaSemanal: 40, status: "ativo", situacaoFuncional: null, dataAdmissao: "2020-01-10" },
    });
    expect(itens.map((i) => i.categoria)).toEqual(["atual", "afastamento", "folha", "lotacao"]);
    expect(itens[0].detalhe).toContain("Sem setor (normal");
    expect(itens[0].detalhe).toContain("Carga semanal atual: 40h");
    expect(itens.filter((i) => i.categoria === "folha")).toHaveLength(1);
    expect(itens.find((i) => i.categoria === "lotacao")?.detalhe).toContain("UBS Central");
  });

  it("sem histórico nem folhas mostra só a situação atual, sem inventar", () => {
    const itens = montarLinhaTempoProfissional({
      historico: [], nomes, folhas: [], hoje: "2026-12-28",
      atual: { unidadeNome: null, setorNome: null, cargoNome: null, funcaoNome: null, cargaHorariaSemanal: null, status: null, situacaoFuncional: null, dataAdmissao: null },
    });
    expect(itens).toHaveLength(1);
    expect(itens[0].detalhe).toContain("Carga semanal não informada");
  });
});
