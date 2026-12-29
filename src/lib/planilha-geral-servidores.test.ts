import { describe, expect, it } from "vitest";
import {
  MAPA_MACRO_SETORES,
  agregarPlanilhaGeral,
  classeDetalhadaDe,
  dadosDeSnapshot,
  ehMedico,
  ehPmm,
  extrairParametrosFinanceiros,
  folhaSetoresMensal,
  macroSetorDe,
  mapaDeLinhas,
  montarSnapshotPlanilha,
  parseCompetenciaTexto,
  pisoMensal,
  reconciliarPiso,
  valoresSalariaisPorFuncao,
  type LinhaPisoCompetencia,
  type LinhaPisoPlanilha,
  type ProfissionalPlanilha,
} from "./planilha-geral-servidores";

const prof = (parcial: Partial<ProfissionalPlanilha>): ProfissionalPlanilha => ({
  id: Math.random().toString(36).slice(2),
  nome: "SERVIDOR TESTE",
  cargo: null,
  funcao: null,
  unidade: "HOSPITAL MUNICIPAL DE ORIXIMINA",
  setor: null,
  vinculoNome: "Efetivo",
  vinculoNatureza: "efetivo",
  status: "ativo",
  situacaoInicio: null,
  situacaoFim: null,
  salarioBase: 1621,
  salarioBruto: null,
  salarioLiquido: null,
  horasExtras: null,
  adicionalNoturno: null,
  gratificacao: null,
  ...parcial,
});

describe("função como dimensão oficial", () => {
  it("agrupa por função, não por cargo, e sinaliza sem função", () => {
    const dados = agregarPlanilhaGeral([
      prof({ cargo: "AUXILIAR ADMINISTRATIVO", funcao: "ADM (RECEPCAO/DIGITACAO)" }),
      prof({ cargo: "TECNICO ADMINISTRATIVO", funcao: "ADM (RECEPCAO/DIGITACAO)", vinculoNome: "Prestadores de Serviços", vinculoNatureza: "temporario" }),
      prof({ cargo: "FAXINEIRO", funcao: null }),
    ]);
    expect(dados.ativos.total).toBe(3);
    const adm = dados.matriz.find((l) => l.funcao === "ADM (RECEPCAO/DIGITACAO)");
    expect(adm?.total).toMatchObject({ efetivos: 1, prestadores: 1, total: 2 });
    expect(dados.matriz.some((l) => l.funcao === "AUXILIAR ADMINISTRATIVO")).toBe(false);
    expect(dados.pendencias.semFuncaoAtivos).toBe(1);
    expect(dados.matriz[dados.matriz.length - 1].semFuncao).toBe(true);
  });

  it("classes detalhadas somam o total e E/P continua fechando", () => {
    const dados = agregarPlanilhaGeral([
      prof({ funcao: "ENFERMEIRO(A)" }),
      prof({ funcao: "ENFERMEIRO(A)", vinculoNome: "Prestadores de Serviços", vinculoNatureza: "temporario" }),
      prof({ funcao: "COORDENADOR(A)", vinculoNome: "Comissionado", vinculoNatureza: "comissionado" }),
      prof({ funcao: "CLINICO GERAL EMPRESA", vinculoNome: "Terceirizado", vinculoNatureza: "terceirizado" }),
      prof({ funcao: "CLINICO GERAL PMM", vinculoNome: "Terceirizado", vinculoNatureza: "terceirizado" }),
    ]);
    expect(dados.ativos.classes).toEqual({
      efetivo: 1, prestador: 1, comissionado: 1, terceirizado: 1, pmm: 1,
    });
    expect(dados.ativos.efetivos).toBe(1);
    expect(dados.ativos.prestadores).toBe(4);
    expect(dados.ativos.total).toBe(5);
  });
});

