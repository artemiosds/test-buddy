/**
 * Exportação Excel da Planilha Geral de Servidores — 6 abas do modelo
 * institucional (GERAL CARGOS, QTD POR FUNÇÃO E SETOR ATIVOS, AFASTADOS,
 * VALORES SALARIAIS, VALOR FOLHA, PISO), com fórmulas vivas nos totais.
 *
 * Correções de 29/12/2026: agrupamento por FUNÇÃO (não cargo), PMM como
 * classe própria, bloco de médicos por lista definida (sem biomédico/
 * veterinário), pendências cadastrais sinalizadas, validade vencida
 * destacada, tabela de extras e faixas INSS/IRRF dos parâmetros gravados,
 * VALOR FOLHA por setor × Prestadores/FOPAG bruto/líquido (histórico
 * jan–abr/2026 rotulado; lacuna onde não há fonte), reconciliação das
 * duas fontes do Piso e gráfico de barras por fórmula (a biblioteca de
 * exportação não gera gráfico nativo do Excel).
 *
 * Sem permissão salarial, gera só as abas quantitativas. Célula sem fonte
 * fica vazia (lacuna), nunca zero inventado. Somente leitura.
 */
import * as XLSX from "xlsx-js-style";
import {
  linhasExportacaoComparativo,
  type LinhaComparada,
} from "@/lib/comparativo-relatorios";
import {
  CLASSES_DETALHADAS,
  ROTULO_CLASSE,
  SETORES_FOLHA,
  rotuloMacro,
  type LinhaFolhaMes,
  type LinhaPisoMensal,
  type LinhaReconciliacaoPiso,
  type LinhaValorSalarial,
  type MacroSetor,
  type ParametrosFinanceiros,
  type PlanilhaGeralDados,
} from "@/lib/planilha-geral-servidores";

