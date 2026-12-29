import { describe, expect, it } from "vitest";
import { montarPassosFechamento, type EntradaFechamento } from "./fechamento-competencia";

const base: EntradaFechamento = {
  status: "aberta", prazoEnvio: "2026-12-10", prazoAnalise: "2026-12-20",
  unidades: 13, unidadesEnviadas: 13, folhas: 20, folhasAprovadas: 20,
  folhasAguardandoAnalise: 0, folhasCorrecao: 0, pendenciasAbertas: 0,
  piso: { elegiveis: 100, importados: 100, divergentes: 0 },
  agora: new Date("2026-12-05T12:00:00-03:00"),
};
const passo = (e: EntradaFechamento, id: string) => montarPassosFechamento(e).find((p) => p.id === id)!;

describe("montarPassosFechamento", () => {
  it("tudo concluído fica verde e pronta para decisão humana", () => {
    const passos = montarPassosFechamento(base);
    expect(passos.map((p) => p.id)).toEqual(["envio", "aprovacao", "pendencias", "piso", "prazos", "fechar"]);
    expect(passo(base, "envio").semaforo).toBe("verde");
    expect(passo(base, "fechar").rotulo).toContain("Pronta");
  });

  it("envio vencido e folha em correção ficam vermelhos", () => {
    const e = { ...base, unidadesEnviadas: 10, folhasAprovadas: 15, folhasCorrecao: 2, agora: new Date("2026-12-15T12:00:00-03:00") };
    expect(passo(e, "envio").semaforo).toBe("vermelho");
    expect(passo(e, "aprovacao").semaforo).toBe("vermelho");
    expect(passo(e, "prazos").semaforo).toBe("vermelho");
  });

  it("pendência aberta e Piso parcial ficam amarelos, sem inventar prazo do Piso", () => {
    const e = { ...base, pendenciasAbertas: 3, piso: { elegiveis: 100, importados: 40, divergentes: 0 } };
    expect(passo(e, "pendencias").semaforo).toBe("amarelo");
    expect(passo(e, "piso").semaforo).toBe("amarelo");
    expect(passo(e, "piso").detalhe).toContain("não tem prazo cadastrado");
  });

  it("sem permissão de pendências/Piso é neutro, não verde", () => {
    const e = { ...base, pendenciasAbertas: null, piso: null };
    expect(passo(e, "pendencias").semaforo).toBe("neutro");
    expect(passo(e, "piso").semaforo).toBe("neutro");
  });

  it("competência encerrada não pede fechamento de novo", () => {
    expect(passo({ ...base, status: "encerrada" }, "fechar").rotulo).toContain("Já encerrada");
  });
});
