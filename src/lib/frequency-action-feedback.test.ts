import { describe, expect, it } from "vitest";
import { approvalActionSuccessMessage, frequencyStatusSuccessMessage } from "./frequency-action-feedback";
describe("feedback de ações na folha", () => {
  it("usa mensagens específicas para mudanças de status no detalhe", () => {
    expect(frequencyStatusSuccessMessage("enviada")).toBe("Folha enviada para análise da SMS");
    expect(frequencyStatusSuccessMessage("aprovada")).toBe("Folha aprovada institucionalmente");
    expect(frequencyStatusSuccessMessage("com_pendencias")).toBe("Folha devolvida com pendências");
    expect(frequencyStatusSuccessMessage("rejeitada")).toBe("Folha rejeitada institucionalmente");
    expect(frequencyStatusSuccessMessage("em_analise")).toBe("Folha colocada em análise");
  });
  it("diferencia aprovação simples, conjunto e abertura da próxima folha", () => {
    expect(approvalActionSuccessMessage({ action: "aprovar" })).toBe("Folha aprovada com sucesso");
    expect(approvalActionSuccessMessage({ action: "aprovar", groupSize: 3 })).toBe("Conjunto de 3 folhas aprovado com sucesso");
    expect(approvalActionSuccessMessage({ action: "aprovar", groupSize: 3, opensNext: true })).toBe("Folha aprovada. Próxima folha aberta para conferência");
  });
  it("diferencia retorno, rejeição e colocação em análise", () => {
    expect(approvalActionSuccessMessage({ action: "retornar" })).toBe("Folha retornada à unidade com pendências registradas");
    expect(approvalActionSuccessMessage({ action: "rejeitar" })).toBe("Folha rejeitada institucionalmente");
    expect(approvalActionSuccessMessage({ action: "em_analise" })).toBe("Folha colocada em análise");
  });
});
