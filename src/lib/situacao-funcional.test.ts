import { describe, it, expect } from "vitest";
import {
  derivarSituacao,
  derivarAlertas,
  derivarElegibilidadePiso,
  contarSituacoes,
  grupoSituacao,
  overrideSituacaoFolha,
  situacaoExigePeriodo,
  VALORES_DO_GRUPO,
  DISPONIVEL_STATUS,
  expressaoFiltroSituacao,
  valoresDoFiltroSituacao,
} from "./situacao-funcional";

const base = {
  id: "1",
  cpf: "12345678909",
  cargo: "Enfermeiro",
  funcao: "Assistencial",
  setor: "UTI",
  banco: "001",
  agencia: "1234",
  conta_corrente: "56789-0",
  situacao_funcional: "ativo",
};

describe("situacao-funcional", () => {
  it("deriva situação a partir de campos existentes e normaliza caixa, espaço e acentos", () => {
    expect(derivarSituacao({ id: "1", situacao_funcional: "ferias" })).toBe("ferias");
    expect(derivarSituacao({ id: "1", status: "licenca" })).toBe("licenca");
    expect(derivarSituacao({ id: "1", situacao_funcional: " FÉRIAS " })).toBe("ferias");
    expect(derivarSituacao({ id: "1", situacao_funcional: "  Afastado por Laudo  " })).toBe("afastado_laudo");
    expect(derivarSituacao({ id: "1", situacao_funcional: "Falta informada ao RH" })).toBe("falta_pad");
    expect(derivarSituacao({ id: "1", situacao_funcional: " ", status: "desligado" })).toBe("desligado");
    expect(derivarSituacao({ id: "1" })).toBe("ativo");
  });

  it("filtra Ativos pelo vínculo vigente e usa status apenas quando situação é nula", () => {
    expect(valoresDoFiltroSituacao("ativo")).toEqual(["ativo", "ferias", "licenca_premio"]);
    const expr = expressaoFiltroSituacao(["ativo"]) ?? "";
    expect(expr).toContain("situacao_funcional.in.(ativo,ferias,licenca_premio)");
    expect(expr).toContain("and(situacao_funcional.is.null,status.in.(ativo,ferias,licenca_premio))");
    expect(expr).not.toContain("situacao_funcional.eq.");
  });

  it("filtra Disponível para escala com situação exata, sem expandir o grupo Ativo", () => {
    const expr = expressaoFiltroSituacao(DISPONIVEL_STATUS, false) ?? "";
    expect(expr).toBe(
      "situacao_funcional.in.(ativo),and(situacao_funcional.is.null,status.in.(ativo))",
    );
    expect(expr).not.toContain("ferias");
    expect(expr).not.toContain("licenca_premio");
    expect(expr).not.toContain("situacao_funcional.eq.");
  });

  it("retorna null quando não há situações para filtrar", () => {
    expect(expressaoFiltroSituacao([])).toBeNull();
  });

  it("reconhece disposição sem vigência e consolida como afastado", () => {
    expect(derivarSituacao({ id: "1", situacao_funcional: "disposicao" })).toBe("disposicao");
    expect(derivarSituacao({ id: "1", situacao_funcional: "Servidor(a) à Disposição da Administração Pública" })).toBe("disposicao");
    expect(situacaoExigePeriodo("disposicao")).toBe(false);
    expect(grupoSituacao("disposicao")).toBe("afastado");
    expect(VALORES_DO_GRUPO.afastado).toContain("disposicao");
    expect(overrideSituacaoFolha({ id: "1", situacao_funcional: "disposicao" })).toBe("Servidor(a) à Disposição da Administração Pública");
    expect(contarSituacoes([{ ...base, situacao_funcional: "disposicao" }]).afastados).toBe(1);
  });

  it("classifica exoneração a pedido como desligamento sem vigência", () => {
    expect(derivarSituacao({ id: "1", situacao_funcional: "exoneracao_pedido" })).toBe("exoneracao_pedido");
    expect(derivarSituacao({ id: "1", situacao_funcional: "Exoneração a Pedido" })).toBe("exoneracao_pedido");
    expect(situacaoExigePeriodo("exoneracao_pedido")).toBe(false);
    expect(grupoSituacao("exoneracao_pedido")).toBe("desligado");
    expect(VALORES_DO_GRUPO.desligado).toContain("exoneracao_pedido");
    expect(contarSituacoes([{ ...base, situacao_funcional: "exoneracao_pedido" }]).desligados).toBe(1);
    expect(derivarElegibilidadePiso({ ...base, situacao_funcional: "exoneracao_pedido" })).toBe("nao_elegivel");
  });

  it("aponta alertas cadastrais", () => {
    const alertas = derivarAlertas({ id: "1", cpf: null, cargo: null });
    expect(alertas).toContain("sem_cpf");
    expect(alertas).toContain("sem_cargo");
  });

  it("não cobra dados bancários de servidor efetivo", () => {
    const efetivo = derivarAlertas({ id: "1", vinculo_natureza: "efetivo" });
    expect(efetivo).not.toContain("sem_banco");
    expect(efetivo).not.toContain("sem_agencia");
    expect(efetivo).not.toContain("sem_conta");
    const contratado = derivarAlertas({ id: "2", vinculo_natureza: "temporario" });
    expect(contratado).toContain("sem_banco");
    expect(contratado).toContain("sem_agencia");
    expect(contratado).toContain("sem_conta");
  });

  it("unidade sem setor não gera pendência de lotação", () => {
    expect(derivarAlertas({ id: "1", unidade_id: "u1", setor_id: null })).not.toContain(
      "sem_lotacao",
    );
  });


  it("elegibilidade ao piso: enfermeiro sem pendências = elegível", () => {
    expect(derivarElegibilidadePiso(base)).toBe("elegivel");
  });

  it("elegibilidade: cargo fora de enfermagem = não elegível", () => {
    expect(derivarElegibilidadePiso({ ...base, cargo: "Motorista" })).toBe("nao_elegivel");
  });

  it("elegibilidade: enfermeiro em férias = revisar", () => {
    expect(derivarElegibilidadePiso({ ...base, situacao_funcional: "ferias" })).toBe("revisar");
  });

  it("contarSituacoes soma corretamente", () => {
    const r = contarSituacoes([
      base,
      { ...base, id: "2", situacao_funcional: "ferias" },
      { ...base, id: "3", situacao_funcional: "desligado" },
    ]);
    expect(r.total).toBe(3);
    expect(r.ativos).toBe(1);
    expect(r.ferias).toBe(1);
    expect(r.desligados).toBe(1);
  });
});
