import { describe, expect, it } from "vitest";
import {
  detectarCompetenciaFopag,
  janelasContinuas,
  fopagParaAoa,
  normalizarCpf,
  normalizarValor,
  parseFopagTexto,
  extrairRubricas,
  rubricasNaoReconhecidasDoBloco,
  valorPenultimoDaLinha,
  EXCECAO_FOPAG,
} from "./piso-fopag-parser";

// Layout real: Valor é o PENÚLTIMO número da linha; o último é o Integral.
const PAGINA = `PREFEITURA MUNICIPAL - FOLHA DE PAGAMENTO JUNHO/2026
Funcionário(a): 001234 MARIA DA SILVA SOUZA   CPF: 529.982.247-25
Cargo: TEC. EM ENFERMAGEM   Lotação: HOSPITAL MUNICIPAL
Cod Descricao        Referencia   Valor       Integral
1 SALARIO BASE        30,00      2.544,02    2.544,02
207 INSALUBRIDADE      20,00       254,40      318,00
61 AUX.FINANC.                     1.100,50    1.375,62
8000 INSS                            280,15      280,15
Total de Proventos                                  3.898,92
Total de Descontos                                    280,15
Total Líquido                                       3.618,77
Funcionário(a): 004321 JOAO PEREIRA LIMA   CPF: 111.444.777-35
Cargo: MOTORISTA
1 SALARIO BASE 30,00 1.500,00 1.500,00
Total Líquido 1.500,00`;

function blocoEnfermagem(linhasRubricas: string[], totais: string[]): string {
  return [
    "Funcionário(a): 001234 MARIA DA SILVA SOUZA   CPF: 529.982.247-25",
    "Cargo: ENFERMEIRO   Matrícula: 1234",
    ...linhasRubricas,
    ...totais,
  ].join("\n");
}

