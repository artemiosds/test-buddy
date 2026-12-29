import { describe, expect, it } from "vitest";
import { podeConfirmarPreAprovacao, resumirPreAprovacao, type EstadoConfirmacaoPreAprovacao } from "./resumo-pre-aprovacao";

describe("resumo da pré-conferência de aprovações", () => {
  it("soma quantidades de Efetivos respeitando números no formato pt-BR", () => {
    const resumo = resumirPreAprovacao([
      { dias_trabalhados: "30", faltas_injustificadas: "1", faltas_justificadas: "2", atestado: "2", he_50: "1.250,5", he_100: "2", adicional_noturno: "3" },
      { dias_trabalhados: "20", faltas_injustificadas: "0", atestado: "0", he_50: "0", he_100: "1", adicional_noturno: "0" },
    ]);
    expect(resumo).toEqual({
      profissionais: 2, diasTrabalhados: 50, faltas: 3, atestados: 2,
      he50: 1250.5, he100: 3, adicionalNoturno: 3, zerados: 0,
    });
  });

  it("aceita os campos de Contratados e identifica linhas zeradas", () => {
    const resumo = resumirPreAprovacao([
      { dias_trabalhados: "0", dias_falta: "0", atestado: "0", he_50: "0", he_100: "0", adn: "0", plantoes: "0", sobreaviso: "0", incentivo: "0" },
      { dias_trabalhados: "28", dias_falta: "2", atestado: "1", he_50: "4", he_100: "0", adn: "3", plantoes: "1" },
    ]);
    expect(resumo.profissionais).toBe(2);
    expect(resumo.faltas).toBe(2);
    expect(resumo.adicionalNoturno).toBe(3);
    expect(resumo.zerados).toBe(1);
  });


  it("não classifica marcadores textuais como Férias ou X como linha zerada", () => {
    const resumo = resumirPreAprovacao([
      { dias_trabalhados: "Férias", he_50: "0", he_100: "0" },
      { dias_trabalhados: "X", faltas_injustificadas: "0" },
      { dias_trabalhados: "0", he_50: "-", he_100: "—" },
    ]);
    expect(resumo.zerados).toBe(1);
  });

  it("retorna totais zero para lista vazia e não modifica registros", () => {
    const linhas = [{ dias_trabalhados: "12", he_50: "2" }];
    const copia = structuredClone(linhas);
    expect(resumirPreAprovacao([]).profissionais).toBe(0);
    resumirPreAprovacao(linhas);
    expect(linhas).toEqual(copia);
  });
});


describe("liberação da aprovação após a pré-conferência", () => {
  const estadoBase: EstadoConfirmacaoPreAprovacao = {
    precisaConferir: true,
    consultaConcluida: true,
    consultando: false,
    erro: false,
    quantidadeLinhas: 2,
    totalEsperado: 2,
  };

  it("libera somente quando a consulta terminou com linhas conferidas", () => {
    expect(podeConfirmarPreAprovacao(estadoBase)).toBe(true);
  });

  it("mantém bloqueada enquanto a consulta ainda não terminou", () => {
    expect(podeConfirmarPreAprovacao({
      ...estadoBase,
      consultaConcluida: false,
      consultando: true,
    })).toBe(false);
  });

  it("mantém bloqueada quando a consulta retorna erro, mesmo com dados anteriores", () => {
    expect(podeConfirmarPreAprovacao({
      ...estadoBase,
      erro: true,
      quantidadeLinhas: 2,
    })).toBe(false);
  });

  it("mantém bloqueada durante nova atualização, mesmo que exista resultado anterior", () => {
    expect(podeConfirmarPreAprovacao({
      ...estadoBase,
      consultando: true,
    })).toBe(false);
  });

  it("bloqueia resultado vazio quando a folha informa profissionais", () => {
    expect(podeConfirmarPreAprovacao({
      ...estadoBase,
      quantidadeLinhas: 0,
      totalEsperado: 4,
    })).toBe(false);
  });

  it("aceita resultado vazio somente quando o total esperado é explicitamente zero", () => {
    expect(podeConfirmarPreAprovacao({
      ...estadoBase,
      quantidadeLinhas: 0,
      totalEsperado: 0,
    })).toBe(true);
  });

  it("não exige a pré-conferência para ações que não sejam aprovação", () => {
    expect(podeConfirmarPreAprovacao({
      ...estadoBase,
      precisaConferir: false,
      consultaConcluida: false,
      consultando: true,
      erro: true,
      quantidadeLinhas: 0,
      totalEsperado: 10,
    })).toBe(true);
  });
});