describe("PMM e médicos por lista definida", () => {
  it("PMM só pelas duas funções PMM", () => {
    expect(ehPmm("CLINICO GERAL PMM")).toBe(true);
    expect(ehPmm("CLINICO GERAL PMM/ESF")).toBe(true);
    expect(ehPmm("CLINICO GERAL EMPRESA")).toBe(false);
    expect(classeDetalhadaDe({ funcao: "CLINICO GERAL PMM/ESF", vinculoNatureza: "terceirizado", vinculoNome: "Terceirizado" })).toBe("pmm");
  });

  it("médico por função ou cargo da lista; biomédico/veterinário fora", () => {
    expect(ehMedico("CLINICO GERAL PMM", "MEDICO CLINICO GERAL")).toBe(true);
    expect(ehMedico(null, "MEDICO PEDIATRA")).toBe(true);
    expect(ehMedico("DIRETOR(A)", "CLINICO GERAL")).toBe(true);
    expect(ehMedico("BIOMÉDICO(A)", "BIOMEDICO")).toBe(false);
    expect(ehMedico("MÉDICO(A) VETERINÁRIO(A)", "MEDICO VETERINARIO")).toBe(false);
    expect(ehMedico("TÉCNICO(A) DE ORTOPEDIA", "TÉCNICO(A) DE ENFERMAGEM")).toBe(false);
  });

  it("bloco de médicos fecha efetivos + empresa + PMM", () => {
    const dados = agregarPlanilhaGeral([
      prof({ funcao: "CLINICO GERAL", cargo: "CLINICO GERAL" }),
      prof({ funcao: null, cargo: "MEDICO PEDIATRA" }),
      prof({ funcao: "CLINICO GERAL EMPRESA", cargo: "CLINICO GERAL", vinculoNome: "Terceirizado", vinculoNatureza: "terceirizado" }),
      prof({ funcao: "CLINICO GERAL PMM", cargo: "MEDICO CLINICO GERAL", vinculoNome: "Terceirizado", vinculoNatureza: "terceirizado" }),
      prof({ funcao: "CLINICO GERAL PMM/ESF", cargo: "CLINICO GERAL", vinculoNome: "Terceirizado", vinculoNatureza: "terceirizado" }),
      prof({ funcao: "BIOMÉDICO(A)", cargo: "BIOMEDICO", vinculoNome: "Prestadores de Serviços", vinculoNatureza: "temporario" }),
    ]);
    expect(dados.medicos).toMatchObject({ total: 5, efetivos: 2, prestadores: 1, pmm: 2 });
  });
});

describe("macro-setores editáveis e resíduo", () => {
  it("SEM MACRO-SETOR fecha o total; mapa do banco manda", () => {
    expect(macroSetorDe("SECRETARIA MUNICIPAL DE SAUDE DE ORIXIMINA", null)).toBe("SEM_MACRO");
    expect(macroSetorDe("SECRETARIA MUNICIPAL DE SAUDE DE ORIXIMINA", "PLANEJAMENTO")).toBe("PLANEJAMENTO");
    const mapa = mapaDeLinhas([
      { codigo: "PLANEJAMENTO", rotulo: "PLANEJAMENTO", ordem: 11, setores: ["SETOR NOVO"], unidades: [], observacao: "", ativo: true },
    ]);
    expect(macroSetorDe("SECRETARIA MUNICIPAL DE SAUDE DE ORIXIMINA", "SETOR NOVO", mapa)).toBe("PLANEJAMENTO");
    expect(mapa.some((m) => m.codigo === "SEM_MACRO")).toBe(true);
    expect(mapaDeLinhas([])).toBe(MAPA_MACRO_SETORES);
  });

  it("validade vencida e sem validade viram pendência", () => {
    const dados = agregarPlanilhaGeral(
      [
        prof({ funcao: "ACS", status: "licenca_sem_vencimento", situacaoFim: "2026-01-10" }),
        prof({ funcao: "ACS", status: "afastamento_inss", situacaoFim: null }),
        prof({ funcao: "ACS", status: "licenca_saude", situacaoFim: "2027-01-10" }),
      ],
      MAPA_MACRO_SETORES,
      new Date("2026-12-29T12:00:00Z"),
    );
    expect(dados.pendencias.afastadosValidadeVencida).toBe(1);
    expect(dados.pendencias.afastadosSemValidade).toBe(1);
    expect(dados.afastadosLista.map((a) => a.validadeSituacao).sort()).toEqual([
      "sem_validade", "vencida", "vigente",
    ]);
  });
});