describe("piso-fopag-parser", () => {
  it("normaliza CPF e valores monetários", () => {
    expect(normalizarCpf("031.067.932-01")).toBe("03106793201");
    expect(normalizarCpf("123")).toBeNull();
    expect(normalizarValor("R$ 2.544,02")).toBe(2544.02);
    expect(normalizarValor("")).toBe(0);
  });

  it("detecta a competência em YYYY-MM", () => {
    expect(detectarCompetenciaFopag("FOLHA JUNHO/2026")).toBe("2026-06");
    expect(detectarCompetenciaFopag("competencia 06/2026")).toBe("2026-06");
  });

  it("extrai apenas profissionais da enfermagem usando o penúltimo número (coluna Valor)", () => {
    const r = parseFopagTexto([PAGINA]);
    expect(r.competencia).toBe("2026-06");
    expect(r.funcionarios).toHaveLength(1);
    expect(r.ignorados).toBe(1);
    const f = r.funcionarios[0];
    expect(f.cpf).toBe("52998224725");
    expect(f.categoria).toBe("TECNICO_ENFERMAGEM");
    expect(f.rubricas.salario_base).toBe(2544.02);
    // Penúltimo (254,40), nunca o Integral (318,00).
    expect(f.rubricas.insalubridade).toBe(254.4);
    expect(f.rubricas.aux_financeiro).toBe(1100.5);
    expect(f.rubricas.inss).toBe(280.15);
    expect(f.rubricas.hora_extra_50).toBe(0);
    expect(f.rubricas.valor_liquido_folha).toBe(3618.77);
    // Salário Base + R + V = Total de Proventos, diferença R$ 0,00.
    expect(f.rubricas.total_positivos).toBe(1354.9);
    expect(f.divergencias).toEqual([]);
  });

  it("penúltimo número mesmo com Integral colado (faltas 5402)", () => {
    expect(valorPenultimoDaLinha("207 INSALUBRIDADE 254,40318,00")).toBe(254.4);
    expect(valorPenultimoDaLinha("5402 FALTAS 100,00100,00")).toBe(100);
    expect(valorPenultimoDaLinha("Total de Proventos 3.898,92")).toBe(3898.92);
  });

  it("ADN usa somente rubrica 109 e nunca 10003 ou outro código", () => {
    const rubricas = extrairRubricas(
      [
        "10003 BASE PATRONAL RGPS 1.623,47 1.623,47",
        "10003 ADIC. NOTURNO BASE PATRONAL 999,99 999,99",
        "109 ADIC. NOTURNO 467,04 583,80",
      ].join("\n"),
    );
    expect(rubricas.adicional_noturno).toBe(467.04);
    expect(extrairRubricas("10003 ADIC. NOTURNO 1.623,47 1.623,47").adicional_noturno).toBe(0);
  });

  it("pares de códigos somam ocorrências e 413 fica fora dos incentivos", () => {
    const r = extrairRubricas(
      [
        "80 TEMPO DE SERV. 10,00 10,00",
        "81 TEMPO DE SERV. 20,00 20,00",
        "285 PLANTAO 100,00 100,00",
        "301 PLANTAO 50,00 50,00",
        "115 GRAT.FUN %VB 30,00 30,00",
        "320 GRAT.FUN %VB 40,00 40,00",
        "412 INCENTIVOS 60,00 60,00",
        "417 INCENTIVOS 70,00 70,00",
        "413 INCENTIVOS 999,99 999,99",
        "121 GRAT.FUN VR 80,00 80,00",
        "283 GRAT.NIVEL SUP. 90,00 90,00",
      ].join("\n"),
    );
    expect(r.tempo_servico).toBe(30);
    expect(r.plantao).toBe(150);
    expect(r.grat_funcao_pct).toBe(70);
    expect(r.incentivos).toBe(130);
    expect(r.grat_funcao_vr).toBe(80);
    expect(r.grat_nivel_superior).toBe(90);
  });

  it("férias 4777/4040 e aux. fin. piso 4030 separados do 61", () => {
    const r = extrairRubricas(
      [
        "61 AUX.FINANC. 1.100,50 1.100,50",
        "4777 1/3 FERIAS 500,00 500,00",
        "4040 FERIAS NORMAIS 1.500,00 1.500,00",
        "4030 AUX.FIN.PISO 700,00 700,00",
        "4020 HR. EX. 50% 110,00 110,00",
        "4010 HR. EX.100% 120,00 120,00",
        "299 SOBREAVISOS 130,00 130,00",
        "310 VALE TRANSP. 140,00 140,00",
        "8000 INSS 200,00 200,00",
        "9000 IRRF 90,00 90,00",
      ].join("\n"),
    );
    expect(r.aux_financeiro).toBe(1100.5);
    expect(r.ferias_terco).toBe(500);
    expect(r.ferias_normais).toBe(1500);
    expect(r.aux_fin_piso).toBe(700);
    expect(r.hora_extra_50).toBe(110);
    expect(r.hora_extra_100).toBe(120);
    expect(r.sobreaviso).toBe(130);
    expect(r.vale_transporte).toBe(140);
    expect(r.inss).toBe(200);
    expect(r.irrf).toBe(90);
  });

  it("matching por código primeiro, texto como fallback", () => {
    // Código manda mesmo com descrição diferente.
    expect(extrairRubricas("207 DESCRICAO QUALQUER 10,00 99,99").insalubridade).toBe(10);
    // Sem código, vale a descrição.
    expect(extrairRubricas("INSALUBRIDADE 20,00 25,00").insalubridade).toBe(20);
    expect(extrairRubricas("1/3 FERIAS 300,00 300,00").ferias_terco).toBe(300);
    expect(extrairRubricas("AUX.FIN.PISO 700,00 700,00").aux_fin_piso).toBe(700);
  });

  it("ignorados não são capturados, não viram não reconhecida e não bloqueiam", () => {
    const bloco = blocoEnfermagem(
      [
        "1 SALARIO BASE 2.000,00 2.000,00",
        "207 INSALUBRIDADE 200,00 200,00",
        "109 ADIC. NOTURNO 100,00 100,00",
        "5402 FALTAS 80,0080,00",
        "6000 SINDICATO 40,00 40,00",
        "6010 CONSIGNADO BANCO 300,00 300,00",
        "6020 ASPEB 60,00 60,00",
        "413 INCENTIVOS 999,99 999,99",
        "10003 BASE PATRONAL RGPS 1.623,47 1.623,47",
        "8000 INSS 180,00 180,00",
        "9000 IRRF 20,00 20,00",
      ],
      [
        "Total de Proventos 2.300,00",
        "Total de Descontos 680,00",
        "Total Líquido 1.620,00",
      ],
    );
    const r = parseFopagTexto([bloco]);
    const f = r.funcionarios[0];
    expect(f.rubricas.outros_descontos).toBe(0);
    expect(f.rubricas.incentivos).toBe(0);
    expect(f.rubricas.total_desconto).toBe(200); // só INSS + IRRF
    expect(f.rubricasNaoReconhecidas).toEqual([]);
    expect(r.rubricasNaoReconhecidas).toEqual([]);
    expect(f.divergencias).toEqual([]);
    expect(rubricasNaoReconhecidasDoBloco(bloco)).toEqual([]);
  });

  it("conferência exata: diferença de centavos diverge, sem tolerância de 0,05", () => {
    const bloco = (total: string) =>
      blocoEnfermagem(
        ["1 SALARIO BASE 2.000,00 2.000,00", "207 INSALUBRIDADE 200,00 200,00"],
        [`Total de Proventos ${total}`, "Total de Descontos 0,00", `Total Líquido ${total}`],
      );
    expect(parseFopagTexto([bloco("2.200,00")]).funcionarios[0].divergencias).toEqual([]);
    const com03 = parseFopagTexto([bloco("2.200,03")]).funcionarios[0];
    expect(com03.divergencias.some((d) => d.includes("diferença de -0.03"))).toBe(true);
  });

  it("sem autocorreção: total ausente vira divergência e continua zero", () => {
    const bloco = blocoEnfermagem(
      ["1 SALARIO BASE 2.000,00 2.000,00", "207 INSALUBRIDADE 200,00 200,00"],
      [],
    );
    const f = parseFopagTexto([bloco]).funcionarios[0];
    expect(f.rubricas.total_proventos_folha).toBe(0);
    expect(f.divergencias.some((d) => d.includes("não localizado"))).toBe(true);
    expect(f.correcoes).toEqual([]);
  });

  it("exceção fixa: contabilizado uma única vez e ADN = 0, sem divergência", () => {
    const cpf = EXCECAO_FOPAG.cpf;
    const cpfFormatado = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
    const bloco = [
      `Funcionário(a): ${EXCECAO_FOPAG.matricula} ${EXCECAO_FOPAG.nome}   CPF: ${cpfFormatado}`,
      `Cargo: ENFERMEIRO   Matrícula: ${EXCECAO_FOPAG.matricula}`,
      "1 SALARIO BASE 3.000,00 3.000,00",
      "207 INSALUBRIDADE 300,00 300,00",
      "109 ADIC. NOTURNO 250,00 250,00",
      "8000 INSS 300,00 300,00",
      "Total de Proventos 3.550,00",
      "Total de Descontos 300,00",
      "Total Líquido 3.250,00",
    ].join("\n");
    // Bloco repetido (ex.: dois PDFs) conta uma única vez.
    const r = parseFopagTexto([`${bloco}\n${bloco}`]);
    expect(r.funcionarios).toHaveLength(1);
    const f = r.funcionarios[0];
    expect(f.rubricas.adicional_noturno).toBe(0);
    expect(f.divergencias).toEqual([]);
    expect(f.correcoes.some((c) => c.includes("Exceção fixa"))).toBe(true);
  });

  it("confere a soma contra o RESUMO do documento sem poluir o funcionário", () => {
    const pagina = `${blocoEnfermagem(
      [
        "1 SALARIO BASE 2.000,00 2.000,00",
        "207 INSALUBRIDADE 200,00 200,00",
        "285 PLANTAO 100,00 100,00",
        "8000 INSS 180,00 180,00",
      ],
      ["Total de Proventos 2.300,00", "Total de Descontos 180,00", "Total Líquido 2.120,00"],
    )}
RESUMO
207 INSALUBRIDADE 200,00 200,00
285 PLANTAO 100,00 100,00
Total de Proventos 2.300,00
Total de Descontos 180,00
Total Líquido 2.120,00`;
    const r = parseFopagTexto([pagina]);
    // A linha de plantão do RESUMO não soma de novo no funcionário.
    expect(r.funcionarios[0].rubricas.plantao).toBe(100);
    expect(r.resumoConferencia?.confere).toBe(true);
    expect(r.resumoConferencia?.diferencaProventos).toBe(0);
    expect(r.resumoConferencia?.diferencasRubricas).toEqual([]);

    const divergente = parseFopagTexto([pagina.replace("RESUMO\n207", "RESUMO\n207").replace(
      "285 PLANTAO 100,00 100,00\nTotal de Proventos 2.300,00\nTotal de Descontos",
      "285 PLANTAO 150,00 150,00\nTotal de Proventos 2.350,00\nTotal de Descontos",
    )]);
    expect(divergente.resumoConferencia?.confere).toBe(false);
    expect(divergente.resumoConferencia?.diferencaProventos).toBe(-50);
  });

  it("gera AOA com cabeçalhos reconhecidos pelo motor de layouts", () => {
    const aoa = fopagParaAoa(parseFopagTexto([PAGINA]));
    expect(aoa[0]).toContain("CPF");
    expect(aoa[0]).toContain("AUX.FINANC.");
    expect(aoa[0]).toContain("1/3 FERIAS");
    expect(aoa[0]).toContain("AUX. FIN. PISO");
    expect(aoa).toHaveLength(2);
  });

  it("gera janelas que só cortam onde começa um novo funcionário", () => {
    const paginas = Array.from({ length: 8 }, (_, i) =>
      i % 3 === 0 ? "Funcionário(a): 1 FULANO" : "continuação de rubricas",
    );
    expect(janelasContinuas(8, paginas, 8)).toEqual([[1, 2, 3, 4, 5, 6, 7, 8]]);
    // Blocos começam nas páginas 1, 4 e 7 — o corte cai exatamente no início de um bloco.
    expect(janelasContinuas(8, paginas, 5)).toEqual([
      [1, 2, 3],
      [4, 5, 6, 7, 8],
    ]);
    // Sem indício de início de bloco, a janela seguinte repete a última página.
    const semMarcas = janelasContinuas(6, Array(6).fill("rubricas"), 3);
    expect(semMarcas[0]).toEqual([1, 2, 3]);
    expect(semMarcas[1][0]).toBe(3);
  });
});
