/**
 * Conciliação local FOPAG + Prestadores -> planilha-modelo do Ministério.
 * Não escreve no banco nem modifica o arquivo original em disco.
 * A IA pode extrair documentos, mas não participa dos cálculos.
 *
 * Regras do fechamento mensal (decisão de Artemio, 28/12/2026):
 * - Cruzamento por CPF normalizado como texto de 11 dígitos.
 * - O modelo do mês anterior preserva CNES/CBO/carga/salário base/
 *   insalubridade/encargo patronal: nos existentes só se escreve G/I/K
 *   (além de gravar CPF/CNES/CBO como texto e zero como branco).
 * - Valida a aba "PisoEnfermagem" e os cabeçalhos A–K oficiais.
 * - Entra/sai: quem não aparece na FOPAG nem nos Prestadores do mês sai do
 *   modelo; quem entrou só é incluído com CNES/CBO/carga/salário base/
 *   insalubridade/encargo patronal definidos — sem definição, vira
 *   pendência clara (não bloqueia sem explicar).
 * - Cadastros fixos são preservados sempre, sem bloquear.
 * - De-para auditável de CPF corrige divergências conhecidas das origens.
 * - Checklist de totais: G = ADN FOPAG + AD.NOTURNO Prestadores;
 *   I = TOTAL DESCONTO FOPAG + ISS Prestadores;
 *   K = TOTAL POSITIVOS FOPAG + TOTAL FINAL Prestadores.
 *   Diferença R$ 0,00 nas três colunas é condição de liberação.
 */
import * as Namespace from "xlsx-js-style";
import type * as XLSX from "xlsx-js-style";
import type { FopagExtracao } from "./piso-fopag-parser";
const XL = ((Namespace as unknown as { default?: typeof Namespace }).default ?? Namespace) as typeof Namespace;

/** Definição cadastral exigida para incluir um profissional novo no modelo. */
export type DefinicaoNovoPiso = {
  cnes?: string | null;
  cbo?: string | null;
  cargaHoraria?: number | null;
  salarioBase?: number | null;
  insalubridade?: number | null;
  encargoPatronal?: number | null;
  vantagemFixa?: number | null;
};

export type OrigemPiso = {
  cpf: string;
  nome: string;
  origem: "FOPAG" | "PRESTADORES";
  unidade: string;
  adicional: number;
  encargo: number;
  variavel: number;
  /** Definição cadastral opcional, usada apenas se o CPF for novo no modelo. */
  definicaoNovo?: DefinicaoNovoPiso;
};
export type PendenciaPiso = { tipo: "bloqueio" | "aviso"; mensagem: string };

/** Checklist de totais origem x gravado (valores em reais, 2 casas). */
export type ChecklistColunaPiso = { origem: number; gravado: number; diferenca: number };
export type ChecklistPiso = {
  g: ChecklistColunaPiso;
  i: ChecklistColunaPiso;
  k: ChecklistColunaPiso;
  ok: boolean;
};
/** Relatório entra/sai em contagens (sem CPF) + pendências dos novos. */
export type EntraSaiPiso = {
  entraram: number;
  sairam: number;
  fixosPreservados: number;
  pendenciasNovos: string[];
};

/** Linha nova a acrescentar ao modelo (uso interno da exportação). */
export type NovaLinhaPiso = {
  cpf: string;
  cnes: string;
  cbo: string;
  cargaHoraria: number;
  salarioBase: number;
  insalubridade: number;
  g: number;
  encargoPatronal: number;
  i: number;
  vantagemFixa: number | null;
  k: number;
};
/** Ajuste de cadastro fixo em linha existente do modelo. */
export type AjusteFixoPiso = {
  linha: number;
  cnes?: string;
  cbo?: string;
  /** Fixo sem origem no mês: G/I/K do mês anterior não podem permanecer. */
  limparGIK?: boolean;
  limparGIJK?: boolean;
};

export type AnalisePiso = {
  pendencias: PendenciaPiso[];
  fontes: OrigemPiso[];
  encontrados: number;
  totalModelo: number;
  alteracoes: number;
  competenciaFopag: string | null;
  competenciaPrestadores: string | null;
  valores: Map<number, { g: number; i: number; k: number }>;
  checklist: ChecklistPiso;
  entraSai: EntraSaiPiso;
  /** Linhas do modelo a remover (saíram; 1-based, sem os fixos). */
  linhasRemover: number[];
  /** Profissionais novos incluídos ao final do modelo. */
  novasLinhas: NovaLinhaPiso[];
  /** Ajustes dos cadastros fixos preservados. */
  ajustesFixos: AjusteFixoPiso[];
};