const linhaPiso = (parcial: Partial<LinhaPisoPlanilha>): LinhaPisoPlanilha => ({
  competencia: "Julho 2026",
  cargo: "TECNICO DE ENFERMAGEM",
  funcao: "TÉCNICO(A) DE ENFERMAGEM",
  profissionalId: "p1",
  classe: "prestador",
  salarioBase: null,
  insalubridade: 324.2,
  gratificacao: null,
  horaExtra50: null,
  horaExtra100: null,
  adicionalNoturno: null,
  plantaoSobreaviso: null,
  auxilioTransporte: null,
  pisoComplementacao: null,
  inss: 150.74,
  irrf: null,
  valorLiquido: 3000,
  valorFinal: 1000,
  ...parcial,
});

describe("valores salariais por função", () => {
  it("base modal da função e rubricas do Piso casadas pela função", () => {
    const valores = valoresSalariaisPorFuncao(
      [
        prof({ funcao: "TÉCNICO(A) DE ENFERMAGEM", salarioBase: 1621 }),
        prof({ funcao: "TÉCNICO(A) DE ENFERMAGEM", salarioBase: 1621 }),
        prof({ funcao: "TÉCNICO(A) DE ENFERMAGEM", salarioBase: null }),
      ],
      [linhaPiso({}), linhaPiso({ profissionalId: "p2", valorFinal: 1200 })],
    );
    expect(valores[0]).toMatchObject({
      funcao: "TÉCNICO(A) DE ENFERMAGEM", qtdAtivos: 3, qtdSemBase: 1,
      base: 1621, insalubridade: 324.2, qtdPiso: 2, gratNivelSuperior: null, gde: null,
    });
  });
});

describe("piso, reconciliação e folha", () => {
  it("piso mensal separa prestadores/FOPAG e lacuna não vira zero", () => {
    const meses = pisoMensal(
      [linhaPiso({}), linhaPiso({ profissionalId: "p2", classe: "efetivo", valorFinal: 500 })],
      2026,
    );
    expect(meses[6]).toMatchObject({ prestadores: 1000, fopag: 500, geral: 1500, fonte: "sistema" });
    expect(meses[0]).toMatchObject({ prestadores: null, geral: null, fonte: "lacuna" });
  });

  it("histórico do modelo só preenche mês sem linha, rotulado", () => {
    const meses = pisoMensal([], 2026, {
      1: {
        setores: [],
        total: { prestadoresBruto: null, prestadoresLiquido: null, fopagBruto: null, fopagLiquido: null, geralBruto: null, geralLiquido: null },
        piso: { prestadores: 238072.85, fopag: 107462.02, geral: 345534.87 },
      },
    });
    expect(meses[0]).toMatchObject({ geral: 345534.87, fonte: "historico_modelo" });
  });

  it("reconciliação sinaliza divergência e não soma as fontes", () => {
    const cp: LinhaPisoCompetencia[] = [
      {
        competencia: "Julho 2026", profissionalId: "p1", categoria: "TECNICO_ENFERMAGEM",
        complementacao: 700, valorLiquido: 2500, totalProventos: 3200,
        origemPiso: false, origemFopag: true, divergencia: true,
      },
    ];
    const rec = reconciliarPiso([linhaPiso({}), linhaPiso({ profissionalId: "p2" })], cp, 2026)[6];
    expect(rec).toMatchObject({
      enfLinhas: 2, cpLinhas: 1, profissionaisAmbas: 1, profissionaisSoEnfermagem: 1,
      profissionaisSoCompetencia: 0, diferencaComplementacao: -1300, cpDivergentes: 1,
    });
    expect(rec.situacao).toContain("não somar");
  });

  it("valor folha por setor: histórico com valor, sistema só presença", () => {
    const folha = folhaSetoresMensal(
      2026,
      [{ ano: 2026, mes: 12 }],
      [{ ano: 2026, mes: 12, tipo: "contratados", unidade: "HOSPITAL MUNICIPAL DE ORIXIMINA", setor: null, snapshots: 122, profissionais: 122 }],
      pisoMensal([], 2026),
      {
        1: {
          setores: [{ setor: "HMO", prestadoresBruto: 481656.66, prestadoresLiquido: 457573.77, fopagBruto: 528706.2, fopagLiquido: 357902.37 }],
          total: { prestadoresBruto: null, prestadoresLiquido: null, fopagBruto: null, fopagLiquido: null, geralBruto: null, geralLiquido: null },
          piso: { prestadores: null, fopag: null, geral: null },
        },
      },
    );
    expect(folha[0].fonte).toBe("historico_modelo");
    expect(folha[0].setores.find((s) => s.setor === "HMO")?.prestadoresBruto).toBe(481656.66);
    expect(folha[11].fonte).toBe("sistema_sem_bruto_liquido");
    const hmoDez = folha[11].setores.find((s) => s.setor === "HMO");
    expect(hmoDez).toMatchObject({ prestadoresBruto: null, snapshotsPrestadores: 122 });
    expect(folha[5].fonte).toBe("lacuna");
  });

  it("VALOR FOLHA calculado preenche mês aprovado sem histórico, rotulado", () => {
    const folha = folhaSetoresMensal(2026, [{ ano: 2026, mes: 9 }], [], pisoMensal([], 2026), null, {
      9: {
        semBaseCalculo: 2,
        setores: [{
          setor: "HMO", prestadoresBruto: 1000, prestadoresLiquido: 900,
          fopagBruto: 2000, fopagLiquido: 1600,
          profissionaisPrestadores: 3, profissionaisFopag: 4,
        }],
      },
    });
    expect(folha[8].fonte).toBe("sistema_calculado");
    expect(folha[8].semBaseCalculo).toBe(2);
    expect(folha[8].setores.find((x) => x.setor === "HMO")).toMatchObject({
      prestadoresBruto: 1000, fopagLiquido: 1600, profissionaisFopag: 4,
    });
    expect(folha[7].fonte).toBe("lacuna");
    expect(folha[7].setores[0].prestadoresBruto).toBeNull();
  });
});

