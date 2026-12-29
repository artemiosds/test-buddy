import { describe, expect, it } from "vitest";
import { escopoAvisos, montarAvisosUteis, type DadosAvisos } from "./avisos-uteis";

const AGORA = new Date("2026-12-28T12:00:00-03:00");
const base: DadosAvisos = {
  competenciaId: "comp-1", competenciaLabel: "Dezembro/2026",
  competenciaStatus: "aberta", prazoEnvio: "2026-12-01", prazoAnalise: "2026-12-30",
  unidadesPendentesEnvio: 3, unidadePendenteId: null,
  folhasAguardandoAnalise: 5, folhasCorrecao: 2,
  pendenciasVencidas: 4, pendenciasVencendo72h: 1,
  permissoes: ["frequencia.visualizar", "frequencia.aprovar", "pendencia.visualizar"],
  agora: AGORA,
};

describe("avisos úteis por perfil", () => {
  it("folha atrasada, correção, pendências e competência fechando com clique filtrado", () => {
    const avisos = montarAvisosUteis(base);
    expect(avisos.map((a) => a.id)).toEqual([
      "folha-atrasada-envio", "pendencia-vencida",
      "folha-correcao", "pendencia-vencendo", "competencia-fechando-analise",
    ]);
    const atrasada = avisos[0];
    expect(atrasada.destino).toBe("/frequencias");
    expect(atrasada.search).toEqual({ competenciaId: "comp-1" });
    expect(avisos.find((a) => a.id === "pendencia-vencendo")?.search).toEqual({ vencendo: true });
    expect(avisos.find((a) => a.id === "competencia-fechando-analise")?.search)
      .toMatchObject({ competencia: "comp-1", status: "pendentes" });
  });

  it("só mostra o que a permissão do perfil alcança", () => {
    // CONSULTA: vê folha (frequencia.visualizar), não vê pendência nem análise.
    const consulta = montarAvisosUteis({
      ...base, permissoes: ["frequencia.visualizar", "profissional.visualizar"],
    });
    expect(consulta.map((a) => a.id)).toEqual(["folha-atrasada-envio", "folha-correcao"]);
    expect(consulta[1].destino).toBe("/frequencias");
    // ADMINISTRATIVO: pendencia.gerenciar alcança as pendências.
    const admin = montarAvisosUteis({
      ...base, permissoes: ["frequencia.visualizar", "pendencia.gerenciar"],
    });
    expect(admin.map((a) => a.id)).toContain("pendencia-vencida");
    expect(admin.map((a) => a.id)).not.toContain("competencia-fechando-analise");
    // Sem permissão nenhuma, nenhum aviso.
    expect(montarAvisosUteis({ ...base, permissoes: [] })).toEqual([]);
  });

  it("sem prazo cadastrado não inventa vencimento; competência encerrada não avisa prazo", () => {
    const semPrazo = montarAvisosUteis({
      ...base, prazoEnvio: null, prazoAnalise: null,
      pendenciasVencidas: 0, pendenciasVencendo72h: 0, folhasCorrecao: 0,
    });
    // Folha não enviada aparece, mas sem data/vencimento inventado.
    expect(semPrazo.map((a) => a.id)).toEqual(["folha-nao-enviada"]);
    expect(semPrazo[0].nivel).toBe("azul");
    expect(semPrazo[0].detalhe).toContain("Sem prazo de envio cadastrado");
    expect(semPrazo[0].detalhe).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    const encerrada = montarAvisosUteis({ ...base, competenciaStatus: "encerrada" });
    expect(encerrada.map((a) => a.id)).not.toContain("folha-atrasada-envio");
    expect(encerrada.map((a) => a.id)).not.toContain("folha-nao-enviada");
    expect(encerrada.map((a) => a.id)).not.toContain("competencia-fechando-analise");
  });

  it("folha não enviada aparece antes do prazo, fora da janela de 72h", () => {
    // AGORA 28/12 12:00; prazo 10/01 => faixa regular, aviso azul antecipado.
    const avisos = montarAvisosUteis({
      ...base, prazoEnvio: "2027-01-10", prazoAnalise: null,
      folhasAguardandoAnalise: 0, folhasCorrecao: 0,
      pendenciasVencidas: 0, pendenciasVencendo72h: 0,
    });
    expect(avisos.map((a) => a.id)).toEqual(["folha-nao-enviada"]);
    expect(avisos[0].nivel).toBe("azul");
    expect(avisos[0].titulo).toContain("Folha não enviada");
    expect(avisos[0].detalhe).toContain("10/01/2027");
    // Sem permissão de frequências, o aviso antecipado também não vaza.
    expect(montarAvisosUteis({
      ...base, prazoEnvio: "2027-01-10", permissoes: ["pendencia.visualizar"],
      pendenciasVencidas: 0, pendenciasVencendo72h: 0,
    }).map((a) => a.id)).not.toContain("folha-nao-enviada");
    // Dentro de 72h vira só "competência fechando" (sem duplicar).
    const fechando = montarAvisosUteis({
      ...base, prazoEnvio: "2026-12-30", prazoAnalise: null,
      folhasAguardandoAnalise: 0, folhasCorrecao: 0,
      pendenciasVencidas: 0, pendenciasVencendo72h: 0,
    });
    expect(fechando.map((a) => a.id)).toEqual(["competencia-fechando-envio"]);
    // Todas enviadas: nenhum aviso de folha, mesmo antes do prazo.
    expect(montarAvisosUteis({
      ...base, prazoEnvio: "2027-01-10", unidadesPendentesEnvio: 0,
      prazoAnalise: null, folhasAguardandoAnalise: 0, folhasCorrecao: 0,
      pendenciasVencidas: 0, pendenciasVencendo72h: 0,
    })).toEqual([]);
  });

  it("botão direto por unidade pendente abre a grade da unidade/competência", () => {
    const unidadesPendentes = Array.from({ length: 8 }, (_, i) => ({
      unidadeId: `unidade-${i + 1}`, rotulo: `UBS ${i + 1}`,
    }));
    const avisos = montarAvisosUteis({
      ...base, prazoEnvio: "2027-01-10", prazoAnalise: null,
      unidadesPendentesEnvio: 8, unidadesPendentes,
      folhasAguardandoAnalise: 0, folhasCorrecao: 0,
      pendenciasVencidas: 0, pendenciasVencendo72h: 0,
    });
    const aviso = avisos[0];
    expect(aviso.acoes).toHaveLength(6);
    expect(aviso.acoesRestantes).toBe(2);
    expect(aviso.acoes?.[0]).toEqual({
      rotulo: "UBS 1", destino: "/frequencias",
      search: { competenciaId: "comp-1", unidadeId: "unidade-1" },
    });
    // IDs repetidos não geram botão duplicado; sem rótulo, genérico.
    const dedup = montarAvisosUteis({
      ...base, prazoEnvio: "2027-01-10", prazoAnalise: null,
      unidadesPendentesEnvio: 1,
      unidadesPendentes: [
        { unidadeId: "u1", rotulo: null }, { unidadeId: "u1", rotulo: "UBS X" },
      ],
      folhasAguardandoAnalise: 0, folhasCorrecao: 0,
      pendenciasVencidas: 0, pendenciasVencendo72h: 0,
    });
    expect(dedup[0].acoes).toHaveLength(1);
    expect(dedup[0].acoes?.[0].rotulo).toBe("UBS X");
    expect(dedup[0].acoesRestantes).toBeUndefined();
  });

  it("unidade pendente única filtra o clique direto nela", () => {
    const avisos = montarAvisosUteis({
      ...base, unidadesPendentesEnvio: 1, unidadePendenteId: "unidade-1",
    });
    expect(avisos[0].search).toEqual({ competenciaId: "comp-1", unidadeId: "unidade-1" });
  });
});

describe("escopo dos avisos", () => {
  it("GESTOR amplo sem restrição; vínculo do MASTER restringe", () => {
    expect(escopoAvisos({ perfil_codigo: "GESTOR", unidades: [] })).toBeNull();
    expect(escopoAvisos({ perfil_codigo: "GESTOR", unidades: ["u1"] })).toEqual(["u1"]);
    expect(escopoAvisos({ perfil_codigo: "GESTOR", acesso_todas_unidades: true, unidades: ["u1"] }))
      .toBeNull();
  });

  it("demais perfis só nas vinculadas; sem vínculo, escopo vazio (nunca todas)", () => {
    expect(escopoAvisos({ perfil_codigo: "DIRETOR_UNIDADE", unidades: ["u1", "u2"] }))
      .toEqual(["u1", "u2"]);
    expect(escopoAvisos({ perfil_codigo: "CONSULTA", unidades: [] })).toEqual([]);
    expect(escopoAvisos({ perfil_codigo: "MASTER", unidades: [] })).toBeNull();
    expect(escopoAvisos(null)).toEqual([]);
  });
});