/**
 * De-para auditável de CPF: correções conhecidas de dígito divergente nas
 * origens (FOPAG/Prestadores) -> CPF correto do cadastro. Aplicado somente
 * às origens, antes do cruzamento; o CPF do modelo nunca é reescrito por
 * esta tabela. Cada aplicação gera aviso na conciliação (final do CPF).
 * Não acrescentar pares sem conferência documental: é tabela de auditoria.
 */
export const DE_PARA_CPF_PISO: Readonly<Record<string, string>> = {
  "02151416283": "02161416283",
  "02207971295": "02207971291",
  "04208127252": "04218127252",
  "83107789291": "83100789291",
};

/**
 * Cadastros fixos preservados sempre no modelo, mesmo sem origem no mês,
 * sem bloquear a exportação. Denilza/Luciene têm CNES/CBO definidos;
 * Teresinha (INSS) fica com G, I, J e K em branco.
 */
export const CADASTROS_FIXOS_PISO = [
  { nome: "Denilza", cpf: "04154360280", cnes: "0732370", cbo: "223565" },
  { nome: "Luciene", cpf: "01413266207", cnes: "6333192", cbo: "322205" },
  { nome: "Teresinha da Silva Duarte", cpf: "63096579253", limparGIJK: true },
] as const;
const FIXO_POR_CPF = new Map<string, (typeof CADASTROS_FIXOS_PISO)[number]>(
  CADASTROS_FIXOS_PISO.map(f => [f.cpf, f]),
);

const erro = (pendencias: PendenciaPiso[], mensagem: string) =>
  pendencias.push({ tipo: "bloqueio", mensagem });
const aviso = (pendencias: PendenciaPiso[], mensagem: string) =>
  pendencias.push({ tipo: "aviso", mensagem });
const normalizar = (v: unknown) => String(v ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const cpf = (v: unknown) => {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits.length === 10 || digits.length === 11 ? digits.padStart(11, "0") : "";
};
/** Normaliza e aplica o de-para auditável (somente origens). */
export function corrigirCpfOrigem(v: unknown): string {
  const id = cpf(v);
  return DE_PARA_CPF_PISO[id] ?? id;
}
const centavos = (v: unknown): number => {
  if (typeof v === "number") return Math.round(v * 100);
  let t = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (!t) return 0;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const moeda = (cent: number) => Math.round(cent) / 100;
const linhas = (sheet: XLSX.WorkSheet): unknown[][] =>
  XL.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true }) as unknown[][];
const cabecalho = (row: unknown[]) => row.map(normalizar);
const coluna = (headers: string[], ...nomes: string[]) =>
  headers.findIndex(h => nomes.some(n => h === normalizar(n)));
const cel = (row: unknown[], pos: number) => pos < 0 ? null : row[pos];
const tituloCompetencia = (sheet: XLSX.WorkSheet): string | null => {
  const texto = String(linhas(sheet).slice(0, 3).flat().filter(Boolean).join(" "));
  const m = /(?:COMPET[EÊ]NCIA\s*)?(0?[1-9]|1[0-2])[\/-](20\d{2})/i.exec(texto);
  if (m) return `${m[2]}-${m[1].padStart(2, "0")}`;
  const n = /\b(20\d{2})[\/-](0[1-9]|1[0-2])\b/.exec(texto);
  return n ? `${n[1]}-${n[2]}` : null;
};
const planilha = (wb: XLSX.WorkBook, padrao: RegExp) =>
  wb.Sheets[wb.SheetNames.find(n => padrao.test(n)) ?? wb.SheetNames[0]];