const BORDA = { style: "thin", color: { rgb: "D9D9D9" } } as const;
const ESTILO_TITULO = {
  font: { bold: true, sz: 13, color: { rgb: "1F2937" } },
  alignment: { horizontal: "left", vertical: "center" },
} as const;
const ESTILO_CABECALHO = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 },
  fill: { fgColor: { rgb: "B45309" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: { top: BORDA, bottom: BORDA, left: BORDA, right: BORDA },
} as const;
const ESTILO_NOTA = {
  font: { italic: true, sz: 10, color: { rgb: "57534E" } },
  alignment: { horizontal: "left", vertical: "center", wrapText: true },
} as const;
const ESTILO_ALERTA = {
  font: { bold: true, color: { rgb: "991B1B" } },
  fill: { fgColor: { rgb: "FEE2E2" } },
  alignment: { horizontal: "left", vertical: "center", wrapText: true },
  border: { top: BORDA, bottom: BORDA, left: BORDA, right: BORDA },
} as const;
const ESTILO_ATENCAO = {
  font: { bold: true, color: { rgb: "92400E" } },
  fill: { fgColor: { rgb: "FEF3C7" } },
  alignment: { horizontal: "left", vertical: "center", wrapText: true },
  border: { top: BORDA, bottom: BORDA, left: BORDA, right: BORDA },
} as const;
const FORMATO_MOEDA = '"R$" #,##0.00';
const FORMATO_QTD = "#,##0";
const FORMATO_PCT = "0.0%";

type Celula = string | number | null;
type Formula = { ref: string; formula: string; valor: number | string | null; formato?: string };

function colunaLetra(indice: number): string {
  let n = indice + 1;
  let letra = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    letra = String.fromCharCode(65 + resto) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
}

function montarAba(
  wb: XLSX.WorkBook,
  nome: string,
  linhas: Celula[][],
  opts: {
    larguras: number[];
    cabecalhos?: number[];
    titulos?: number[];
    notas?: number[];
    alertas?: string[];
    atencoes?: string[];
    mesclagens?: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>;
    formulas?: Formula[];
    colunasMoeda?: number[];
    estilosCelulas?: Record<string, Record<string, unknown>>;
    congelar?: { xSplit: string; ySplit: string };
  },
) {
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  const cabecalhos = new Set(opts.cabecalhos ?? []);
  const titulos = new Set(opts.titulos ?? [0]);
  const notas = new Set(opts.notas ?? []);
  const moeda = new Set(opts.colunasMoeda ?? []);

  linhas.forEach((linha, r) => {
    linha.forEach((valor, c) => {
      const ref = XLSX.utils.encode_cell({ r, c });
      const cell = ws[ref];
      if (!cell) return;
      if (titulos.has(r)) {
        cell.s = ESTILO_TITULO;
        return;
      }
      if (notas.has(r)) {
        cell.s = ESTILO_NOTA;
        return;
      }
      if (cabecalhos.has(r)) {
        cell.s = ESTILO_CABECALHO;
        return;
      }
      const numerico = typeof valor === "number";
      if (numerico) cell.z = moeda.has(c) ? FORMATO_MOEDA : FORMATO_QTD;
      cell.s = {
        alignment: { horizontal: numerico ? "right" : "left", vertical: "center", wrapText: !numerico },
        border: { top: BORDA, bottom: BORDA, left: BORDA, right: BORDA },
      };
    });
  });

  for (const { ref, formula, valor, formato } of opts.formulas ?? []) {
    // Lacuna (valor null): cache vazio, nunca 0 — quem abre sem recalcular
    // não pode ler lacuna como zero.
    const cell =
      ws[ref] ??
      (valor == null
        ? { t: "s" as const, v: "" }
        : { t: typeof valor === "string" ? ("s" as const) : ("n" as const), v: valor });
    cell.f = formula;
    if (valor != null) cell.v = valor;
    else if (typeof cell.v === "number") cell.v = "";
    const col = XLSX.utils.decode_cell(ref).c;
    cell.z = formato ?? (moeda.has(col) ? FORMATO_MOEDA : FORMATO_QTD);
    cell.s = {
      font: { bold: true },
      alignment: { horizontal: "right", vertical: "center" },
      border: { top: BORDA, bottom: BORDA, left: BORDA, right: BORDA },
    };
    ws[ref] = cell;
  }

  for (const [ref, estilo] of Object.entries(opts.estilosCelulas ?? {})) {
    if (ws[ref]) ws[ref].s = { ...ws[ref].s, ...estilo };
  }
  for (const ref of opts.alertas ?? []) {
    if (ws[ref]) ws[ref].s = ESTILO_ALERTA;
  }
  for (const ref of opts.atencoes ?? []) {
    if (ws[ref]) ws[ref].s = ESTILO_ATENCAO;
  }

  ws["!cols"] = opts.larguras.map((wch) => ({ wch }));
  if (opts.mesclagens?.length) ws["!merges"] = opts.mesclagens;
  if (opts.congelar) ws["!freeze"] = opts.congelar;
  XLSX.utils.book_append_sheet(wb, ws, nome.slice(0, 31));
  return ws;
}

export type OpcoesExportacaoPlanilhaGeral = {
  dados: PlanilhaGeralDados;
  mapa?: MacroSetor[];
  valores?: LinhaValorSalarial[];
  folha?: LinhaFolhaMes[];
  piso?: LinhaPisoMensal[];
  reconciliacao?: LinhaReconciliacaoPiso[];
  parametros?: ParametrosFinanceiros | null;
  ano: number;
  competenciaLabel: string;
  unidadeLabel: string;
  /** Retrato atual × fechamento versionado × histórico importado. */
  fonteInfo: string;
  incluirSalariais: boolean;
  comparativo?: {
    rotuloAtual: string;
    rotuloAnterior: string;
    linhas: LinhaComparada[];
    listas?: Array<{ titulo: string; itens: string[] }>;
    aviso?: string | null;
  } | null;
};

const ABA_QTD = "QTD POR FUNÇÃO E SETOR ATIVOS";
const ABA_GERAL = "GERAL CARGOS";

export function montarWorkbookPlanilhaGeral(opts: OpcoesExportacaoPlanilhaGeral): XLSX.WorkBook {
  const { dados } = opts;
  const mapa = opts.mapa;
  const wb = XLSX.utils.book_new();
  const macros = dados.macros?.length ? dados.macros : [];
  const nFuncoes = dados.matriz.length;
  const qtdPrimeira = 4;
  const qtdUltima = qtdPrimeira + Math.max(nFuncoes, 1) - 1;
  const qtdLinhaTotais = qtdUltima + 1;
  const colTotalE = 1 + macros.length * 2;
  const colTotalP = colTotalE + 1;
  const colTotal = colTotalP + 1;
  const rotulo = (codigo: string) => (mapa ? rotuloMacro(codigo, mapa) : rotuloMacro(codigo));

  /* ---------------------------------------------------------- GERAL CARGOS */
  {
    const linhas: Celula[][] = [];
    const formulas: Formula[] = [];
    const alertas: string[] = [];
    linhas.push([`PLANILHA GERAL DE SERVIDORES — ${opts.competenciaLabel} · ${opts.unidadeLabel}`]);
    linhas.push([
      `A secretaria conta com ${dados.totalSecretaria} servidores no quadro (ativos + afastados); ` +
        `${dados.afastados.total} estão afastados e ${dados.ativos.total} estão ativos ` +
        `(${dados.trabalhando.total} em exercício, ${dados.feriasLicencaPremio} de férias/licença prêmio). ` +
        `Desligados fora do quadro: ${dados.desligados}. Médicos: ${dados.medicos.total} ` +
        `(${dados.medicos.efetivos} efetivos, ${dados.medicos.prestadores} prestadores/empresa, ${dados.medicos.pmm} PMM).`,
    ]);
    linhas.push([`FONTE: ${opts.fonteInfo}`]);
    linhas.push([]);
    linhas.push(["SERVIDORES ATIVOS NA SECRETARIA DE SAÚDE (por local)"]);
    const linhaCabecalho = linhas.length + 1;
    linhas.push(["LOCAL", ...macros.map(rotulo), "TOTAL"]);
    const linhaE = linhas.length + 1;
    linhas.push(["EFETIVOS", ...macros.map((m) => dados.porMacro[m]?.efetivos ?? 0), dados.ativos.efetivos]);
    const linhaP = linhas.length + 1;
    linhas.push(["PRESTADORES", ...macros.map((m) => dados.porMacro[m]?.prestadores ?? 0), dados.ativos.prestadores]);
    const linhaT = linhas.length + 1;
    linhas.push(["TOTAL", ...macros.map((m) => dados.porMacro[m]?.total ?? 0), dados.ativos.total]);
    macros.forEach((macro, i) => {
      const colQtdE = colunaLetra(1 + i * 2);
      const colQtdP = colunaLetra(2 + i * 2);
      const col = colunaLetra(1 + i);
      formulas.push(
        { ref: `${col}${linhaE}`, formula: `SUM('${ABA_QTD}'!${colQtdE}${qtdLinhaTotais})`, valor: dados.porMacro[macro]?.efetivos ?? 0 },
        { ref: `${col}${linhaP}`, formula: `SUM('${ABA_QTD}'!${colQtdP}${qtdLinhaTotais})`, valor: dados.porMacro[macro]?.prestadores ?? 0 },
        { ref: `${col}${linhaT}`, formula: `SUM(${col}${linhaE}:${col}${linhaP})`, valor: dados.porMacro[macro]?.total ?? 0 },
      );
      if ((macro === "PLANEJAMENTO" || macro === "CONSELHO_SAUDE" || macro === "SEM_MACRO") &&
          (dados.porMacro[macro]?.total ?? 0) >= 0) {
        alertas.push(`${col}${linhaCabecalho}`);
      }
    });
    const colTotalGeral = colunaLetra(1 + macros.length);
    formulas.push(
      { ref: `${colTotalGeral}${linhaE}`, formula: `SUM(B${linhaE}:${colunaLetra(macros.length)}${linhaE})`, valor: dados.ativos.efetivos },
      { ref: `${colTotalGeral}${linhaP}`, formula: `SUM(B${linhaP}:${colunaLetra(macros.length)}${linhaP})`, valor: dados.ativos.prestadores },
      { ref: `${colTotalGeral}${linhaT}`, formula: `SUM(B${linhaT}:${colunaLetra(macros.length)}${linhaT})`, valor: dados.ativos.total },
    );

    // Classes detalhadas de vínculo (E/P agrupado acima continua valendo).
    linhas.push([]);
    linhas.push(["CLASSES DE VÍNCULO DOS ATIVOS (detalhe; EFETIVOS + demais = PRESTADORES no agrupamento E/P)"]);
    const linhaCabClasses = linhas.length + 1;
    linhas.push(["CLASSE", "QTD", "GRÁFICO (barra por fórmula)", "% DOS ATIVOS"]);
    const primeiraClasse = linhas.length + 1;
    const maxClasse = Math.max(1, ...CLASSES_DETALHADAS.map((c) => dados.ativos.classes[c]));
    CLASSES_DETALHADAS.forEach((classe, i) => {
      const qtd = dados.ativos.classes[classe];
      const r = primeiraClasse + i;
      linhas.push([ROTULO_CLASSE[classe], qtd, "█".repeat(Math.max(qtd > 0 ? 1 : 0, Math.round((qtd / maxClasse) * 34))), dados.ativos.total ? qtd / dados.ativos.total : null]);
      formulas.push({
        ref: `C${r}`,
        formula: `REPT("█",MAX(IF(B${r}>0,1,0),ROUND(B${r}/MAX($B$${primeiraClasse}:$B$${primeiraClasse + CLASSES_DETALHADAS.length - 1})*34,0)))`,
        valor: "█".repeat(Math.max(qtd > 0 ? 1 : 0, Math.round((qtd / maxClasse) * 34))),
        formato: "@",
      });
    });
    CLASSES_DETALHADAS.forEach((classe, i) => {
      const r = primeiraClasse + i;
      formulas.push({
        ref: `D${r}`,
        formula: `IF(SUM($B$${primeiraClasse}:$B$${primeiraClasse + CLASSES_DETALHADAS.length - 1})=0,"",B${r}/SUM($B$${primeiraClasse}:$B$${primeiraClasse + CLASSES_DETALHADAS.length - 1}))`,
        valor: dados.ativos.total ? dados.ativos.classes[classe] / dados.ativos.total : null,
        formato: FORMATO_PCT,
      });
    });
    const linhaTotalClasses = linhas.length + 1;
    linhas.push(["TOTAL", dados.ativos.total, null]);
    formulas.push({
      ref: `B${linhaTotalClasses}`,
      formula: `SUM(B${primeiraClasse}:B${primeiraClasse + CLASSES_DETALHADAS.length - 1})`,
      valor: dados.ativos.total,
    });

    // Gráfico de barras: ativos por local.
    linhas.push([]);
    linhas.push(["GRÁFICO — ATIVOS POR LOCAL (Efetivos × Prestadores, barras empilhadas por fórmula com % dos ativos)"]);
    const linhaCabGrafico = linhas.length + 1;
    linhas.push(["LOCAL", "EFETIVOS", "PRESTADORES", "TOTAL", "GRÁFICO EFETIVOS", "GRÁFICO PRESTADORES", "% DOS ATIVOS"]);
    const primeiraGrafico = linhas.length + 1;
    const maxMacro = Math.max(1, ...macros.map((m) => dados.porMacro[m]?.total ?? 0));
    macros.forEach((macro, i) => {
      const c = dados.porMacro[macro] ?? { efetivos: 0, prestadores: 0, total: 0 };
      const r = primeiraGrafico + i;
      const col = colunaLetra(1 + i);
      linhas.push([rotulo(macro), c.efetivos, c.prestadores, c.total,
        "█".repeat(Math.max(c.efetivos > 0 ? 1 : 0, Math.round((c.efetivos / maxMacro) * 30))),
        "█".repeat(Math.max(c.prestadores > 0 ? 1 : 0, Math.round((c.prestadores / maxMacro) * 30))),
        dados.ativos.total ? c.total / dados.ativos.total : null]);
      formulas.push(
        { ref: `B${r}`, formula: `${col}${linhaE}`, valor: c.efetivos },
        { ref: `C${r}`, formula: `${col}${linhaP}`, valor: c.prestadores },
        { ref: `D${r}`, formula: `SUM(B${r}:C${r})`, valor: c.total },
        {
          ref: `E${r}`,
          formula: `REPT("█",MAX(IF(B${r}>0,1,0),ROUND(B${r}/MAX($D$${primeiraGrafico}:$D$${primeiraGrafico + macros.length - 1})*30,0)))`,
          valor: "█".repeat(Math.max(c.efetivos > 0 ? 1 : 0, Math.round((c.efetivos / maxMacro) * 30))),
          formato: "@",
        },
        {
          ref: `F${r}`,
          formula: `REPT("█",MAX(IF(C${r}>0,1,0),ROUND(C${r}/MAX($D$${primeiraGrafico}:$D$${primeiraGrafico + macros.length - 1})*30,0)))`,
          valor: "█".repeat(Math.max(c.prestadores > 0 ? 1 : 0, Math.round((c.prestadores / maxMacro) * 30))),
          formato: "@",
        },
        {
          ref: `G${r}`,
          formula: `IF(SUM($D$${primeiraGrafico}:$D$${primeiraGrafico + macros.length - 1})=0,"",D${r}/SUM($D$${primeiraGrafico}:$D$${primeiraGrafico + macros.length - 1}))`,
          valor: dados.ativos.total ? c.total / dados.ativos.total : null,
          formato: FORMATO_PCT,
        },
      );
    });

    linhas.push([]);
    linhas.push(["LISTA DE FUNÇÕES REAIS POR SERVIDORES ATIVOS"]);
    const linhaCabFuncoes = linhas.length + 1;
    linhas.push(["NOME DA FUNÇÃO", "EFETIVOS", "PRESTADORES", "TOTAL"]);
    const primeiraFuncao = linhas.length + 1;
    dados.matriz.forEach((linha, i) => {
      linhas.push([linha.funcao, linha.total.efetivos, linha.total.prestadores, linha.total.total]);
      const r = primeiraFuncao + i;
      const rQtd = qtdPrimeira + i;
      formulas.push(
        { ref: `B${r}`, formula: `SUM('${ABA_QTD}'!${colunaLetra(colTotalE)}${rQtd})`, valor: linha.total.efetivos },
        { ref: `C${r}`, formula: `SUM('${ABA_QTD}'!${colunaLetra(colTotalP)}${rQtd})`, valor: linha.total.prestadores },
        { ref: `D${r}`, formula: `SUM(B${r}:C${r})`, valor: linha.total.total },
      );
      if (linha.semFuncao) alertas.push(`A${r}`);
    });
    const ultimaFuncao = primeiraFuncao + Math.max(nFuncoes, 1) - 1;
    const linhaTotalFuncoes = linhas.length + 1;
    linhas.push(["TOTAL", dados.ativos.efetivos, dados.ativos.prestadores, dados.ativos.total]);
    formulas.push(
      { ref: `B${linhaTotalFuncoes}`, formula: `SUM(B${primeiraFuncao}:B${ultimaFuncao})`, valor: dados.ativos.efetivos },
      { ref: `C${linhaTotalFuncoes}`, formula: `SUM(C${primeiraFuncao}:C${ultimaFuncao})`, valor: dados.ativos.prestadores },
      { ref: `D${linhaTotalFuncoes}`, formula: `SUM(D${primeiraFuncao}:D${ultimaFuncao})`, valor: dados.ativos.total },
    );

    linhas.push([]);
    linhas.push(["ESPECÍFICOS MÉDICOS: CLÍNICOS E ESPECIALISTAS (lista definida; biomédico/veterinário fora)"]);
    const linhaCabMed = linhas.length + 1;
    linhas.push(["TIPO", "EFETIVOS", "PRESTADORES", "PMM", "TOTAL"]);
    const primeiraMed = linhas.length + 1;
    dados.medicos.linhas.forEach((linha, i) => {
      linhas.push([linha.rotulo, linha.efetivos, linha.prestadores, linha.pmm, linha.total]);
      const r = primeiraMed + i;
      formulas.push({ ref: `E${r}`, formula: `SUM(B${r}:D${r})`, valor: linha.total });
    });
    const ultimaMed = primeiraMed + Math.max(dados.medicos.linhas.length, 1) - 1;
    const linhaTotalMed = linhas.length + 1;
    linhas.push(["TOTAL", dados.medicos.efetivos, dados.medicos.prestadores, dados.medicos.pmm, dados.medicos.total]);
    for (const col of ["B", "C", "D", "E"]) {
      const idx = col.charCodeAt(0) - 65;
      formulas.push({
        ref: `${col}${linhaTotalMed}`,
        formula: `SUM(${col}${primeiraMed}:${col}${ultimaMed})`,
        valor: [null, dados.medicos.efetivos, dados.medicos.prestadores, dados.medicos.pmm, dados.medicos.total][idx] as number,
      });
    }

    linhas.push([]);
    linhas.push(["PENDÊNCIAS CADASTRAIS (sinalizadas, não distribuídas por chute)"]);
    const linhaCabPend = linhas.length + 1;
    linhas.push(["PENDÊNCIA", "QTD", "PROVIDÊNCIA"]);
    const pend = dados.pendencias;
    const pendencias: Array<[string, number, string]> = [
      ["ATIVOS SEM FUNÇÃO", pend.semFuncaoAtivos, "Informar a função no cadastro"],
      ["AFASTADOS SEM FUNÇÃO", pend.semFuncaoAfastados, "Informar a função no cadastro"],
      ["ATIVOS SEM MACRO-SETOR", pend.semMacroAtivos, "Lotar setor (SMS sem setor / ASSISTENCIA A SAUDE)"],
      ["PLANEJAMENTO (ativos no macro-setor)", pend.planejamentoAtivos, pend.planejamentoAtivos ? "Conferir lotação" : "Sem fonte: criar unidade/setor e lotar"],
      ["CONSELHO DE SAÚDE (ativos no macro-setor)", pend.conselhoAtivos, pend.conselhoAtivos ? "Conferir lotação" : "Sem fonte: criar unidade/setor e lotar"],
      ["AFASTADOS SEM VALIDADE", pend.afastadosSemValidade, "Informar início/validade do afastamento"],
      ["AFASTADOS COM VALIDADE VENCIDA", pend.afastadosValidadeVencida, "Renovar, encerrar ou corrigir a validade"],
      ["ATIVOS SEM SALÁRIO-BASE", pend.ativosSemSalarioBase, "Informar salário-base no cadastro"],
    ];
    pendencias.forEach(([nome, qtd, providencia], i) => {
      linhas.push([nome, qtd, providencia]);
      if (qtd > 0) alertas.push(`A${linhas.length}`);
      void i;
    });

    const linhaNota = linhas.length;
    linhas.push([
      "Notas: dimensão oficial = FUNÇÃO. Efetivos = vínculo Efetivo; Prestadores = demais vínculos " +
        "(Prestadores de Serviços, Contrato, Terceirizado-empresa, Comissionado e PMM). PMM pela função " +
        "(CLINICO GERAL PMM + CLINICO GERAL PMM/ESF). Ativos = ativo + férias + licença prêmio (status oficial). " +
        "Planejamento e Conselho de Saúde sem fonte no cadastro quando zerados. SEM MACRO-SETOR mantém o total fechado.",
    ]);

    montarAba(wb, ABA_GERAL, linhas, {
      larguras: [46, ...macros.map(() => 14), 14, 44],
      titulos: [0, linhaCabecalho - 2, linhaCabClasses - 2, linhaCabGrafico - 2, linhaCabFuncoes - 2, linhaCabMed - 2, linhaCabPend - 2],
      cabecalhos: [linhaCabecalho - 1, linhaCabClasses - 1, linhaCabGrafico - 1, linhaCabFuncoes - 1, linhaCabMed - 1, linhaCabPend - 1],
      notas: [1, 2, linhaNota],
      alertas,
      formulas,
      mesclagens: [
        { s: { r: 0, c: 0 }, e: { r: 0, c: macros.length + 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: macros.length + 1 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: macros.length + 1 } },
        { s: { r: linhaNota, c: 0 }, e: { r: linhaNota, c: macros.length + 1 } },
      ],
      congelar: { xSplit: "0", ySplit: "1" },
    });
  }

  /* ------------------------------------------------- QTD POR FUNÇÃO E SETOR */
  {
    const linhas: Celula[][] = [];
    const formulas: Formula[] = [];
    const alertas: string[] = [];
    linhas.push(["QUANTITATIVO POR FUNÇÃO E SETOR — ATIVOS"]);
    const cabMacro: Celula[] = ["NOME DA FUNÇÃO"];
    for (const macro of macros) cabMacro.push(rotulo(macro), null);
    cabMacro.push("TOTAL", null, null);
    linhas.push(cabMacro);
    const cabEP: Celula[] = [null];
    for (let i = 0; i < macros.length; i++) cabEP.push("EFETIVOS", "PRESTADORES");
    cabEP.push("TOTAL EFETIVOS", "TOTAL PRESTADORES", "TOTAL");
    linhas.push(cabEP);

    dados.matriz.forEach((linha, i) => {
      const r = qtdPrimeira + i;
      const celulas: Celula[] = [linha.funcao];
      for (const macro of macros) {
        celulas.push(linha.porMacro[macro]?.efetivos ?? 0, linha.porMacro[macro]?.prestadores ?? 0);
      }
      celulas.push(linha.total.efetivos, linha.total.prestadores, linha.total.total);
      linhas.push(celulas);
      const colsE = macros.map((_, j) => `${colunaLetra(1 + j * 2)}${r}`).join(",");
      const colsP = macros.map((_, j) => `${colunaLetra(2 + j * 2)}${r}`).join(",");
      formulas.push(
        { ref: `${colunaLetra(colTotalE)}${r}`, formula: `SUM(${colsE})`, valor: linha.total.efetivos },
        { ref: `${colunaLetra(colTotalP)}${r}`, formula: `SUM(${colsP})`, valor: linha.total.prestadores },
        { ref: `${colunaLetra(colTotal)}${r}`, formula: `${colunaLetra(colTotalE)}${r}+${colunaLetra(colTotalP)}${r}`, valor: linha.total.total },
      );
      if (linha.semFuncao) alertas.push(`A${r}`);
    });
    if (!nFuncoes) linhas.push(["SEM FUNÇÕES ATIVAS NO ESCOPO", ...Array(colTotal).fill(0)]);

    const totais: Celula[] = ["TOTAL"];
    for (const macro of macros) totais.push(dados.porMacro[macro]?.efetivos ?? 0, dados.porMacro[macro]?.prestadores ?? 0);
    totais.push(dados.ativos.efetivos, dados.ativos.prestadores, dados.ativos.total);
    linhas.push(totais);
    for (let c = 1; c <= colTotal; c++) {
      const col = colunaLetra(c);
      formulas.push({
        ref: `${col}${qtdLinhaTotais}`,
        formula: `SUM(${col}${qtdPrimeira}:${col}${qtdUltima})`,
        valor: typeof totais[c] === "number" ? (totais[c] as number) : null,
      });
    }
    const pares: Celula[] = ["TOTAL POR LOCAL"];
    for (const macro of macros) pares.push(dados.porMacro[macro]?.total ?? 0, null);
    pares.push(dados.ativos.total, null, null);
    linhas.push(pares);
    const linhaPares = qtdLinhaTotais + 1;
    macros.forEach((macro, i) => {
      const colE = colunaLetra(1 + i * 2);
      const colP = colunaLetra(2 + i * 2);
      formulas.push({
        ref: `${colE}${linhaPares}`,
        formula: `SUM(${colE}${qtdLinhaTotais}:${colP}${qtdLinhaTotais})`,
        valor: dados.porMacro[macro]?.total ?? 0,
      });
    });

    montarAba(wb, ABA_QTD, linhas, {
      larguras: [46, ...Array(macros.length * 2).fill(13), 15, 17, 12],
      cabecalhos: [1, 2],
      alertas,
      formulas,
      mesclagens: macros.map((_, i) => ({
        s: { r: 1, c: 1 + i * 2 },
        e: { r: 1, c: 2 + i * 2 },
      })),
      congelar: { xSplit: "1", ySplit: "3" },
    });
  }

  /* ------------------------------------------------------------ AFASTADOS */
  {
    const linhas: Celula[][] = [];
    const formulas: Formula[] = [];
    const alertas: string[] = [];
    const atencoes: string[] = [];
    linhas.push(["SERVIDORES AFASTADOS"]);
    linhas.push(["AFASTADOS POR SETORES", "EFETIVO", "PRES.", "TOTAL"]);
    const primeiraResumo = 3;
    macros.forEach((macro) => {
      const c = dados.afastadosPorMacro[macro] ?? { efetivos: 0, prestadores: 0, total: 0 };
      linhas.push([rotulo(macro), c.efetivos, c.prestadores, c.total]);
    });
    const ultimaResumo = primeiraResumo + macros.length - 1;
    const linhaTotalResumo = linhas.length + 1;
    linhas.push(["TOTAL", dados.afastados.efetivos, dados.afastados.prestadores, dados.afastados.total]);
    linhas.push([]);
    linhas.push([`TOTAL DE SERVIDORES AFASTADOS: ${dados.afastados.total} (efetivos ${dados.afastados.efetivos}, prestadores ${dados.afastados.prestadores})`]);
    linhas.push([]);
    const linhaCabLista = linhas.length + 1;
    linhas.push(["NOME", "FUNÇÃO", "CARGO", "MACRO-SETOR", "SETOR", "MOTIVO", "INÍCIO", "VALIDADE", "SITUAÇÃO DA VALIDADE", "VÍNCULO"]);
    const primeiraLista = linhas.length + 1;
    dados.afastadosLista.forEach((a, i) => {
      const r = primeiraLista + i;
      const situacao =
        a.validadeSituacao === "vencida"
          ? "VENCIDA"
          : a.validadeSituacao === "sem_validade"
            ? "SEM VALIDADE INFORMADA"
            : "VIGENTE";
      linhas.push([
        a.nome, a.funcao, a.cargo, rotulo(a.macro),
        a.setor || a.unidade || null, a.motivo, a.inicio, a.validade, situacao,
        a.classe === "efetivo" ? "EFETIVO" : "PRESTADOR",
      ]);
      if (a.validadeSituacao === "vencida") alertas.push(`H${r}`, `I${r}`);
      if (a.validadeSituacao === "sem_validade") atencoes.push(`I${r}`);
    });
    const ultimaLista = Math.max(primeiraLista, primeiraLista + dados.afastadosLista.length - 1);
    macros.forEach((macro, i) => {
      const r = primeiraResumo + i;
      const c = dados.afastadosPorMacro[macro] ?? { efetivos: 0, prestadores: 0, total: 0 };
      if (dados.afastadosLista.length) {
        formulas.push(
          { ref: `B${r}`, formula: `COUNTIFS($D$${primeiraLista}:$D$${ultimaLista},$A${r},$J$${primeiraLista}:$J$${ultimaLista},"EFETIVO")`, valor: c.efetivos },
          { ref: `C${r}`, formula: `COUNTIFS($D$${primeiraLista}:$D$${ultimaLista},$A${r},$J$${primeiraLista}:$J$${ultimaLista},"PRESTADOR")`, valor: c.prestadores },
        );
      }
      formulas.push({ ref: `D${r}`, formula: `SUM(B${r}:C${r})`, valor: c.total });
    });
    formulas.push(
      { ref: `B${linhaTotalResumo}`, formula: `SUM(B${primeiraResumo}:B${ultimaResumo})`, valor: dados.afastados.efetivos },
      { ref: `C${linhaTotalResumo}`, formula: `SUM(C${primeiraResumo}:C${ultimaResumo})`, valor: dados.afastados.prestadores },
      { ref: `D${linhaTotalResumo}`, formula: `SUM(D${primeiraResumo}:D${ultimaResumo})`, valor: dados.afastados.total },
    );
    const linhaNota = linhas.length;
    linhas.push([
      `Motivo e validade vêm do status oficial e das datas da situação no cadastro. ` +
        `Validade vencida destacada em vermelho (${dados.pendencias.afastadosValidadeVencida}); ` +
        `sem validade em amarelo (${dados.pendencias.afastadosSemValidade}). Sem CPF.`,
    ]);

    montarAba(wb, "AFASTADOS", linhas, {
      larguras: [44, 30, 30, 18, 36, 28, 14, 14, 24, 14],
      cabecalhos: [1, linhaCabLista - 1],
      notas: [linhaNota],
      alertas,
      atencoes,
      formulas,
      mesclagens: [{ s: { r: linhaNota, c: 0 }, e: { r: linhaNota, c: 9 } }],
      congelar: { xSplit: "0", ySplit: "2" },
    });
  }

  if (opts.incluirSalariais) {
    /* ---------------------------------------------------- VALORES SALARIAIS */
    {
      const valores = opts.valores ?? [];
      const linhas: Celula[][] = [];
      const formulas: Formula[] = [];
      linhas.push([`VALORES SALARIAIS POR FUNÇÃO — ${opts.competenciaLabel}`]);
      linhas.push([
        "NOME DA FUNÇÃO", "QTD ATIVOS", "BASE", "INSALUBRIDADE", "GRAT. NÍVEL SUPERIOR", "GDE",
        "GRAT. DE FUNÇÃO", "AUX. TRANSPORTE", "H.E 50%", "H.E 100%", "ADICIONAL NOTURNO",
        "PLANTÃO E SOBREAVISO", "PISO DE ENFERMAGEM", "BRUTO (rubricas disponíveis)", "INSS", "IRRF",
        "LÍQUIDO (rubricas disponíveis)", "LINHAS DO PISO", "SEM SALÁRIO-BASE",
      ]);
      const primeira = 3;
      valores.forEach((v, i) => {
        const r = primeira + i;
        const componentes = [
          v.base, v.insalubridade, v.gratNivelSuperior, v.gde, v.gratFuncao, v.auxTransporte,
          v.he50, v.he100, v.adicionalNoturno, v.plantaoSobreaviso, v.piso,
        ];
        const bruto = componentes.reduce<number>((a, x) => a + (x ?? 0), 0);
        const liquido = bruto - (v.inss ?? 0) - (v.irrf ?? 0);
        linhas.push([
          v.funcao, v.qtdAtivos, v.base, v.insalubridade, v.gratNivelSuperior, v.gde, v.gratFuncao,
          v.auxTransporte, v.he50, v.he100, v.adicionalNoturno, v.plantaoSobreaviso, v.piso,
          bruto, v.inss, v.irrf, liquido, v.qtdPiso, v.qtdSemBase,
        ]);
        formulas.push(
          { ref: `N${r}`, formula: `SUM(C${r}:M${r})`, valor: bruto },
          { ref: `Q${r}`, formula: `N${r}-O${r}-P${r}`, valor: liquido },
        );
      });
      const ultima = primeira + Math.max(valores.length, 1) - 1;
      const linhaTotal = linhas.length + 1;
      const somaCol = (extrair: (v: LinhaValorSalarial) => number | null) =>
        valores.reduce((a, v) => a + (extrair(v) ?? 0), 0);
      const brutoDe = (v: LinhaValorSalarial) =>
        [v.base, v.insalubridade, v.gratNivelSuperior, v.gde, v.gratFuncao, v.auxTransporte, v.he50, v.he100, v.adicionalNoturno, v.plantaoSobreaviso, v.piso]
          .reduce<number>((x, y) => x + (y ?? 0), 0);
      linhas.push([
        "TOTAL DA TABELA (soma por função, não é a folha)", valores.reduce((a, v) => a + v.qtdAtivos, 0),
        somaCol((v) => v.base), somaCol((v) => v.insalubridade), null, null,
        somaCol((v) => v.gratFuncao), somaCol((v) => v.auxTransporte), somaCol((v) => v.he50),
        somaCol((v) => v.he100), somaCol((v) => v.adicionalNoturno), somaCol((v) => v.plantaoSobreaviso),
        somaCol((v) => v.piso), valores.reduce((a, v) => a + brutoDe(v), 0),
        somaCol((v) => v.inss), somaCol((v) => v.irrf),
        valores.reduce((a, v) => a + brutoDe(v) - (v.inss ?? 0) - (v.irrf ?? 0), 0),
        valores.reduce((a, v) => a + v.qtdPiso, 0),
        valores.reduce((a, v) => a + v.qtdSemBase, 0),
      ]);
      const totalValores = linhas[linhaTotal - 1];
      for (const col of ["B", "C", "D", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S"]) {
        const idx = col.charCodeAt(0) - 65;
        formulas.push({
          ref: `${col}${linhaTotal}`,
          formula: `SUM(${col}${primeira}:${col}${ultima})`,
          valor: typeof totalValores[idx] === "number" ? (totalValores[idx] as number) : null,
        });
      }

      // Tabela de extras + faixas dos parâmetros gravados.
      const params = opts.parametros ?? null;
      linhas.push([]);
      linhas.push([
        params
          ? `VALORES DOS EXTRAS — parâmetros gravados no snapshot de folha${params.capturadoEm ? ` (capturado em ${params.capturadoEm})` : ""}` +
            `${params.salarioMinimo != null ? ` · salário mínimo gravado: ${params.salarioMinimo}` : ""}` +
            `${params.issPct != null ? ` · ISS ${params.issPct}%` : ""}${params.rppsPct != null ? ` · RPPS ${params.rppsPct}%` : ""}${params.adnPct != null ? ` · ADN ${params.adnPct}%` : ""}`
          : "VALORES DOS EXTRAS — sem parâmetros gravados localizados (lacuna)",
      ]);
      const linhaCabExtras = linhas.length + 1;
      linhas.push(["EXTRA", "VALOR", "FONTE NO PARÂMETRO GRAVADO"]);
      if (params) {
        for (const extra of params.extras) linhas.push([extra.rotulo, extra.valor, extra.detalhe]);
      }
      linhas.push([]);
      linhas.push(["TABELA DE DESCONTOS INSS — faixas gravadas nos parâmetros"]);
      const linhaCabInss = linhas.length + 1;
      linhas.push(["SALÁRIOS (até)", "PORCENTAGEM", "PARCELA A DEDUZIR"]);
      for (const faixa of params?.inssFaixas ?? []) {
        linhas.push([faixa.ate, faixa.pct / 100, faixa.deducao ?? null]);
      }
      linhas.push([]);
      linhas.push(["TABELA DE DESCONTOS IRRF — faixas gravadas nos parâmetros"]);
      const linhaCabIrrf = linhas.length + 1;
      linhas.push(["SALÁRIOS (até)", "PORCENTAGEM", "PARCELA A DEDUZIR"]);
      for (const faixa of params?.irrfFaixas ?? []) {
        linhas.push([faixa.ate ?? "ACIMA", faixa.pct / 100, faixa.deducao ?? 0]);
      }
      // Formato percentual nas colunas B das faixas (via fórmulas identidade).
      const marcarPct = (linhaCab: number, qtd: number, faixas: Array<{ pct: number }>) => {
        for (let i = 0; i < qtd; i++) {
          const r = linhaCab + 1 + i;
          formulas.push({ ref: `B${r}`, formula: `${faixas[i].pct / 100}`, valor: faixas[i].pct / 100, formato: FORMATO_PCT });
        }
      };
      marcarPct(linhaCabInss, params?.inssFaixas.length ?? 0, params?.inssFaixas ?? []);
      marcarPct(linhaCabIrrf, params?.irrfFaixas.length ?? 0, params?.irrfFaixas ?? []);

      const linhaNota = linhas.length;
      linhas.push([
        "Método: BASE = valor modal do salário-base dos ativos da função no cadastro; demais rubricas = mediana das linhas do Piso da competência " +
          "casadas pelo profissional. GRAT. NÍVEL SUPERIOR e GDE sem fonte direta por função (vazios; referência na tabela de extras). " +
          "Célula vazia = lacuna de fonte, não zero. BRUTO/LÍQUIDO somam apenas as rubricas disponíveis e não são a folha fechada.",
      ]);
      montarAba(wb, "VALORES SALARIAIS", linhas, {
        larguras: [46, 12, ...Array(15).fill(18), 14, 16],
        titulos: [0, linhaCabExtras - 2, linhaCabInss - 2, linhaCabIrrf - 2],
        cabecalhos: [1, linhaCabExtras - 1, linhaCabInss - 1, linhaCabIrrf - 1],
        notas: [linhaNota],
        formulas,
        colunasMoeda: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
        mesclagens: [{ s: { r: linhaNota, c: 0 }, e: { r: linhaNota, c: 18 } }],
        congelar: { xSplit: "1", ySplit: "2" },
      });
    }

    /* --------------------------------------------------------- VALOR FOLHA */
    {
      const folha = opts.folha ?? [];
      const linhas: Celula[][] = [];
      const formulas: Formula[] = [];
      linhas.push([`VALOR FOLHA ${opts.ano} — setor × Prestadores/FOPAG (formato do modelo)`]);
      linhas.push([
        "MÊS", "SETOR", "PRESTADORES BRUTO", "PRESTADORES LÍQUIDO", "FOPAG BRUTO", "FOPAG LÍQUIDO",
        "GERAL BRUTO", "GERAL LÍQUIDO", "SNAPSHOTS PREST.", "SNAPSHOTS FOPAG",
        "PROFISSIONAIS PREST.", "PROFISSIONAIS FOPAG", "FONTE / SITUAÇÃO",
      ]);
      const fonteRotulo = (f: LinhaFolhaMes) =>
        f.fonte === "historico_modelo"
          ? "HISTÓRICO IMPORTADO DO MODELO (sem recálculo)"
          : f.fonte === "sistema_calculado"
            ? `CALCULADO NO SISTEMA — frequências aprovadas × Folha Financeira configurada${f.semBaseCalculo ? ` (${f.semBaseCalculo} sem salário-base na configuração)` : ""}`
            : f.fonte === "sistema_sem_bruto_liquido"
            ? "Sistema tem snapshot sem bruto/líquido da folha (lacuna de valor; presença ao lado)"
            : f.temCompetencia
              ? "Competência sem snapshot de folha (lacuna)"
              : "Sem competência no sistema (lacuna)";
      const linhasTotalMes: number[] = [];
      for (const mesFolha of folha) {
        const primeiraSetor = linhas.length + 1;
        for (const setor of mesFolha.setores) {
          const r = linhas.length + 1;
          linhas.push([
            mesFolha.rotulo, setor.setor,
            setor.prestadoresBruto, setor.prestadoresLiquido,
            setor.fopagBruto, setor.fopagLiquido, null, null,
            setor.snapshotsPrestadores || null, setor.snapshotsFopag || null,
            setor.profissionaisPrestadores || null, setor.profissionaisFopag || null,
            fonteRotulo(mesFolha),
          ]);
          const geralBruto =
            setor.prestadoresBruto == null && setor.fopagBruto == null
              ? null
              : (setor.prestadoresBruto ?? 0) + (setor.fopagBruto ?? 0);
          const geralLiquido =
            setor.prestadoresLiquido == null && setor.fopagLiquido == null
              ? null
              : (setor.prestadoresLiquido ?? 0) + (setor.fopagLiquido ?? 0);
          formulas.push(
            { ref: `G${r}`, formula: `IF(COUNT(C${r},E${r})=0,"",SUM(C${r},E${r}))`, valor: geralBruto },
            { ref: `H${r}`, formula: `IF(COUNT(D${r},F${r})=0,"",SUM(D${r},F${r}))`, valor: geralLiquido },
          );
        }
        const ultimaSetor = linhas.length;
        const linhaTotal = linhas.length + 1;
        linhasTotalMes.push(linhaTotal);
        const somaSetor = (extrair: (s: LinhaFolhaMes["setores"][number]) => number | null) => {
          const vals = mesFolha.setores.map(extrair).filter((v): v is number => v != null);
          return vals.length ? vals.reduce((a, v) => a + v, 0) : null;
        };
        linhas.push([
          mesFolha.rotulo, "TOTAL",
          somaSetor((s) => s.prestadoresBruto), somaSetor((s) => s.prestadoresLiquido),
          somaSetor((s) => s.fopagBruto), somaSetor((s) => s.fopagLiquido),
          somaSetor((s) => (s.prestadoresBruto == null && s.fopagBruto == null ? null : (s.prestadoresBruto ?? 0) + (s.fopagBruto ?? 0))),
          somaSetor((s) => (s.prestadoresLiquido == null && s.fopagLiquido == null ? null : (s.prestadoresLiquido ?? 0) + (s.fopagLiquido ?? 0))),
          mesFolha.setores.reduce((a, s) => a + s.snapshotsPrestadores, 0) || null,
          mesFolha.setores.reduce((a, s) => a + s.snapshotsFopag, 0) || null,
          mesFolha.setores.reduce((a, s) => a + s.profissionaisPrestadores, 0) || null,
          mesFolha.setores.reduce((a, s) => a + s.profissionaisFopag, 0) || null,
          mesFolha.pisoGeral != null ? `Piso do mês (valor final): ${mesFolha.pisoGeral.toFixed(2)}` : "Piso do mês: lacuna",
        ]);
        for (const col of ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L"]) {
          const idx = col.charCodeAt(0) - 65;
          const valor = linhas[linhaTotal - 1][idx];
          formulas.push({
            ref: `${col}${linhaTotal}`,
            formula: `IF(COUNT(${col}${primeiraSetor}:${col}${ultimaSetor})=0,"",SUM(${col}${primeiraSetor}:${col}${ultimaSetor}))`,
            valor: typeof valor === "number" ? valor : null,
          });
        }
      }
      // Resumo anual por mês: Prestadores × FOPAG, variação e gráfico
      // empilhado por fórmula (duas barras coloridas, escala do líquido geral).
      linhas.push([]);
      linhas.push(["RESUMO — VALOR FOLHA POR MÊS (Prestadores × FOPAG; gráfico empilhado por fórmula)"]);
      const linhaCabResumo = linhas.length + 1;
      linhas.push([
        "MÊS", "PRESTADORES LÍQUIDO", "FOPAG LÍQUIDO", "GERAL BRUTO", "GERAL LÍQUIDO",
        "VARIAÇÃO LÍQUIDO %", "GRÁFICO PRESTADORES", "GRÁFICO FOPAG", "FONTE",
      ]);
      const primeiraResumo = linhas.length + 1;
      const estilosResumo: Record<string, Record<string, unknown>> = {};
      const totaisMes = folha.map((f) => ({
        prestLiq: f.setores.reduce((a, x) => a + (x.prestadoresLiquido ?? 0), 0),
        fopagLiq: f.setores.reduce((a, x) => a + (x.fopagLiquido ?? 0), 0),
        bruto: f.setores.reduce((a, x) => a + (x.prestadoresBruto ?? 0) + (x.fopagBruto ?? 0), 0),
        temValor: f.setores.some((x) => x.prestadoresLiquido != null || x.fopagLiquido != null),
      }));
      const maxLiquido = Math.max(1, ...totaisMes.map((t) => t.prestLiq + t.fopagLiq));
      const barra = (valor: number) => "█".repeat(Math.max(valor > 0 ? 1 : 0, Math.round((valor / maxLiquido) * 34)));
      folha.forEach((mesFolha, i) => {
        const r = primeiraResumo + i;
        const linhaTotal = linhasTotalMes[i];
        const t = totaisMes[i];
        const liquido = t.prestLiq + t.fopagLiq;
        const anterior = i > 0 && totaisMes[i - 1].temValor ? totaisMes[i - 1].prestLiq + totaisMes[i - 1].fopagLiq : null;
        const variacao = t.temValor && anterior ? liquido / anterior - 1 : null;
        linhas.push([
          mesFolha.rotulo,
          t.temValor ? t.prestLiq : null,
          t.temValor ? t.fopagLiq : null,
          t.temValor ? t.bruto : null,
          t.temValor ? liquido : null,
          variacao,
          t.temValor ? barra(t.prestLiq) : null,
          t.temValor ? barra(t.fopagLiq) : null,
          fonteRotulo(mesFolha),
        ]);
        formulas.push(
          { ref: `B${r}`, formula: `IF(D${linhaTotal}="","",D${linhaTotal})`, valor: t.temValor ? t.prestLiq : null },
          { ref: `C${r}`, formula: `IF(F${linhaTotal}="","",F${linhaTotal})`, valor: t.temValor ? t.fopagLiq : null },
          { ref: `D${r}`, formula: `IF(G${linhaTotal}="","",G${linhaTotal})`, valor: t.temValor ? t.bruto : null },
          { ref: `E${r}`, formula: `IF(H${linhaTotal}="","",H${linhaTotal})`, valor: t.temValor ? liquido : null },
          {
            ref: `F${r}`,
            formula: i === 0 ? `""` : `IF(OR(E${r}="",E${r - 1}="",E${r - 1}=0),"",E${r}/E${r - 1}-1)`,
            valor: variacao, formato: FORMATO_PCT,
          },
          {
            ref: `G${r}`,
            formula: `IF(B${r}="","",REPT("█",MAX(IF(B${r}>0,1,0),ROUND(B${r}/MAX($E$${primeiraResumo}:$E$${primeiraResumo + folha.length - 1})*34,0))))`,
            valor: t.temValor ? barra(t.prestLiq) : null, formato: "@",
          },
          {
            ref: `H${r}`,
            formula: `IF(C${r}="","",REPT("█",MAX(IF(C${r}>0,1,0),ROUND(C${r}/MAX($E$${primeiraResumo}:$E$${primeiraResumo + folha.length - 1})*34,0))))`,
            valor: t.temValor ? barra(t.fopagLiq) : null, formato: "@",
          },
        );
        estilosResumo[`G${r}`] = { font: { bold: true, color: { rgb: "0F766E" } }, alignment: { horizontal: "left", vertical: "center" } };
        estilosResumo[`H${r}`] = { font: { bold: true, color: { rgb: "B45309" } }, alignment: { horizontal: "left", vertical: "center" } };
      });
      const linhaNota = linhas.length;
      linhas.push([
        "Setores na ordem do modelo: " + SETORES_FOLHA.join(", ") + ". " +
          "Jan–abr/2026: histórico importado do modelo, rotulado, sem recálculo (maio fora: parcial/inconsistente). " +
          "Meses com frequência aprovada: valor CALCULADO pelo motor da Folha Financeira configurada sobre as linhas aprovadas " +
          "(uma por profissional/mês/tipo, espelho geral × setor deduplicado), rotulado na coluna FONTE — não é o valor oficial da FOPAG/prestadores. " +
          "Mês sem linha aprovada continua lacuna sinalizada, nunca zero.",
      ]);
      montarAba(wb, "VALOR FOLHA", linhas, {
        larguras: [16, 28, 20, 20, 18, 18, 18, 18, 16, 16, 20, 20, 56],
        estilosCelulas: estilosResumo,
        titulos: [0, linhaCabResumo - 2],
        cabecalhos: [1, linhaCabResumo - 1],
        notas: [linhaNota],
        formulas,
        colunasMoeda: [2, 3, 4, 5, 6, 7],
        mesclagens: [{ s: { r: linhaNota, c: 0 }, e: { r: linhaNota, c: 12 } }],
        congelar: { xSplit: "0", ySplit: "2" },
      });
    }

    /* ---------------------------------------------------------------- PISO */
    {
      const piso = opts.piso ?? [];
      const linhas: Celula[][] = [];
      const formulas: Formula[] = [];
      linhas.push([`PISO DA ENFERMAGEM ${opts.ano} — valor final mensal`]);
      linhas.push(["MÊS", "PRESTADORES", "FOPAG", "GERAL", "LINHAS DO PISO", "PROFISSIONAIS", "VALOR LÍQUIDO TOTAL (referência)", "FONTE"]);
      piso.forEach((p, i) => {
        const r = 3 + i;
        linhas.push([
          p.rotulo, p.prestadores, p.fopag, p.geral, p.qtd || null, p.profissionais || null,
          p.valorLiquidoTotal,
          p.fonte === "historico_modelo"
            ? "HISTÓRICO IMPORTADO DO MODELO"
            : p.fonte === "sistema"
              ? "piso_enfermagem (sistema)"
              : "LACUNA — sem linhas importadas",
        ]);
        formulas.push({
          ref: `D${r}`,
          formula: `IF(COUNT(B${r}:C${r})=0,"",SUM(B${r}:C${r}))`,
          valor: p.geral,
        });
      });
      const linhaTotal = linhas.length + 1;
      const soma = (extrair: (p: LinhaPisoMensal) => number | null) =>
        piso.reduce((a, p) => a + (extrair(p) ?? 0), 0);
      linhas.push([
        "TOTAL", soma((p) => p.prestadores), soma((p) => p.fopag), soma((p) => p.geral),
        piso.reduce((a, p) => a + p.qtd, 0), piso.reduce((a, p) => a + p.profissionais, 0),
        soma((p) => p.valorLiquidoTotal), null,
      ]);
      const totalPiso = linhas[linhaTotal - 1];
      for (const col of ["B", "C", "D", "E", "F", "G"]) {
        const idx = col.charCodeAt(0) - 65;
        formulas.push({
          ref: `${col}${linhaTotal}`,
          formula: `SUM(${col}3:${col}14)`,
          valor: typeof totalPiso[idx] === "number" ? (totalPiso[idx] as number) : null,
        });
      }

      // Reconciliação das duas fontes (nunca somadas).
      const reconciliacao = opts.reconciliacao ?? [];
      linhas.push([]);
      linhas.push(["RECONCILIAÇÃO DAS FONTES DO PISO — piso_enfermagem × piso_competencia_profissional (não somar)"]);
      const linhaCabRec = linhas.length + 1;
      linhas.push([
        "MÊS", "ENF. LINHAS", "ENF. PROFISSIONAIS", "ENF. VALOR FINAL", "ENF. VALOR LÍQUIDO",
        "COMP. LINHAS", "COMP. PROFISSIONAIS", "COMP. COMPLEMENTAÇÃO", "COMP. VALOR LÍQUIDO",
        "COMP. DIVERGENTES", "PROF. NAS DUAS", "SÓ ENF.", "SÓ COMP.",
        "DIFERENÇA COMPLEMENTAÇÃO − VALOR FINAL", "SITUAÇÃO",
      ]);
      reconciliacao.forEach((rec, i) => {
        const r = linhaCabRec + 1 + i;
        linhas.push([
          rec.rotulo, rec.enfLinhas || null, rec.enfProfissionais || null, rec.enfValorFinal,
          rec.enfValorLiquido, rec.cpLinhas || null, rec.cpProfissionais || null,
          rec.cpComplementacao, rec.cpValorLiquido, rec.cpDivergentes || null,
          rec.profissionaisAmbas || null, rec.profissionaisSoEnfermagem || null,
          rec.profissionaisSoCompetencia || null, rec.diferencaComplementacao, rec.situacao,
        ]);
        formulas.push({
          ref: `N${r}`,
          formula: `IF(COUNT(D${r},H${r})<2,"",H${r}-D${r})`,
          valor: rec.diferencaComplementacao,
        });
      });

      const linhaNota = linhas.length;
      linhas.push([
        "Fonte do valor mensal: piso_enfermagem (competência em texto), soma de valor_final; Prestadores = não-efetivos, FOPAG = efetivos. " +
          "piso_competencia_profissional é conferência: quando as duas fontes existem, os valores divergem e a diferença fica sinalizada — nunca somar as duas. " +
          "Mês vazio = sem linhas importadas (lacuna); jan–abr/2026 rotulados como histórico do modelo quando sem linha no sistema.",
      ]);
      montarAba(wb, "PISO", linhas, {
        larguras: [16, 20, 20, 20, 16, 16, 30, 34, 20, 16, 14, 12, 12, 24, 52],
        titulos: [0, linhaCabRec - 2],
        cabecalhos: [1, linhaCabRec - 1],
        notas: [linhaNota],
        formulas,
        colunasMoeda: [1, 2, 3, 6],
        mesclagens: [{ s: { r: linhaNota, c: 0 }, e: { r: linhaNota, c: 14 } }],
        congelar: { xSplit: "0", ySplit: "2" },
      });
    }
  }

  /* ---------------------------------------------------------- COMPARATIVO */
  if (opts.comparativo) {
    const comp = opts.comparativo;
    const linhasComp = opts.incluirSalariais
      ? comp.linhas
      : comp.linhas.filter((l) => l.formato !== "moeda");
    const linhas: Celula[][] = [];
    linhas.push([
      `COMPARATIVO COM O MÊS ANTERIOR — ${comp.rotuloAtual} x ${comp.rotuloAnterior} · ${opts.unidadeLabel}`,
    ]);
    const linhaCabecalho = linhas.length + 1;
    linhas.push(["INDICADOR", comp.rotuloAtual, comp.rotuloAnterior, "DIFERENÇA", "VARIAÇÃO %"]);
    for (const l of linhasExportacaoComparativo(linhasComp, comp.rotuloAtual, comp.rotuloAnterior)) {
      linhas.push([
        String(l.Indicador),
        typeof l[comp.rotuloAtual] === "number" ? (l[comp.rotuloAtual] as number) : String(l[comp.rotuloAtual]),
        typeof l[comp.rotuloAnterior] === "number" ? (l[comp.rotuloAnterior] as number) : String(l[comp.rotuloAnterior]),
        typeof l["Diferença"] === "number" ? (l["Diferença"] as number) : String(l["Diferença"]),
        typeof l["Variação %"] === "number" ? (l["Variação %"] as number) : String(l["Variação %"]),
      ]);
    }
    for (const lista of comp.listas ?? []) {
      linhas.push([]);
      linhas.push([`${lista.titulo.toUpperCase()} (${lista.itens.length})`]);
      for (const item of lista.itens) linhas.push([item]);
    }
    const linhaNota = linhas.length;
    linhas.push([
      comp.aviso ??
        "Quantitativo do cadastro é o retrato atual ou o fechamento da competência (ver FONTE na aba GERAL CARGOS). Sem CPF.",
    ]);
    montarAba(wb, "COMPARATIVO", linhas, {
      larguras: [56, 22, 22, 18, 16],
      cabecalhos: [linhaCabecalho - 1],
      notas: [linhaNota],
      mesclagens: [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
        { s: { r: linhaNota, c: 0 }, e: { r: linhaNota, c: 4 } },
      ],
      congelar: { xSplit: "0", ySplit: "2" },
    });
  }

  return wb;
}

export function exportarPlanilhaGeralServidoresXlsx(opts: OpcoesExportacaoPlanilhaGeral) {
  const wb = montarWorkbookPlanilhaGeral(opts);
  const sufixo = opts.incluirSalariais ? "completa" : "quantitativa";
  XLSX.writeFile(wb, `planilha-geral-servidores-${opts.ano}-${sufixo}.xlsx`, { bookType: "xlsx" });
}
