/**
 * Processa planilhas brutas de Prestadores sem gravar no banco de dados.
 * Identifica modelos, padroniza cargos e calcula os valores em centavos.
 *
 * Regras do fechamento mensal (decisão de Artemio, 28/12/2026):
 * - São exigidas as 10 planilhas de unidades; faltante bloqueia com a lista
 *   clara do que falta (o TFD é exigido mesmo sem enfermagem).
 * - Só profissionais de enfermagem entram.
 * - Fórmula única para todas as unidades (sem regra por unidade):
 *   BRUTO (K) = SUM(F:J); ISS (L) = ROUND(K*5%, 2);
 *   TOTAL FINAL (P) = H + J + M + N + O.
 * - Sem incentivo padrão automático: enfermeiro sem incentivo na planilha
 *   fica com incentivo em branco (zero), nunca preenchido pelo sistema.
 * - Exportação PRESTADORES_ENFERMAGEM_<MES>_AAAA_COMPLETO.xlsx com
 *   CONSOLIDADO_GERAL + RESUMO_UNIDADES + uma aba por unidade com
 *   enfermagem (unidade sem enfermagem consta no resumo, sem aba própria),
 *   cabeçalho na linha 4, dados a partir da linha 5, fórmulas reais em
 *   K/L/P (mesmo quando o resultado é zero, exibido em branco pelo formato
 *   da célula), linha de totais, zero = branco e CPF texto de 11 dígitos.
 */
import * as XLSXNamespace from "xlsx-js-style";
import type * as XLSX from "xlsx-js-style";
import type { OrigemPiso, PendenciaPiso } from "./piso-conferencia-ministerio";
import {
  FORMATO_MOEDA_ZERO_BRANCO, nomeArquivoPrestadoresOficial,
} from "./piso-nomes-arquivos";
const XL = ((XLSXNamespace as unknown as { default?: typeof XLSXNamespace }).default ?? XLSXNamespace) as typeof XLSXNamespace;

