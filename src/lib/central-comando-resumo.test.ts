import { describe, expect, it } from "vitest";
import { resumirComando } from "./central-comando-resumo";

const linha = (id: string, unidade_id: string, status: string, setor_id: string | null = null, tipo="contratados") =>
  ({ id, unidade_id, status, setor_id, tipo });

describe("Central de Comando — sem acesso a dados além do escopo recebido", () => {
  it("não considera setores em rascunho quando a folha Geral enviada prevalece", () => {
    const r = resumirComando(["A"], [
      linha("geral", "A", "enviada"), linha("setor", "A", "rascunho", "setor-1"),
    ]);
    expect(r.pendentes).toBe(0);
    expect(r.prontasAprovacao).toBe(1);
  });
  it("não considera unidade concluída com uma das folhas em rascunho", () => {
    const r = resumirComando(["A"], [
      linha("efetivos", "A", "enviada", null, "efetivos"),
      linha("contratados", "A", "rascunho"),
    ]);
    expect(r.pendentes).toBe(1);
  });
  it("mostra unidade sem nenhuma folha como pendente", () => {
    expect(resumirComando(["A"], []).pendentes).toBe(1);
  });
  it("separa correção, aprovação e conclusão", () => {
    const r = resumirComando(["A", "B", "C"], [
      linha("a", "A", "devolvida"),
      linha("b", "B", "em_analise"),
      linha("c", "C", "aprovada"),
    ]);
    expect([r.emCorrecao, r.prontasAprovacao, r.concluidas]).toEqual([1,1,2]);
  });
  it("conta unidades com aprovação sem confundir aprovação com envio", () => {
    const r = resumirComando(["A", "B"], [
      linha("a", "A", "aprovada"),
      linha("b", "B", "em_analise"),
    ]);
    expect(r.aprovadas).toBe(1);
    expect(r.prontasAprovacao).toBe(1);
    expect(r.concluidas).toBe(2);
  });

  it("ignora folhas de unidades fora do escopo", () => {
    const r = resumirComando(["A"], [linha("outro", "B", "devolvida")]);
    expect(r.unidades).toBe(1);
    expect(r.emCorrecao).toBe(0);
  });

  it("conta folhas por status sem duplicar Geral e Setores", () => {
    const r = resumirComando(["A", "B"], [
      linha("a-geral", "A", "aprovada", null, "efetivos"),
      linha("a-setor", "A", "rascunho", "setor-1", "efetivos"),
      linha("b-devolvida", "B", "devolvida", null, "efetivos"),
      linha("b-enviada", "B", "enviada", null, "contratados"),
      linha("fora-escopo", "C", "aprovada"),
    ]);
    expect(r.folhasTotal).toBe(3);
    expect(r.folhasAprovadas).toBe(1);
    expect(r.folhasDevolvidas).toBe(1);
    expect(r.folhasAguardandoAnalise).toBe(1);
  });

  it("expõe contagens por unidade para o painel de prazos, sem duplicar Geral e Setores", () => {
    const r = resumirComando(["A"], [
      linha("geral-efetivos", "A", "aprovada", null, "efetivos"),
      linha("setor-efetivos", "A", "rascunho", "setor-1", "efetivos"),
      linha("geral-contratados", "A", "devolvida"),
    ]);
    expect(r.porUnidade[0]).toMatchObject({
      folhas: 2, folhasEnviadas: 1, folhasAguardandoAnalise: 0, folhasAprovadas: 1, folhasCorrecao: 1,
    });
  });

  it("normaliza caixa e reconhece o status legado singular aprovado", () => {
    const r = resumirComando(["A", "B", "C"], [
      linha("a", "A", "APROVADO"),
      linha("b", "B", "Em_Analise"),
      linha("c", "C", "Devolvida"),
    ]);
    expect(r.folhasAprovadas).toBe(1);
    expect(r.folhasAguardandoAnalise).toBe(1);
    expect(r.folhasDevolvidas).toBe(1);
    expect(r.pendentes).toBe(1);
  });
});
