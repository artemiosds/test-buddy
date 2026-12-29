import { describe, expect, it, vi } from "vitest";
import {
  calcularProgressoRetificacao,
  indiceProximaPendencia,
  confirmarPersistenciaAntesDoReenvio,
  contarLinhasComApontamento,
  linhaTemApontamento,
  obterMotivoApontamento,
  rotuloEventoRetificacao,
  classificarEtapaCicloRetificacao,
} from "./frequencia-retificacao";

describe("linhaTemApontamento", () => {
  it("identifica status rejeitado real", () => {
    expect(linhaTemApontamento({ status_linha: "rejeitada" })).toBe(true);
    expect(linhaTemApontamento({ status: "rejeitada" })).toBe(true);
  });

  it("identifica status devolvido e com pendências nos vínculos que usam status da frequência", () => {
    expect(linhaTemApontamento({ status: "devolvida" })).toBe(true);
    expect(linhaTemApontamento({ status: "com_pendencias" })).toBe(true);
  });

  it("identifica observação explícita do avaliador", () => {
    expect(linhaTemApontamento({ status_linha: "pendente", observacao_analise: "Corrigir os dias." })).toBe(true);
    expect(linhaTemApontamento({ justificativa_devolucao: "Conferir escala." })).toBe(true);
  });

  it("não confunde uma linha comum pendente ou aprovada com apontamento", () => {
    expect(linhaTemApontamento({ status_linha: "pendente" })).toBe(false);
    expect(linhaTemApontamento({ status_linha: "aprovada" })).toBe(false);
    expect(linhaTemApontamento({ status_linha: "pendente", observacao_analise: "   " })).toBe(false);
    expect(linhaTemApontamento(null)).toBe(false);
  });

  it("ignora observações residuais quando a linha ou a folha está aprovada", () => {
    expect(linhaTemApontamento({
      status_linha: "aprovada",
      observacao_analise: "Apontamento antigo que permaneceu salvo.",
    })).toBe(false);
    expect(linhaTemApontamento({
      status: "aprovado",
      justificativa_devolucao: "Justificativa antiga.",
    })).toBe(false);
    expect(linhaTemApontamento({
      status_linha: "rejeitada",
      frequencia_status: "aprovada",
      observacao_analise: "Registro residual.",
    })).toBe(false);
  });

  it("conta somente linhas apontadas", () => {
    expect(contarLinhasComApontamento([
      { status_linha: "aprovada" },
      { status_linha: "pendente" },
      { status_linha: "rejeitada" },
      { observacao_analise: "Rever lançamento." },
    ])).toBe(2);
  });
});

describe("obterMotivoApontamento", () => {
  it("prioriza a justificativa de devolução e normaliza espaços", () => {
    expect(obterMotivoApontamento({
      justificativa_devolucao: "  Conferir a carga horária.  ",
      observacao_analise: "Observação secundária.",
    })).toBe("Conferir a carga horária.");
  });

  it("usa a observação da análise como alternativa e ignora valores vazios", () => {
    expect(obterMotivoApontamento({ observacao_analise: " Ajustar os dias. " })).toBe("Ajustar os dias.");
    expect(obterMotivoApontamento({ justificativa_devolucao: "  ", observacao_analise: " " })).toBeNull();
    expect(obterMotivoApontamento(null)).toBeNull();
  });
});

describe("rotuloEventoRetificacao", () => {
  it("distingue envio inicial, reenvio e resultado da nova análise", () => {
    expect(rotuloEventoRetificacao("devolvida")).toBe("Folha devolvida para correção");
    expect(rotuloEventoRetificacao("com_pendencias")).toBe("Folha devolvida com pendências");
    expect(rotuloEventoRetificacao("enviada", "rascunho")).toBe("Folha enviada para análise");
    expect(rotuloEventoRetificacao("enviada", "devolvida")).toBe("Folha reenviada para análise");
    expect(rotuloEventoRetificacao("em_analise")).toBe("Folha em nova análise");
    expect(rotuloEventoRetificacao("aprovada")).toBe("Nova análise concluída: folha aprovada");
  });
});

