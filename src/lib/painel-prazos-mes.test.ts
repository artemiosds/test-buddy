import { describe, expect, it } from "vitest";
import { competenciaTextoPiso, montarLinhasPainelPrazos } from "./painel-prazos-mes";
import type { ResumoUnidade } from "./central-comando-resumo";

const unidade = (id: string, nome = id) => ({ id, nome, sigla: null });
const resumo = (patch: Partial<ResumoUnidade>): ResumoUnidade => ({
  unidadeId: "A", pendente: true, correcao: false, paraAprovacao: false, aprovada: false,
  folhas: 2, folhasEnviadas: 0, folhasAguardandoAnalise: 0, folhasAprovadas: 0, folhasCorrecao: 0,
  ...patch,
});
const AGORA = new Date("2026-12-28T12:00:00-03:00");

function linha(patch: Partial<ResumoUnidade>, extra: Record<string, unknown> = {}) {
  return montarLinhasPainelPrazos({
    unidades: [unidade("A")],
    porUnidade: [resumo(patch)],
    pisoPorUnidade: null,
    pendenciasAbertasPorUnidade: null,
    prazoEnvio: "2026-12-01",
    prazoAnalise: "2026-11-30",
    competenciaStatus: "aberta",
    agora: AGORA,
    ...extra,
  })[0];
}

describe("painel de prazos do mês — semáforo por unidade", () => {
  it("competência textual do Piso segue o formato gravado no banco", () => {
    expect(competenciaTextoPiso(7, 2026)).toBe("Julho 2026");
    expect(competenciaTextoPiso(12, 2026)).toBe("Dezembro 2026");
  });

  it("envio pendente com prazo vencido é vermelho; concluído é verde", () => {
    expect(linha({}).envio.semaforo).toBe("vermelho");
    expect(linha({ pendente: false, folhasEnviadas: 2 }).envio).toMatchObject({
      semaforo: "verde", progresso: 100,
    });
  });

  it("sem prazo cadastrado não inventa vencimento: neutro com aviso", () => {
    const l = linha({}, { prazoEnvio: null, prazoAnalise: null });
    expect(l.envio.semaforo).toBe("neutro");
    expect(l.envio.detalhe).toContain("prazo de envio não definido");
  });

  it("prazo próximo (até 72h) é amarelo", () => {
    const l = linha({}, { prazoEnvio: "2026-12-30", prazoAnalise: "2027-01-05" });
    expect(l.envio.semaforo).toBe("amarelo");
  });

  it("aprovação: aguardando análise com prazo de análise vencido é vermelho", () => {
    const l = linha({ pendente: false, folhasEnviadas: 2, folhasAguardandoAnalise: 2, paraAprovacao: true });
    expect(l.aprovacao.semaforo).toBe("vermelho");
    expect(l.aprovacao.rotulo).toBe("Análise em atraso");
  });

  it("aprovação: devolvida é vermelho e todas aprovadas é verde", () => {
    expect(linha({ folhasCorrecao: 1, correcao: true }).aprovacao.semaforo).toBe("vermelho");
    expect(linha({
      pendente: false, folhasEnviadas: 2, folhasAprovadas: 2, aprovada: true,
    }).aprovacao.semaforo).toBe("verde");
  });

  it("Piso é só progresso, sem vencimento: parcial amarelo, completo verde, sem elegíveis neutro", () => {
    const piso = new Map([["A", { unidade_id: "A", elegiveis: 10, importados: 4, pendentes: 6, divergentes: 0 }]]);
    expect(linha({}, { pisoPorUnidade: piso }).piso).toMatchObject({ semaforo: "amarelo", progresso: 40 });
    piso.set("A", { unidade_id: "A", elegiveis: 10, importados: 10, pendentes: 0, divergentes: 0 });
    expect(linha({}, { pisoPorUnidade: piso }).piso?.semaforo).toBe("verde");
    expect(linha({}, { pisoPorUnidade: new Map() }).piso?.semaforo).toBe("neutro");
    // Sem permissão do Piso, a etapa nem é montada.
    expect(linha({}).piso).toBeNull();
  });

  it("ordena unidade mais urgente primeiro", () => {
    const linhas = montarLinhasPainelPrazos({
      unidades: [unidade("B", "Beta"), unidade("A", "Alfa")],
      porUnidade: [
        resumo({ unidadeId: "B", pendente: false, folhasEnviadas: 2, folhasAprovadas: 2 }),
        resumo({ unidadeId: "A" }),
      ],
      pisoPorUnidade: null,
      pendenciasAbertasPorUnidade: new Map([["A", 3]]),
      prazoEnvio: "2026-12-01",
      prazoAnalise: "2026-11-30",
      competenciaStatus: "aberta",
      agora: AGORA,
    });
    expect(linhas.map((l) => l.unidadeId)).toEqual(["A", "B"]);
    expect(linhas[0].pendenciasAbertas).toBe(3);
  });
});