const brl = (cent: number) =>
  `R$ ${moeda(cent).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function carregarXlsx(bytes: ArrayBuffer): XLSX.WorkBook {
  return XL.read(new Uint8Array(bytes), { type: "array", cellStyles: true, cellFormula: true });
}

export function extrairFopagPlanilha(wb: XLSX.WorkBook, pendencias: PendenciaPiso[]): {
  fontes: OrigemPiso[]; competencia: string | null;
} {
  const sheet = planilha(wb, /CALCULO_PISO/);
  if (!sheet) { erro(pendencias, "Arquivo FOPAG sem aba de cálculo."); return { fontes: [], competencia: null }; }
  const data = linhas(sheet);
  const h = data.findIndex(r => r.some(v => normalizar(v) === "TOTAL POSITIVOS") && r.some(v => normalizar(v) === "CPF"));
  if (h < 0) { erro(pendencias, "FOPAG: cabeçalho TOTAL POSITIVOS/CPF não encontrado."); return { fontes: [], competencia: tituloCompetencia(sheet) }; }
  const headers = cabecalho(data[h]);
  // Guia: B = NOME DO PROFISSIONAL; "NOME" é o cabeçalho de arquivos antigos.
  const iCpf = coluna(headers, "CPF"), iNome = coluna(headers, "NOME DO PROFISSIONAL", "NOME");
  const iPos = coluna(headers, "TOTAL POSITIVOS"), iAdn = coluna(headers, "ADN");
  const iInss = coluna(headers, "INSS"), iIrrf = coluna(headers, "IRRF");
  if ([iCpf, iPos, iAdn, iInss, iIrrf].some(i => i < 0)) erro(pendencias, "FOPAG: colunas de CPF, vantagens, INSS, IRRF ou ADN ausentes.");
  const out: OrigemPiso[] = [];
  for (const [idx, row] of data.entries()) {
    if (idx <= h || !/^\d{11}$/.test(cpf(cel(row, iCpf)))) continue;
    // O TOTAL POSITIVOS pode ser uma fórmula sem cache; sempre recalculamos
    // as positivas C:Q (ou B:P no layout sem nome), incluindo 1/3 de férias,
    // férias normais e auxílio financeiro do piso quando presentes.
    const inicio = iNome >= 0 ? iNome + 1 : iCpf + 1;
    const variavel = row.slice(inicio, iPos).reduce<number>((s, v) => s + centavos(v), 0);
    out.push({ cpf: corrigirCpfOrigem(cel(row, iCpf)), nome: String(cel(row, iNome) ?? ""), origem: "FOPAG",
      unidade: "FOPAG", adicional: moeda(centavos(cel(row, iAdn))),
      encargo: moeda(centavos(cel(row, iInss)) + centavos(cel(row, iIrrf))),
      variavel: moeda(variavel) });
  }
  if (!out.length) erro(pendencias, "FOPAG: nenhum CPF reconhecido na aba de cálculo.");
  return { fontes: out, competencia: tituloCompetencia(sheet) };
}

export function extrairFopagPdf(extracoes: FopagExtracao[], pendencias: PendenciaPiso[]) {
  const fontes: OrigemPiso[] = [];
  const competencias = new Set<string>();
  const cpfsVistos = new Map<string, { nome: string; adicional: number; encargo: number; variavel: number }>();
  for (const e of extracoes) {
    if (e.competencia) competencias.add(e.competencia);
    for (const f of e.funcionarios) {
      if (!f.cpf || !/^\d{11}$/.test(cpf(f.cpf))) { erro(pendencias, `FOPAG PDF: ${f.nome ?? "sem nome"} sem CPF válido.`); continue; }
      if (f.divergencias.length) erro(pendencias, `FOPAG PDF: ${f.nome}: ${f.divergencias.join("; ")}`);
      const r = f.rubricas as unknown as Record<string, unknown>;
      // TOTAL POSITIVOS (C:Q): todas as vantagens, incluindo 1/3 de férias
      // (ferias_terco), férias normais (ferias_normais) e auxílio financeiro
      // do piso (aux_fin_piso). Acesso defensivo: rubrica ausente vale zero,
      // sem quebrar tipos quando o parser ainda não a emite.
      const positivas = [
        "aux_financeiro", "tempo_servico", "insalubridade",
        "ferias_terco", "ferias_normais",
        "hora_extra_50", "hora_extra_100",
        "plantao", "sobreaviso", "vale_transporte", "grat_funcao_vr", "grat_funcao_pct",
        "grat_nivel_superior", "incentivos", "aux_fin_piso",
      ].reduce((s, k) => s + centavos(r[k]), 0);
      const id = corrigirCpfOrigem(f.cpf);
      const registro = { cpf: id, nome: f.nome ?? "", origem: "FOPAG" as const, unidade: "FOPAG",
        adicional: moeda(centavos(r.adicional_noturno)),
        encargo: moeda(centavos(r.inss) + centavos(r.irrf)), variavel: moeda(positivas) };
      const anterior = cpfsVistos.get(id);
      if (anterior) {
        // Duas ocorrências idênticas podem vir de um PDF complementar.
        // Não somamos novamente; discrepâncias financeiras ficam bloqueadas.
        const mesmoNome = normalizar(anterior.nome) === normalizar(registro.nome);
        const mesmosValores = anterior.adicional === registro.adicional &&
          anterior.encargo === registro.encargo && anterior.variavel === registro.variavel;
        if (!mesmoNome || !mesmosValores)
          erro(pendencias, `CPF repetido nos PDFs FOPAG (final ${id.slice(-4)}) com dados divergentes. Verifique os documentos; nenhum valor será somado automaticamente.`);
        else aviso(pendencias,
          `CPF final ${id.slice(-4)} repetido em PDF complementar com os mesmos valores; considerado apenas uma vez.`);
        continue;
      }
      cpfsVistos.set(id, registro);
      fontes.push(registro);
    }
  }
  // O parser pode não reconhecer todas as rubricas de férias e vantagens.
  // Impedir liberação silenciosa quando faltam valores cuja origem é o PDF.
  for (const extracao of extracoes) {
    if (extracao.rubricasNaoReconhecidas.length || extracao.comDivergencia || extracao.cpfInvalido)
      erro(pendencias, "FOPAG PDF exige revisão de rubricas não reconhecidas, valores ou CPFs.");
  }
  if (competencias.size > 1) erro(pendencias, "Os PDFs FOPAG contêm competências diferentes.");
  if (!fontes.length) erro(pendencias, "Nenhum profissional extraído dos PDFs FOPAG.");
  return { fontes, competencia: competencias.size === 1 ? [...competencias][0] : null };
}

export function extrairPrestadores(wb: XLSX.WorkBook, pendencias: PendenciaPiso[]) {
  const sheet = planilha(wb, /CONSOLIDADO_GERAL/);
  if (!sheet || !wb.SheetNames.some(n => /CONSOLIDADO_GERAL/.test(n))) {
    erro(pendencias, "Prestadores: é necessária a aba CONSOLIDADO_GERAL para evitar duplicidades entre unidades.");
    return { fontes: [] as OrigemPiso[], competencia: null as string | null };
  }
  const data = linhas(sheet);
  const h = data.findIndex(r => r.some(v => normalizar(v) === "CPF" || normalizar(v) === "C P F") &&
    r.some(v => normalizar(v) === "UNIDADE"));
  if (h < 0) { erro(pendencias, "Prestadores: cabeçalho da aba consolidada não encontrado."); return { fontes: [], competencia: tituloCompetencia(sheet) }; }
  const headers = cabecalho(data[h]);
  const c = (...n: string[]) => coluna(headers, ...n);
  const cpfCol = c("CPF", "C.P.F."), unidadeCol = c("UNIDADE"), nomeCol = c("NOME");
  const base = c("BASE"), ins = c("INSALUBRIDADE"), he = c("H.E."), ad = c("AD.NOTURNO");
  const plantao = c("PLANTÃO"), incentivo = c("INCENTIVO");
  const grat = c("GRAT. INCENTIVO"), transp = c("AUX. TRANSP.");
  if ([cpfCol, unidadeCol, nomeCol, base, ins, he, ad, plantao, incentivo].some(i => i < 0))
    erro(pendencias, "Prestadores: faltam campos financeiros ou de identificação na aba consolidada.");
  const fontes: OrigemPiso[] = [];
  for (const [index, row] of data.entries()) {
    if (index <= h || !/^\d{11}$/.test(cpf(cel(row, cpfCol)))) continue;
    const unidade = String(cel(row, unidadeCol) ?? "");
    const ce = centavos(cel(row, he)), cp = centavos(cel(row, plantao));
    const ci = centavos(cel(row, incentivo)), cg = centavos(cel(row, grat)), ct = centavos(cel(row, transp));
    const bruto = [base, ins, he, ad, plantao].reduce((s, i) => s + centavos(cel(row, i)), 0);
    // Fórmula única TOTAL FINAL = H + J + M + N + O para todas as unidades;
    // recalculada porque a célula pode ser fórmula sem cache. Sem incentivo
    // padrão: incentivo ausente na planilha vale zero.
    const variavel = ce + cp + ci + cg + ct;
    fontes.push({ cpf: corrigirCpfOrigem(cel(row, cpfCol)), nome: String(cel(row, nomeCol) ?? ""),
      origem: "PRESTADORES", unidade, adicional: moeda(centavos(cel(row, ad))),
      encargo: moeda(Math.round(bruto * 0.05)), variavel: moeda(variavel) });
  }
  if (!fontes.length) erro(pendencias, "Prestadores: não foram encontrados CPFs na aba consolidada.");
  return { fontes, competencia: tituloCompetencia(sheet) };
}

/** Cabeçalhos oficiais A–K da aba PisoEnfermagem (comparação normalizada). */
export const CABECALHOS_MODELO_PISO = [
  "CPF PROFISSIONAL", "CNES EMPREGADOR", "CBO", "JORNADA SEMANAL (CARGA HORARIA)",
  "SALÁRIO BASE (MENSAL)", "INSALUBRIDADE", "ADICIONAL NOTURNO", "ENCARGO PATRONAL",
  "ENCARGO TRABALHISTA", "VANTAGEM FIXA (VFPG)", "VANTAGEM VARIÁVEL (VPVT)",
] as const;

const CAMPOS_NOVO: Array<[keyof DefinicaoNovoPiso, string]> = [
  ["cnes", "CNES"], ["cbo", "CBO"], ["cargaHoraria", "carga horária"],
  ["salarioBase", "salário base"], ["insalubridade", "insalubridade"],
  ["encargoPatronal", "encargo patronal"],
];

export function auditarPiso(args: {
  fopag: OrigemPiso[];
  prestadores: OrigemPiso[];
  modelo: XLSX.WorkBook;
  competencia: string;
  competenciaFopag: string | null;
  competenciaPrestadores: string | null;
  pendencias?: PendenciaPiso[];
  /** Definições cadastrais dos novos, por CPF (11 dígitos); alternativa a
   *  `definicaoNovo` em cada origem. */
  definicoesNovos?: Record<string, DefinicaoNovoPiso> | Map<string, DefinicaoNovoPiso>;
}): AnalisePiso {
  const pendencias = [...(args.pendencias ?? [])];
  for (const [rotulo, competencia] of [["FOPAG", args.competenciaFopag], ["PRESTADORES", args.competenciaPrestadores]] as const) {
    if (!competencia) erro(pendencias, `${rotulo}: competência não identificada; revise o documento original.`);
    else if (competencia !== args.competencia)
      erro(pendencias, `${rotulo}: documento indica ${competencia}, mas foi escolhida ${args.competencia}.`);
  }
  const fontesBrutas = [...args.fopag, ...args.prestadores];
  const fontes: OrigemPiso[] = [];
  const porCpf = new Map<string, OrigemPiso>();
  for (const registroBruto of fontesBrutas) {
    const id = corrigirCpfOrigem(registroBruto.cpf);
    if (!/^\d{11}$/.test(id)) {
      erro(pendencias, `CPF inválido na origem ${registroBruto.origem}: ${registroBruto.nome}.`); continue;
    }
    if (id !== cpf(registroBruto.cpf))
      aviso(pendencias, `De-para de CPF aplicado na origem ${registroBruto.origem}: final ${cpf(registroBruto.cpf).slice(-4)} corrigido para final ${id.slice(-4)} (${registroBruto.nome}).`);
    const registro = id === registroBruto.cpf ? registroBruto : { ...registroBruto, cpf: id };
    fontes.push(registro);
    if (porCpf.has(id)) erro(pendencias, `CPF repetido nas origens: final ${id.slice(-4)}.`);
    else porCpf.set(id, registro);
    if (![registro.adicional, registro.encargo, registro.variavel].every(Number.isFinite))
      erro(pendencias, `Valor financeiro inválido: ${registro.nome}.`);
  }
  // Aba oficial: precisa existir com esse nome; sem fallback silencioso.
  const sheet = args.modelo.Sheets["PisoEnfermagem"];
  if (!sheet) {
    erro(pendencias, `Modelo do Ministério: aba "PisoEnfermagem" não encontrada (abas do arquivo: ${args.modelo.SheetNames.join(", ") || "nenhuma"}). Nenhuma célula será alterada.`);
  }
  const data = sheet ? linhas(sheet) : [];
  const headers = sheet ? cabecalho(data[0] ?? []) : [];
  if (sheet) {
    const divergentes = CABECALHOS_MODELO_PISO
      .map((esperado, i) => headers[i] === normalizar(esperado) ? null
        : `${XL.utils.encode_col(i)} (esperado "${esperado}")`)
      .filter(Boolean);
    if (divergentes.length)
      erro(pendencias, `Modelo do Ministério: cabeçalhos A–K incompatíveis nas colunas ${divergentes.join(", ")}. Nenhuma célula será alterada.`);
  }
  const vistos = new Set<string>();
  const valores = new Map<number, { g: number; i: number; k: number }>();
  const linhasRemover: number[] = [];
  const ajustesFixos: AjusteFixoPiso[] = [];
  let fixosPreservados = 0;
  for (let n = 1; n < data.length; n++) {
    const row = data[n], id = cpf(row[0]);
    if (!/^\d{11}$/.test(id)) continue;
    if (vistos.has(id)) erro(pendencias, `CPF duplicado no modelo, final ${id.slice(-4)}.`);
    vistos.add(id);
    const fixo = FIXO_POR_CPF.get(id);
    const registro = porCpf.get(id);
    if (fixo) {
      fixosPreservados++;
      ajustesFixos.push({
        linha: n + 1,
        ...("cnes" in fixo ? { cnes: fixo.cnes, cbo: fixo.cbo } : {}),
        ...("limparGIJK" in fixo && fixo.limparGIJK
          ? { limparGIJK: true }
          : !registro ? { limparGIK: true } : {}),
      });
    }
    if (!registro) {
      // Entra/sai: sem origem no mês, sai do modelo — exceto cadastro fixo,
      // preservado sempre e sem bloquear.
      if (!fixo) linhasRemover.push(n + 1);
      continue;
    }
    if (fixo && "limparGIJK" in fixo && fixo.limparGIJK) {
      aviso(pendencias, `Cadastro fixo ${fixo.nome} consta nas origens, mas G, I, J e K permanecem em branco (INSS); o checklist apontará a diferença para conferência.`);
      continue;
    }
    valores.set(n + 1, { g: registro.adicional, i: registro.encargo, k: registro.variavel });
  }
  for (const fixo of CADASTROS_FIXOS_PISO) {
    if (!vistos.has(fixo.cpf))
      aviso(pendencias, `Cadastro fixo ${fixo.nome} não está no modelo do mês anterior; não foi inserido automaticamente por falta dos demais dados cadastrais (carga, salário base, insalubridade e encargo patronal).`);
  }
  // Novos: só entram com definição cadastral completa.
  const novasLinhas: NovaLinhaPiso[] = [];
  const pendenciasNovos: string[] = [];
  const definicaoDe = (registro: OrigemPiso): DefinicaoNovoPiso | undefined => {
    const mapa = args.definicoesNovos;
    const doMapa = mapa instanceof Map ? mapa.get(registro.cpf) : mapa?.[registro.cpf];
    return doMapa ?? registro.definicaoNovo;
  };
  for (const [id, registro] of porCpf) {
    if (vistos.has(id)) continue;
    const def = definicaoDe(registro);
    const faltando = CAMPOS_NOVO
      .filter(([chave]) => {
        const v = def?.[chave];
        return v === null || v === undefined || v === "" ||
          (typeof v === "number" && !Number.isFinite(v)) ||
          ((chave === "cnes" || chave === "cbo") && !/\d/.test(String(v)));
      })
      .map(([, rotulo]) => rotulo);
    if (faltando.length) {
      const mensagem = `Novo profissional não incluído: ${registro.nome || "sem nome"} (CPF final ${id.slice(-4)}, ${registro.origem}) está nas origens do mês, mas não no modelo e faltam definições de ${faltando.join(", ")}. Defina esses dados para incluí-lo; sem isso o checklist de totais não fecha em R$ 0,00.`;
      pendenciasNovos.push(mensagem);
      erro(pendencias, mensagem);
      continue;
    }
    novasLinhas.push({
      cpf: id,
      cnes: String(def!.cnes).replace(/\D/g, "").padStart(7, "0"),
      cbo: String(def!.cbo).replace(/\D/g, "").padStart(6, "0"),
      cargaHoraria: Number(def!.cargaHoraria),
      salarioBase: Number(def!.salarioBase),
      insalubridade: Number(def!.insalubridade),
      g: registro.adicional,
      encargoPatronal: Number(def!.encargoPatronal),
      i: registro.encargo,
      vantagemFixa: def!.vantagemFixa ?? null,
      k: registro.variavel,
    });
  }
  if (!valores.size && !novasLinhas.length)
    erro(pendencias, "Nenhuma correspondência entre origens e modelo.");
  // Checklist de totais: origem (FOPAG + Prestadores) x gravado no modelo.
  const somaOrigem = (campo: "adicional" | "encargo" | "variavel") =>
    [...porCpf.values()].reduce((s, r) => s + centavos(r[campo]), 0);
  const somaGravado = (campo: "g" | "i" | "k") =>
    [...valores.values()].reduce((s, v) => s + centavos(v[campo]), 0) +
    novasLinhas.reduce((s, v) => s + centavos(v[campo]), 0);
  const colunaChecklist = (origemCent: number, gravadoCent: number): ChecklistColunaPiso => ({
    origem: moeda(origemCent), gravado: moeda(gravadoCent),
    diferenca: moeda(gravadoCent - origemCent),
  });
  const checklist: ChecklistPiso = {
    g: colunaChecklist(somaOrigem("adicional"), somaGravado("g")),
    i: colunaChecklist(somaOrigem("encargo"), somaGravado("i")),
    k: colunaChecklist(somaOrigem("variavel"), somaGravado("k")),
    ok: false,
  };
  checklist.ok = [checklist.g, checklist.i, checklist.k]
    .every(c => centavos(c.diferenca) === 0);
  if (!checklist.ok) {
    const partes = ([["G (ADICIONAL NOTURNO)", checklist.g],
      ["I (ENCARGO TRABALHISTA)", checklist.i],
      ["K (VANTAGEM VARIÁVEL)", checklist.k]] as const)
      .filter(([, c]) => centavos(c.diferenca) !== 0)
      .map(([rotulo, c]) => `${rotulo}: origens ${brl(centavos(c.origem))} x gravado ${brl(centavos(c.gravado))} (diferença ${brl(centavos(c.diferenca))})`);
    erro(pendencias, `Checklist de totais não fecha em R$ 0,00 — ${partes.join("; ")}. A liberação exige diferença zero em G, I e K.`);
  }
  const entraSai: EntraSaiPiso = {
    entraram: novasLinhas.length,
    sairam: linhasRemover.length,
    fixosPreservados,
    pendenciasNovos,
  };
  if (entraSai.sairam || entraSai.entraram || fixosPreservados)
    aviso(pendencias, `Entra/sai do modelo: ${entraSai.entraram} incluído(s), ${entraSai.sairam} removido(s) por não constarem na FOPAG nem nos Prestadores do mês, ${fixosPreservados} cadastro(s) fixo(s) preservado(s).`);
  return { pendencias, fontes, encontrados: valores.size, totalModelo: vistos.size,
    alteracoes: valores.size * 3 + novasLinhas.length * 11 + linhasRemover.length,
    competenciaFopag: args.competenciaFopag,
    competenciaPrestadores: args.competenciaPrestadores, valores,
    checklist, entraSai, linhasRemover, novasLinhas, ajustesFixos };
}

type CelulaModelo = XLSX.CellObject & { s?: Record<string, unknown> };

/**
 * Mantém o arquivo modelo, sua ordem, estilos e colunas preservadas
 * (CNES/CBO/carga/salário base/insalubridade/encargo patronal/vantagem
 * fixa); nos existentes escreve somente G, I e K, grava CPF/CNES/CBO como
 * texto (CPF com 11 dígitos) e zero como branco. Remove quem saiu (exceto
 * fixos), preserva os cadastros fixos e acrescenta os novos definidos.
 * Só libera com checklist de totais em R$ 0,00 e sem bloqueio.
 */
export function exportarPisoConferido(modelo: XLSX.WorkBook, analise: AnalisePiso): Uint8Array {
  if (analise.pendencias.some(p => p.tipo === "bloqueio")) throw new Error("Pendências de conciliação impedem a exportação.");
  if (analise.checklist && !analise.checklist.ok)
    throw new Error("Checklist de totais G/I/K não fecha em R$ 0,00; exportação bloqueada.");
  const sheet = modelo.Sheets["PisoEnfermagem"] ?? modelo.Sheets[modelo.SheetNames[0]];
  if (!sheet) throw new Error("Modelo sem aba PisoEnfermagem.");
  const remover = new Set(analise.linhasRemover ?? []);
  const ajustes = new Map((analise.ajustesFixos ?? []).map(a => [a.linha, a]));
  // Coleta as células por linha para remover/acrescentar sem perder estilos.
  const celulasPorLinha = new Map<number, Map<string, CelulaModelo>>();
  let maiorLinha = 1;
  for (const addr of Object.keys(sheet)) {
    const m = /^([A-Z]+)(\d+)$/.exec(addr);
    if (!m) continue;
    const linha = Number(m[2]);
    maiorLinha = Math.max(maiorLinha, linha);
    if (!celulasPorLinha.has(linha)) celulasPorLinha.set(linha, new Map());
    celulasPorLinha.get(linha)!.set(m[1], sheet[addr] as CelulaModelo);
    delete sheet[addr];
  }
  const textoCodigo = (original: CelulaModelo | undefined, valor: string): CelulaModelo =>
    ({ ...original, t: "s", v: valor, f: undefined, z: "@" });
  const numeroOuBranco = (original: CelulaModelo | undefined, valor: number): CelulaModelo =>
    valor === 0
      ? { ...original, t: "z", v: undefined, f: undefined }
      : { ...original, t: "n", v: valor, f: undefined, z: original?.z ?? "#,##0.00" };
  const linhasFinais: Array<Map<string, CelulaModelo>> = [];
  let estiloReferencia = new Map<string, CelulaModelo>();
  for (let linha = 1; linha <= maiorLinha; linha++) {
    const celulas = celulasPorLinha.get(linha);
    if (!celulas || remover.has(linha)) continue;
    if (linha > 1) {
      const id = cpf(celulas.get("A")?.v);
      if (/^\d{11}$/.test(id)) {
        estiloReferencia = celulas;
        // Códigos como texto; CPF com 11 dígitos, CNES 7 e CBO 6 quando
        // gravados como número (zero à esquerda recuperado pelo tamanho).
        celulas.set("A", textoCodigo(celulas.get("A"), id));
        for (const [col, tamanho] of [["B", 7], ["C", 6]] as const) {
          const digitos = String(celulas.get(col)?.v ?? "").replace(/\D/g, "");
          if (digitos) celulas.set(col, textoCodigo(celulas.get(col),
            digitos.length < tamanho ? digitos.padStart(tamanho, "0") : digitos));
        }
        // Zero = branco nas colunas numéricas preservadas D–K.
        for (const col of ["D", "E", "F", "G", "H", "I", "J", "K"]) {
          const celula = celulas.get(col);
          if (celula && celula.t === "n" && Number(celula.v) === 0 && !celula.f)
            celulas.set(col, numeroOuBranco(celula, 0));
        }
        const ajuste = ajustes.get(linha);
        if (ajuste?.cnes) celulas.set("B", textoCodigo(celulas.get("B"), ajuste.cnes));
        if (ajuste?.cbo) celulas.set("C", textoCodigo(celulas.get("C"), ajuste.cbo));
        if (ajuste?.limparGIJK)
          for (const col of ["G", "I", "J", "K"])
            celulas.set(col, numeroOuBranco(celulas.get(col), 0));
        if (ajuste?.limparGIK)
          for (const col of ["G", "I", "K"])
            celulas.set(col, numeroOuBranco(celulas.get(col), 0));
        const valores = analise.valores.get(linha);
        if (valores && !ajuste?.limparGIJK) {
          celulas.set("G", numeroOuBranco(celulas.get("G"), valores.g));
          celulas.set("I", numeroOuBranco(celulas.get("I"), valores.i));
          celulas.set("K", numeroOuBranco(celulas.get("K"), valores.k));
        }
      }
    }
    linhasFinais.push(celulas);
  }
  for (const nova of analise.novasLinhas ?? []) {
    const ref = (col: string) => estiloReferencia.get(col);
    const celulas = new Map<string, CelulaModelo>([
      ["A", textoCodigo(ref("A"), nova.cpf)],
      ["B", textoCodigo(ref("B"), nova.cnes)],
      ["C", textoCodigo(ref("C"), nova.cbo)],
      ["D", numeroOuBranco(ref("D"), nova.cargaHoraria)],
      ["E", numeroOuBranco(ref("E"), nova.salarioBase)],
      ["F", numeroOuBranco(ref("F"), nova.insalubridade)],
      ["G", numeroOuBranco(ref("G"), nova.g)],
      ["H", numeroOuBranco(ref("H"), nova.encargoPatronal)],
      ["I", numeroOuBranco(ref("I"), nova.i)],
      ["J", numeroOuBranco(ref("J"), nova.vantagemFixa ?? 0)],
      ["K", numeroOuBranco(ref("K"), nova.k)],
    ]);
    linhasFinais.push(celulas);
  }
  let maiorColuna = 10; // K
  linhasFinais.forEach((celulas, idx) => {
    const linha = idx + 1;
    for (const [col, celula] of celulas) {
      sheet[`${col}${linha}`] = celula;
      maiorColuna = Math.max(maiorColuna, XL.utils.decode_col(col));
    }
  });
  sheet["!ref"] = XL.utils.encode_range({
    s: { r: 0, c: 0 }, e: { r: Math.max(0, linhasFinais.length - 1), c: maiorColuna },
  });
  // Mesclagens só fazem sentido no cabeçalho após remover/acrescentar linhas.
  if (Array.isArray(sheet["!merges"]))
    sheet["!merges"] = sheet["!merges"].filter(m => m.e.r === 0);
  const output = XL.write(modelo, { type: "array", bookType: "xlsx", cellStyles: true }) as ArrayBuffer;
  return new Uint8Array(output);
}