describe("parâmetros gravados e snapshot", () => {
  it("extras e faixas vêm dos parâmetros, sem cálculo novo", () => {
    const params = extrairParametrosFinanceiros({
      capturado_em: "2026-12-07T18:41:58.037349+00:00",
      financeiro: {
        salario_minimo: 1621,
        valor_he50: 12.16,
        valor_he100: 16.21,
        valor_adn: 9.73,
        iss_pct: 5,
        niveis: { superior: { valor_he50: 25.54, valor_sobreaviso: 424.8, gratificacao_pct: 80 } },
        inss_faixas: [{ ate: 1621, pct: 7.5 }, { ate: 8475.55, pct: 14 }],
        irrf_faixas: [{ ate: 2428.8, pct: 0, deducao: 0 }, { ate: null, pct: 27.5, deducao: 908.73 }],
      },
    });
    expect(params?.salarioMinimo).toBe(1621);
    expect(params?.extras.find((e) => e.rotulo.includes("SUPERIOR") && e.rotulo.includes("50%"))?.valor).toBe(25.54);
    expect(params?.inssFaixas).toHaveLength(2);
    expect(params?.irrfFaixas[1]).toEqual({ ate: null, pct: 27.5, deducao: 908.73 });
    expect(extrairParametrosFinanceiros(null)).toBeNull();
  });

  it("snapshot guarda quantitativo/financeiro e relê igual", () => {
    const dados = agregarPlanilhaGeral([prof({ funcao: "CLINICO GERAL PMM", vinculoNome: "Terceirizado", vinculoNatureza: "terceirizado" })]);
    const snap = montarSnapshotPlanilha({
      dados,
      mapa: MAPA_MACRO_SETORES,
      valores: [],
      folha: [],
      piso: [],
      competencia: { ano: 2026, mes: 12 },
      geradoEm: "2026-12-29T10:00:00.000Z",
    });
    expect(snap.totais).toMatchObject({ ativos: 1, medicos: 1, pmm: 1 });
    const relido = dadosDeSnapshot(JSON.parse(JSON.stringify(snap.quantitativo)));
    expect(relido?.dados.ativos.total).toBe(1);
    expect(relido?.dados.medicos.pmm).toBe(1);
    expect(dadosDeSnapshot({})).toBeNull();
  });

  it("competência em texto continua parseando", () => {
    expect(parseCompetenciaTexto("Julho 2026")).toEqual({ ano: 2026, mes: 7 });
    expect(parseCompetenciaTexto("07/2026")).toEqual({ ano: 2026, mes: 7 });
    expect(parseCompetenciaTexto("sem data")).toBeNull();
  });
});