const norm = (v: unknown) => String(v ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "").trim();
const dinheiro = (v: unknown) => {
  if (typeof v === "number") return Math.round(v * 100);
  let s = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const reais = (cent: number) => Math.round(cent) / 100;
const cpf = (v: unknown) => {
  const s = String(v ?? "").replace(/\D/g, "");
  return s.length === 10 || s.length === 11 ? s.padStart(11, "0") : "";
};
const enfermeiro = (cargo: string) => /ENFERMEIR/.test(cargo) && !/TEC|AUX/.test(cargo);
const tecnico = (cargo: string) => /(?:TEC|TECNIC|AUX|AUXILIAR)/.test(cargo) && /ENFERM/.test(cargo);
const get = (r: unknown[], col: number) => col < 0 ? null : r[col];

/**
 * As 10 unidades exigidas no fechamento, na ordem oficial.
 * `codigo` é o identificador interno/aba; `rotulo` é o nome como a unidade
 * é conhecida nas planilhas de origem (usado na lista do que falta).
 */
export const UNIDADES_PRESTADORES = [
  { codigo: "H.M.O.", rotulo: "SAUDE-H.M.O" },
  { codigo: "UBS_S", rotulo: "UBS'S" },
  { codigo: "H.M.S.D.S.", rotulo: "H.M.S.D.S" },
  { codigo: "CAPS", rotulo: "CAPS" },
  { codigo: "VIG_EPIDEMIOLOGICA", rotulo: "DIV.NUCLEO VIG.EPIDEMIOLOGIA" },
  { codigo: "CER", rotulo: "CENTRO ESPECIALIZADO-CER" },
  { codigo: "CTA_VIG_SAUDE", rotulo: "DIV.VIG.SAUDE/CTA" },
  { codigo: "PREDIO_SECRETARIA", rotulo: "PREDIO SECRETARIA" },
  { codigo: "SAMU_I", rotulo: "SAMU I" },
  { codigo: "TFD", rotulo: "TFD" },
] as const;
const ROTULO_UNIDADE = new Map<string, string>(
  UNIDADES_PRESTADORES.map(u => [u.codigo, u.rotulo]),
);

function unidadeDoNome(nome: string) {
  const n = norm(nome);
  if (/HMSDS|MATERNIDADE|SAODOMINGOS/.test(n)) return "H.M.S.D.S.";
  if (/HMO|HOSPITALMUNICIPAL/.test(n)) return "H.M.O.";
  if (/UBS|UNIDADEBASICA/.test(n)) return "UBS_S";
  if (/SAMU/.test(n)) return "SAMU_I";
  if (/CAPS/.test(n)) return "CAPS";
  if (/EPIDEMIOLOG/.test(n)) return "VIG_EPIDEMIOLOGICA";
  if (/CTA|VIGSAUDE/.test(n)) return "CTA_VIG_SAUDE";
  if (/CENTROESPECIALIZADO|CER/.test(n)) return "CER";
  if (/TFD/.test(n)) return "TFD";
  if (/PREDIO|SECRETARIA/.test(n)) return "PREDIO_SECRETARIA";
  return null;
}
const MESES = ["JANEIRO","FEVEREIRO","MARCO","ABRIL","MAIO","JUNHO","JULHO","AGOSTO","SETEMBRO","OUTUBRO","NOVEMBRO","DEZEMBRO"];
function detectarCompetencia(s: string): string | null {
  const txt = String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const a = /(?:COMPETENCIA\s*)?(0?[1-9]|1[0-2])[\/.-](20\d\d)/.exec(txt);
  if (a) return `${a[2]}-${a[1].padStart(2,"0")}`;
  const b = /\b(20\d\d)[\/.-](0[1-9]|1[0-2])\b/.exec(txt);
  if (b) return `${b[1]}-${b[2]}`;
  const m = MESES.findIndex(m => new RegExp(`\\b${m}\\b`).test(txt));
  const year = /\b20\d\d\b/.exec(txt)?.[0];
  return m >= 0 && year ? `${year}-${String(m+1).padStart(2,"0")}` : null;
}

/** "2026-09" -> "PRESTADORES_ENFERMAGEM_SETEMBRO_2026_COMPLETO.xlsx". */
export function nomeArquivoPrestadores(competencia: string): string {
  return nomeArquivoPrestadoresOficial(competencia);
}

export type ArquivoPrestadores = { nome: string; workbook: XLSX.WorkBook };
export type LotePrestadores = {
  fontes: OrigemPiso[];
  competencia: string | null;
  workbook: XLSX.WorkBook;
  totaisPorUnidade: Record<string, number>;
  /** Códigos das unidades recebidas (das 10 exigidas). */
  unidadesPresentes: string[];
  /** Rótulos das unidades faltantes; vazio quando as 10 foram entregues. */
  unidadesFaltantes: string[];
  /** Nome oficial do arquivo completo para a competência esperada. */
  nomeArquivo: string;
};
/** A UNIDADE, B NOME, C CPF, D CARGO, E DIAS, F BASE, G INSALUBRIDADE,
 *  H H.E., I AD.NOTURNO, J PLANTÃO, K BRUTO, L ISS (5%), M INCENTIVO,
 *  N GRAT. INCENTIVO, O AUX. TRANSP., P TOTAL FINAL. */
const HEADERS = ["UNIDADE","NOME","C.P.F.","CARGO","DIAS","BASE","INSALUBRIDADE","H.E.",
  "AD.NOTURNO","PLANTÃO","BRUTO","ISS (5%)","INCENTIVO","GRAT. INCENTIVO",
  "AUX. TRANSP.","TOTAL FINAL"];

type RegistroPrestador = {
  unidade: string; nome: string; cpf: string; cargo: string; dias: unknown;
  /** Valores em centavos: F base, G insalubridade, H he, I adNoturno,
   *  J plantao, K bruto, L iss, M incentivo, N gratIncentivo, O auxTransp,
   *  P totalFinal. */
  cent: { base: number; ins: number; he: number; ad: number; plantao: number;
    bruto: number; iss: number; incentivo: number; grat: number; transp: number;
    totalFinal: number };
};

const MOEDA = "#,##0.00";
type Celula = XLSX.CellObject & { s?: Record<string, unknown> };
const BORDA = { style: "thin", color: { rgb: "FFB7C4D6" } };
const BORDAS = { top: BORDA, left: BORDA, bottom: BORDA, right: BORDA };
const ESTILO_TITULO = { font: { bold: true, sz: 13, name: "Arial" } };
const ESTILO_CABECALHO = {
  font: { bold: true, color: { rgb: "FFFFFFFF" }, sz: 11, name: "Arial" },
  fill: { patternType: "solid", fgColor: { rgb: "FF4F81BD" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: BORDAS,
};
const ESTILO_TOTAIS = {
  font: { bold: true, name: "Arial" },
  fill: { patternType: "solid", fgColor: { rgb: "FFD9E1F2" } },
  border: BORDAS,
};
const ESTILO_DADO = { font: { name: "Arial", sz: 11 }, border: BORDAS };

const celTexto = (v: unknown): Celula => ({ t: "s", v: String(v ?? "") });
/** CPF como texto de 11 dígitos (formato "@" impede o Excel de comer o zero). */
const celCpf = (v: string): Celula => ({ t: "s", v, z: "@" });
/** Zero = branco. */
const celMoeda = (cent: number): Celula =>
  cent === 0 ? { t: "z" } : { t: "n", v: reais(cent), z: MOEDA };
/** Fórmula sempre presente; resultado zero aparece em branco (formato). */
const celFormula = (f: string, cent: number): Celula =>
  ({ t: "n", f, v: reais(cent), z: FORMATO_MOEDA_ZERO_BRANCO });

/**
 * Monta uma aba no padrão do consolidado: título na linha 1, cabeçalho na
 * linha 4, dados a partir da linha 5 e linha de totais logo após os dados.
 * K/L/P são fórmulas reais; zero sai em branco (inclusive fórmula zerada).
 */
function abaPrestadores(titulo: string, registros: RegistroPrestador[]): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const por = (addr: string, cel: Celula, estilo: Record<string, unknown>) => {
    ws[addr] = { ...cel, s: estilo };
  };
  por("A1", celTexto(titulo), ESTILO_TITULO);
  HEADERS.forEach((h, c) =>
    por(`${XL.utils.encode_col(c)}4`, celTexto(h), ESTILO_CABECALHO));
  registros.forEach((reg, idx) => {
    const r = 5 + idx;
    const diasNum = typeof reg.dias === "number" ? reg.dias : Number(reg.dias);
    const celulas: Celula[] = [
      celTexto(reg.unidade),
      celTexto(reg.nome),
      celCpf(reg.cpf),
      celTexto(reg.cargo),
      Number.isFinite(diasNum) && diasNum !== 0 ? { t: "n", v: diasNum } : { t: "z" },
      celMoeda(reg.cent.base),
      celMoeda(reg.cent.ins),
      celMoeda(reg.cent.he),
      celMoeda(reg.cent.ad),
      celMoeda(reg.cent.plantao),
      celFormula(`SUM(F${r}:J${r})`, reg.cent.bruto),
      celFormula(`ROUND(K${r}*0.05,2)`, reg.cent.iss),
      celMoeda(reg.cent.incentivo),
      celMoeda(reg.cent.grat),
      celMoeda(reg.cent.transp),
      celFormula(`H${r}+J${r}+M${r}+N${r}+O${r}`, reg.cent.totalFinal),
    ];
    celulas.forEach((cel, c) =>
      por(`${XL.utils.encode_col(c)}${r}`, cel, ESTILO_DADO));
  });
  const linhaTotal = 5 + registros.length;
  por(`A${linhaTotal}`, celTexto("TOTAL"), ESTILO_TOTAIS);
  for (let c = 1; c < HEADERS.length; c++) {
    const col = XL.utils.encode_col(c);
    if (c >= 5 && registros.length) {
      const somaCent = registros.reduce((s, reg) => s + [
        reg.cent.base, reg.cent.ins, reg.cent.he, reg.cent.ad, reg.cent.plantao,
        reg.cent.bruto, reg.cent.iss, reg.cent.incentivo, reg.cent.grat,
        reg.cent.transp, reg.cent.totalFinal,
      ][c - 5], 0);
      por(`${col}${linhaTotal}`,
        celFormula(`SUM(${col}5:${col}${linhaTotal - 1})`, somaCent), ESTILO_TOTAIS);
    } else {
      por(`${col}${linhaTotal}`, { t: "z" }, ESTILO_TOTAIS);
    }
  }
  ws["!ref"] = XL.utils.encode_range({
    s: { r: 0, c: 0 }, e: { r: linhaTotal - 1, c: HEADERS.length - 1 },
  });
  ws["!cols"] = [20, 38, 16, 26, 7, 14, 15, 12, 13, 14, 14, 12, 14, 15, 13, 15]
    .map(wch => ({ wch }));
  ws["!freeze"] = { xSplit: 0, ySplit: 4 };
  return ws;
}

/** RESUMO_UNIDADES: as 10 unidades, contagem e totais F:P por unidade. */
function abaResumo(
  competenciaEsperada: string,
  registrosPorUnidade: Map<string, RegistroPrestador[]>,
): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const por = (addr: string, cel: Celula, estilo: Record<string, unknown>) => {
    ws[addr] = { ...cel, s: estilo };
  };
  por("A1", celTexto(`PRESTADORES ENFERMAGEM - RESUMO POR UNIDADE - COMPETÊNCIA ${competenciaEsperada}`),
    ESTILO_TITULO);
  const cabecalho = ["UNIDADE", "PROFISSIONAIS", ...HEADERS.slice(5)];
  cabecalho.forEach((h, c) =>
    por(`${XL.utils.encode_col(c)}4`, celTexto(h), ESTILO_CABECALHO));
  const chaves = ["base", "ins", "he", "ad", "plantao", "bruto", "iss",
    "incentivo", "grat", "transp", "totalFinal"] as const;
  const somasGerais = chaves.map(() => 0);
  let totalProfissionais = 0;
  UNIDADES_PRESTADORES.forEach(({ codigo, rotulo }, idx) => {
    const r = 5 + idx;
    const registros = registrosPorUnidade.get(codigo) ?? [];
    totalProfissionais += registros.length;
    por(`A${r}`, celTexto(rotulo), ESTILO_DADO);
    por(`B${r}`, registros.length ? { t: "n", v: registros.length } : { t: "z" }, ESTILO_DADO);
    chaves.forEach((chave, i) => {
      const soma = registros.reduce((s, reg) => s + reg.cent[chave], 0);
      somasGerais[i] += soma;
      por(`${XL.utils.encode_col(2 + i)}${r}`, celMoeda(soma), ESTILO_DADO);
    });
  });
  const linhaTotal = 5 + UNIDADES_PRESTADORES.length;
  por(`A${linhaTotal}`, celTexto("TOTAL GERAL"), ESTILO_TOTAIS);
  por(`B${linhaTotal}`,
    totalProfissionais ? { t: "n", v: totalProfissionais } : { t: "z" }, ESTILO_TOTAIS);
  somasGerais.forEach((soma, i) => {
    const col = XL.utils.encode_col(2 + i);
    por(`${col}${linhaTotal}`,
      celFormula(`SUM(${col}5:${col}${linhaTotal - 1})`, soma), ESTILO_TOTAIS);
  });
  ws["!ref"] = XL.utils.encode_range({
    s: { r: 0, c: 0 }, e: { r: linhaTotal - 1, c: cabecalho.length - 1 },
  });
  ws["!cols"] = [34, 15, 14, 15, 12, 13, 14, 14, 12, 14, 15, 13, 15].map(wch => ({ wch }));
  ws["!freeze"] = { xSplit: 0, ySplit: 4 };
  return ws;
}

/** Aceita arquivos XLSX separados; nunca confunde um consolidado pronto com arquivos brutos. */
export function processarPrestadoresLote(
  arquivos: ArquivoPrestadores[], competenciaEsperada: string, pendencias: PendenciaPiso[],
): LotePrestadores {
  const fontes: OrigemPiso[] = [];
  const registrosPorUnidade = new Map<string, RegistroPrestador[]>();
  const competencias = new Set<string>();
  const nomesUsados = new Set<string>();
  const totalUnidades: Record<string, number> = {};
  for (const arquivo of arquivos) {
    const unidadeArquivo = unidadeDoNome(arquivo.nome);
    const sheets = arquivo.workbook.SheetNames.filter(n => !/CONSOLIDADO/.test(norm(n)));
    for (const nomeAba of sheets) {
      const unidade = unidadeDoNome(nomeAba) ?? unidadeArquivo;
      if (!unidade) {
        pendencias.push({ tipo:"bloqueio", mensagem:`Unidade desconhecida: ${arquivo.nome}, aba ${nomeAba}.` });
        continue;
      }
      if (nomesUsados.has(unidade)) {
        pendencias.push({ tipo:"bloqueio", mensagem:`Unidade ${ROTULO_UNIDADE.get(unidade) ?? unidade} apareceu em mais de um arquivo ou aba.` });
        continue;
      }
      nomesUsados.add(unidade);
      const ws = arquivo.workbook.Sheets[nomeAba];
      const data = XL.utils.sheet_to_json(ws, { header:1, raw:true, defval:null }) as unknown[][];
      const titulo = String(data.slice(0,3).flat().filter(Boolean).join(" "));
      const comp = detectarCompetencia(titulo);
      if (comp) competencias.add(comp);
      else pendencias.push({tipo:"bloqueio",mensagem:`Competência não identificada em ${arquivo.nome} / ${nomeAba}.`});
      if (comp && comp !== competenciaEsperada)
        pendencias.push({tipo:"bloqueio",mensagem:`Competência divergente: ${arquivo.nome} / ${nomeAba} indica ${comp} (esperada ${competenciaEsperada}).`});
      const hi = data.findIndex(r => r.some(v => norm(v) === "NOME") &&
        r.some(v => norm(v) === "CPF") &&
        r.some(v => norm(v) === "CARGO"));
      if (hi < 0) {
        pendencias.push({tipo:"bloqueio",mensagem:`Cabeçalho de CPF/NOME/CARGO ausente em ${nomeAba}.`});
        registrosPorUnidade.set(unidade, []);
        totalUnidades[unidade] = 0;
        continue;
      }
      const h = data[hi].map(norm);
      const c = (...aliases:string[]) => h.findIndex(x => aliases.some(a=>norm(a)===x));
      const nm = c("NOME"), cp = c("CPF", "C.P.F."), cargoCol = c("CARGO");
      const dias = c("DIAS"), base = c("BASE"), ins = c("INSALUBRIDADE", "INSALUBIRADE");
      const he = c("H.E.","H E"), ad = c("AD.NOTURNO","AD. NOTURNO","AD NOTURNO");
      const plantao = c("PLANTÃO","PLANTÃO E SOBREAVISO","PLANTÃI E SOBREAVISO","PLANTO E SOBREAVISO");
      const grat = c("GRAT.INCENTIVO","GRAT. INCENTIVO"), trans = c("AUX. TRANSP.","AUX TRANSP");
      const inc = c("INCENTIVO");
      if ([base,ins,he,ad].some(i=>i<0)) pendencias.push({
        tipo:"bloqueio",mensagem:`Colunas financeiras faltando na unidade ${ROTULO_UNIDADE.get(unidade) ?? unidade}.`
      });
      const registros: RegistroPrestador[] = [];
      for (let i = hi+1;i<data.length;i++) {
        const row = data[i];
        const cargo = norm(get(row,cargoCol));
        if (!enfermeiro(cargo) && !tecnico(cargo)) continue;
        const id = cpf(get(row,cp));
        if (!id) {pendencias.push({tipo:"bloqueio",mensagem:`CPF ausente/incorreto em ${ROTULO_UNIDADE.get(unidade) ?? unidade}, linha ${i+1}.`});continue;}
        const baseC = dinheiro(get(row,base)), insC = dinheiro(get(row,ins));
        const heC = dinheiro(get(row,he)), adC = dinheiro(get(row,ad));
        const plantC = dinheiro(get(row,plantao));
        // Sem incentivo padrão automático: só vale o que está na planilha.
        const incentiveC = dinheiro(get(row,inc));
        const gratC = dinheiro(get(row,grat)), transC = dinheiro(get(row,trans));
        const bruto = baseC + insC + heC + adC + plantC;
        const iss = Math.round(bruto*0.05);
        // Fórmula única P = H + J + M + N + O, igual para todas as unidades.
        const final = heC + plantC + incentiveC + gratC + transC;
        fontes.push({ cpf:id, nome:String(get(row,nm)??""), origem:"PRESTADORES",
          unidade, adicional:reais(adC), encargo:reais(iss), variavel:reais(final) });
        registros.push({
          unidade, nome:String(get(row,nm)??""), cpf:id, cargo,
          dias:get(row,dias),
          cent:{ base:baseC, ins:insC, he:heC, ad:adC, plantao:plantC,
            bruto, iss, incentivo:incentiveC, grat:gratC, transp:transC,
            totalFinal:final },
        });
      }
      totalUnidades[unidade] = registros.length;
      registrosPorUnidade.set(unidade, registros);
    }
  }
  // Exigir/conferir as 10 unidades: faltante bloqueia listando o que falta.
  const unidadesPresentes = UNIDADES_PRESTADORES
    .filter(u => nomesUsados.has(u.codigo)).map(u => u.codigo);
  const unidadesFaltantes = UNIDADES_PRESTADORES
    .filter(u => !nomesUsados.has(u.codigo)).map(u => u.rotulo);
  if (unidadesFaltantes.length) pendencias.push({
    tipo:"bloqueio",
    mensagem:`Faltam ${unidadesFaltantes.length} das 10 planilhas de unidades de Prestadores: ${unidadesFaltantes.join("; ")}. Envie todas as 10 (inclusive o TFD, mesmo sem enfermagem) para fechar o mês.`,
  });
  if (competencias.size > 1)
    pendencias.push({tipo:"bloqueio",mensagem:"Arquivos de Prestadores possuem competências diferentes."});
  if (!fontes.length) pendencias.push({tipo:"bloqueio",mensagem:"Nenhum prestador de enfermagem encontrado."});
  const wb = XL.utils.book_new();
  const todos = UNIDADES_PRESTADORES
    .flatMap(u => registrosPorUnidade.get(u.codigo) ?? []);
  XL.utils.book_append_sheet(wb,
    abaPrestadores(`PRESTADORES ENFERMAGEM - COMPETÊNCIA ${competenciaEsperada}`, todos),
    "CONSOLIDADO_GERAL");
  XL.utils.book_append_sheet(wb, abaResumo(competenciaEsperada, registrosPorUnidade),
    "RESUMO_UNIDADES");
  for (const { codigo, rotulo } of UNIDADES_PRESTADORES) {
    const registros = registrosPorUnidade.get(codigo) ?? [];
    // Aba por unidade somente quando há enfermagem (ex.: TFD sem enfermagem
    // consta no resumo, sem aba própria).
    if (!registros.length) continue;
    XL.utils.book_append_sheet(wb,
      abaPrestadores(`PRESTADORES - ${rotulo} - COMPETÊNCIA ${competenciaEsperada}`, registros),
      codigo.slice(0,31));
  }
  return { fontes, competencia:competencias.size===1?[...competencias][0]:null,
    workbook:wb, totaisPorUnidade:totalUnidades,
    unidadesPresentes, unidadesFaltantes,
    nomeArquivo:nomeArquivoPrestadores(competenciaEsperada) };
}

export function baixarConsolidadoPrestadores(wb: XLSX.WorkBook): Uint8Array {
  const data = XL.write(wb, {type:"array",bookType:"xlsx",cellStyles:true}) as ArrayBuffer;
  return new Uint8Array(data);
}