describe("confirmarPersistenciaAntesDoReenvio", () => {
  it("não executa flush quando não há alterações pendentes", async () => {
    const flush = vi.fn(async () => true);
    await expect(confirmarPersistenciaAntesDoReenvio(() => false, flush)).resolves.toBeUndefined();
    expect(flush).not.toHaveBeenCalled();
  });

  it("libera o reenvio somente quando flush confirma e a fila fica vazia", async () => {
    let pendente = true;
    const flush = vi.fn(async () => {
      pendente = false;
      return true;
    });
    await expect(confirmarPersistenciaAntesDoReenvio(() => pendente, flush)).resolves.toBeUndefined();
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("bloqueia o reenvio quando o servidor não confirma a gravação", async () => {
    const flush = vi.fn(async () => false);
    await expect(confirmarPersistenciaAntesDoReenvio(() => true, flush))
      .rejects.toThrow("A folha não foi reenviada");
  });

  it("bloqueia o reenvio quando a fila serial ainda tem uma gravação pendente", async () => {
    const flush = vi.fn(async () => true);
    await expect(confirmarPersistenciaAntesDoReenvio(() => true, flush, () => true))
      .rejects.toThrow("A folha não foi reenviada");
  });
});


describe("revisão assistida da retificação", () => {
  it("calcula o progresso somente entre os apontamentos do contexto atual", () => {
    expect(calcularProgressoRetificacao(["a", "b", "c"], new Set(["a", "fora"]))).toEqual({ total: 3, revisadas: 1, pendentes: 2 });
  });
  it("considera todas as pendências revisadas quando o conjunto foi confirmado", () => {
    expect(calcularProgressoRetificacao(["a", "b"], new Set(["a", "b"]))).toEqual({ total: 2, revisadas: 2, pendentes: 0 });
  });
  it("retorna zero de progresso quando não há apontamentos", () => {
    expect(calcularProgressoRetificacao([], new Set(["a"]))).toEqual({ total: 0, revisadas: 0, pendentes: 0 });
  });
  it("avança circularmente entre as pendências", () => {
    expect(indiceProximaPendencia(3, 0, 1)).toBe(1);
    expect(indiceProximaPendencia(3, 2, 1)).toBe(0);
  });
  it("volta circularmente e inicia corretamente sem seleção atual", () => {
    expect(indiceProximaPendencia(3, 0, -1)).toBe(2);
    expect(indiceProximaPendencia(3, -1, 1)).toBe(0);
    expect(indiceProximaPendencia(3, -1, -1)).toBe(2);
    expect(indiceProximaPendencia(0, -1, 1)).toBeNull();
  });
});


describe("ciclo de retificação", () => {
  const devolucaoInicial = {
    frequencia_id: "freq-1",
    status_novo: "devolvida",
    created_at: "2026-12-10T10:00:00.000Z",
    autor: "RH Municipal",
  };

  it("identifica a primeira devolução aguardando correção", () => {
    expect(classificarEtapaCicloRetificacao("devolvida", [devolucaoInicial]))
      .toBe("aguardando_correcao");
    expect(classificarEtapaCicloRetificacao("com_pendencias", [devolucaoInicial]))
      .toBe("aguardando_correcao");
  });

  it("identifica uma nova devolução quando há mais de um evento de devolução", () => {
    expect(classificarEtapaCicloRetificacao("devolvida", [
      devolucaoInicial,
      { ...devolucaoInicial, id: "evento-2", status_novo: "com_pendencias" },
    ])).toBe("nova_devolucao");
  });

  it("mantém no ciclo as folhas reenviadas ou em nova análise", () => {
    expect(classificarEtapaCicloRetificacao("enviada", [
      devolucaoInicial,
      { ...devolucaoInicial, id: "evento-2", status_novo: "enviada" },
    ])).toBe("reenviada_aguardando_rh");
    expect(classificarEtapaCicloRetificacao("em_analise", [devolucaoInicial]))
      .toBe("reenviada_aguardando_rh");
  });

  it("identifica aprovação após devolução como retificação concluída", () => {
    expect(classificarEtapaCicloRetificacao("aprovada", [
      devolucaoInicial,
      { ...devolucaoInicial, id: "evento-2", status_novo: "aprovada" },
    ])).toBe("retificacao_concluida");
  });

  it("não cria ciclo para folhas sem devolução prévia nem classifica status desconhecido", () => {
    expect(classificarEtapaCicloRetificacao("enviada", [
      { ...devolucaoInicial, status_novo: "enviada" },
    ])).toBeNull();
    expect(classificarEtapaCicloRetificacao("rejeitada", [devolucaoInicial])).toBeNull();
    expect(classificarEtapaCicloRetificacao("devolvida", [])).toBeNull();
  });
});
