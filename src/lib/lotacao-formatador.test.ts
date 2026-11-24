import { describe, expect, it } from "vitest";
import { dadosLotacaoExportacao, extrairSiglaOuNome, lotacaoDoItem, resolverLotacaoCurta } from "./lotacao-formatador";
describe("lotação de exportação", () => {
  const unidades = [{id:"a",nome:"Centro Especializado",sigla:"CER II"},{id:"b",nome:"Hospital",sigla:"HMO"},{id:"c",nome:"Atenção Básica",sigla:"AB",tipo_unidade:"UBS"}];
  it("prioriza sigla cadastrada", () => expect(resolverLotacaoCurta({unidadeSigla:" CER II ",unidadeNome:"Centro Especializado",setorSigla:"FISIO"})).toBe("CER II"));
  it("mantém nome completo sem sigla", () => expect(resolverLotacaoCurta({unidadeNome:"Centro de Atendimento Especializado",unidadeSigla:" "})).toBe("Centro de Atendimento Especializado"));
  it("prioriza setor de Atenção Básica inclusive sem sigla", () => {
    expect(resolverLotacaoCurta({isAtencaoBasica:true,setorSigla:"UBSF-01",unidadeSigla:"AB"})).toBe("UBSF-01");
    expect(resolverLotacaoCurta({isAtencaoBasica:true,setorNome:"Unidade Fluvial",unidadeSigla:"AB"})).toBe("Unidade Fluvial");
  });
  it("extrai siglas sem cortar hífen interno", () => {
    expect(extrairSiglaOuNome("CER II — CENTRO ESPECIALIZADO")).toBe("CER II");
    expect(extrairSiglaOuNome("UBSF-01 – Unidade Fluvial")).toBe("UBSF-01");
    expect(extrairSiglaOuNome("UBSF-01")).toBe("UBSF-01");
    expect(extrairSiglaOuNome("Centro - Unidade Norte")).toBe("Centro - Unidade Norte");
  });
  it("separa unidades na visão global", () => {
    expect(resolverLotacaoCurta(dadosLotacaoExportacao({unidade_id:"a"},null,unidades))).toBe("CER II");
    expect(resolverLotacaoCurta(dadosLotacaoExportacao({unidade_id:"b"},null,unidades))).toBe("HMO");
  });
  it("preserva unidade da folha histórica", () => {
    const p={unidade_id:"b",setor_id:"s",setor:"Outro",setor_sigla:"OUT"};
    expect(resolverLotacaoCurta(dadosLotacaoExportacao(p,{unidade_id:"a"},unidades))).toBe("CER II");
    expect(resolverLotacaoCurta(dadosLotacaoExportacao(p,{export_unidade_id:"a"},unidades))).toBe("CER II");
    expect(resolverLotacaoCurta(dadosLotacaoExportacao(p,null,unidades,"a"))).toBe("CER II");
  });
  it("confere os IDs antes de aproveitar sigla do setor", () => {
    const p={unidade_id:"c",setor_id:"s",setor:"Unidade Fluvial"};
    expect(resolverLotacaoCurta(dadosLotacaoExportacao(p,null,unidades,null,{unidade_id:"c",setor_id:"t",setor_sigla:"ERR"}))).toBe("Unidade Fluvial");
    expect(resolverLotacaoCurta(dadosLotacaoExportacao(p,null,unidades,null,{unidade_id:"c",setor_id:"s",setor_sigla:"UBSF-01"}))).toBe("UBSF-01");
  });
  it("não usa cabeçalho global como lotação", () => expect(lotacaoDoItem({profissional:{},lotacao:{}},"TODAS AS UNIDADES")).toBe("-"));
  it("preserva compatibilidade legada", () => expect(lotacaoDoItem({profissional:{setor:"CER II — CENTRO ESPECIALIZADO"}},"Hospital")).toBe("CER II"));
});
