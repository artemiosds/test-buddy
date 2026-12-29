import { describe, expect, it } from "vitest";
import { etapaDoPrazo, mensagemEtapa, resumirContagemPrazo } from "./prazo-envio-etapas";

// Prazo 2026-11-10 → corte 2026-11-11T02:59:59Z (23:59:59 em Brasília)
const P = "2026-11-10";
describe("etapaDoPrazo", () => {
  it("3 dias antes", () => expect(etapaDoPrazo(P, new Date("2026-11-08T12:00:00Z"))).toBe("3_dias"));
  it("1 dia antes", () => expect(etapaDoPrazo(P, new Date("2026-11-10T12:00:00Z"))).toBe("1_dia"));
  it("1 hora antes", () => expect(etapaDoPrazo(P, new Date("2026-11-11T02:10:00Z"))).toBe("1_hora"));
  it("vencido após 23:59 de Brasília", () => expect(etapaDoPrazo(P, new Date("2026-11-11T03:00:00Z"))).toBe("vencido"));
  it("mais de 3 dias: nada", () => expect(etapaDoPrazo(P, new Date("2026-11-05T12:00:00Z"))).toBeNull());
  it("prazo vencido não anuncia encerramento automático da competência", () => {
    const msg = mensagemEtapa("vencido", "11/2026", "10/11/2026");
    expect(msg.mensagem).toContain("autorização manual");
    expect(msg.mensagem).not.toContain("foi encerrada");
  });
});

describe("resumirContagemPrazo", () => {
  it("mostra contagem regressiva em dias e horas", () => {
    expect(resumirContagemPrazo("2026-11-10", new Date("2026-11-08T12:00:00Z"))).toEqual({ faixa: "proximo", texto: "Encerra em 2d 14h", etapa: "3_dias" });
  });
  it("destaca prazo crítico na última hora", () => {
    expect(resumirContagemPrazo("2026-11-10", new Date("2026-11-11T02:10:00Z"))).toMatchObject({ faixa: "critico", etapa: "1_hora" });
  });
  it("informa há quanto tempo o prazo venceu", () => {
    expect(resumirContagemPrazo("2026-11-10", new Date("2026-11-11T04:00:00Z"))).toEqual({ faixa: "vencido", texto: "Prazo vencido há 1h 0min", etapa: "vencido" });
  });
  it("trata prazo ausente ou inválido sem gerar contagem falsa", () => {
    expect(resumirContagemPrazo(null).faixa).toBe("sem_prazo");
    expect(resumirContagemPrazo("data-invalida").texto).toBe("Prazo inválido");
  });
});