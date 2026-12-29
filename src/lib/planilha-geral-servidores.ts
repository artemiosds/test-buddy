/**
 * Planilha Geral de Servidores — lógica pura de agregação.
 *
 * Reproduz a semântica da planilha institucional "PLANILHA SERVIDORES GERAL
 * REAL 2026" (6 abas: GERAL CARGOS, QTD POR FUNÇÃO E SETOR ATIVOS,
 * AFASTADOS, VALORES SALARIAIS, VALOR FOLHA e PISO).
 *
 * Correções de 29/12/2026 (proposta de 28/12/2026, Parte 1):
 *  - A dimensão oficial é a FUNÇÃO, não o cargo. Quem está sem função cai na
 *    linha "SEM FUNÇÃO (PENDÊNCIA CADASTRAL)" para o total fechar e a
 *    pendência ficar visível — nunca é distribuído por chute.
 *  - PMM é classe própria, pela função (CLINICO GERAL PMM + CLINICO GERAL
 *    PMM/ESF). Médicos saem de lista definida de funções/cargos
 *    (`FUNCOES_MEDICAS`/`CARGOS_MEDICOS`), nunca de busca por "MEDIC" —
 *    biomédico e médico veterinário ficam fora explicitamente.
 *  - Classes de vínculo detalhadas (Efetivo / Prestador / Comissionado /
 *    Terceirizado-empresa / PMM) exibidas junto do agrupamento E/P do
 *    modelo (E = Efetivo; P = todos os demais, inclusive PMM).
 *  - Macro-setores vêm de cadastro editável
 *    (`planilha_geral_macro_setores`); `MAPA_MACRO_SETORES` é só o padrão
 *    inicial/fallback. SEM MACRO-SETOR é resíduo tratado para o total
 *    fechar; Planejamento e Conselho de Saúde sem fonte saem sinalizados.
 *  - Fechamento mensal: snapshot imutável/versionado montado por
 *    `montarSnapshotPlanilha` e gravado pela RPC
 *    `planilha_geral_fechar_competencia`. Competência com snapshot
 *    reproduz o snapshot, não o cadastro de hoje; sem snapshot, a tela
 *    avisa que é retrato atual.
 *  - Financeiro sem inventar valor: tabela de extras e faixas INSS/IRRF
 *    dos parâmetros gravados nos snapshots de folha; as duas fontes do
 *    Piso (`piso_enfermagem` × `piso_competencia_profissional`)
 *    reconciliadas com divergência sinalizada, nunca somadas; VALOR
 *    FOLHA no formato do modelo (setor × Prestadores/FOPAG bruto/líquido)
 *    com lacuna onde não há fonte e histórico jan–abr/2026 importado do
 *    modelo, rotulado, sem recálculo.
 *
 * Regras anteriores mantidas:
 *  - Situação oficial = `profissionais.status`.
 *  - ATIVOS (quadro) = ativo + férias + licença prêmio. AFASTADOS =
 *    licenças/afastamentos que suspendem o exercício. DESLIGADOS fora do
 *    total da secretaria.
 *  - Célula sem fonte fica vazia (lacuna), nunca zero inventado.
 *
 * Módulo puro: sem Supabase, sem React. A busca de dados fica na rota.
 */
import { caixaAlta } from "./caixa-alta";

export type ClasseVinculo = "efetivo" | "prestador";
export type ClasseDetalhada = "efetivo" | "prestador" | "comissionado" | "terceirizado" | "pmm";

export const CLASSES_DETALHADAS: ClasseDetalhada[] = [
  "efetivo",
  "prestador",
  "comissionado",
  "terceirizado",
  "pmm",
];

export const ROTULO_CLASSE: Record<ClasseDetalhada, string> = {
  efetivo: "EFETIVO",
  prestador: "PRESTADOR",
  comissionado: "COMISSIONADO",
  terceirizado: "TERCEIRIZADO (EMPRESA)",
  pmm: "PMM",
};

export type ProfissionalPlanilha = {
  id: string;
  nome: string;
  cargo: string | null;
  funcao: string | null;
  unidade: string | null;
  setor: string | null;
  vinculoNome: string | null;
  vinculoNatureza: string | null;
  status: string | null;
  situacaoInicio: string | null;
  situacaoFim: string | null;
  salarioBase: number | null;
  salarioBruto: number | null;
  salarioLiquido: number | null;
  horasExtras: number | null;
  adicionalNoturno: number | null;
  gratificacao: number | null;
};

/** Linha de `piso_enfermagem` já classificada por vínculo/função. */
export type LinhaPisoPlanilha = {
  competencia: string;
  cargo: string | null;
  funcao: string | null;
  profissionalId: string | null;
  classe: ClasseVinculo;
  salarioBase: number | null;
  insalubridade: number | null;
  gratificacao: number | null;
  horaExtra50: number | null;
  horaExtra100: number | null;
  adicionalNoturno: number | null;
  plantaoSobreaviso: number | null;
  auxilioTransporte: number | null;
  pisoComplementacao: number | null;
  inss: number | null;
  irrf: number | null;
  valorLiquido: number | null;
  valorFinal: number | null;
};

/** Linha resumida de `piso_competencia_profissional` (segunda fonte). */
export type LinhaPisoCompetencia = {
  competencia: string;
  profissionalId: string | null;
  categoria: string | null;
  complementacao: number | null;
  valorLiquido: number | null;
  totalProventos: number | null;
  origemPiso: boolean;
  origemFopag: boolean;
  divergencia: boolean;
};

/** Resumo de snapshots de folha por competência/tipo/unidade. */
export type ResumoSnapshotFolha = {
  ano: number;
  mes: number;
  tipo: string;
  unidade: string | null;
  setor: string | null;
  snapshots: number;
  profissionais: number;
};

export const STATUS_ATIVOS = ["ativo", "ferias", "licenca_premio"] as const;
export const STATUS_AFASTADOS = [
  "afastado",
  "afastado_laudo",
  "atestado",
  "afastamento_inss",
  "licenca",
  "licenca_sem_vencimento",
  "licenca_maternidade",
  "licenca_saude",
  "licenca_luto",
  "licenca_estudo",
  "falta_pad",
  "vacancia",
  "cedido",
  "disposicao",
] as const;
export const STATUS_DESLIGADOS = ["desligado", "inativo", "exoneracao_pedido"] as const;

export const STATUS_LABEL: Record<string, string> = {
  ativo: "ATIVO",
  ferias: "FÉRIAS",
  licenca_premio: "LICENÇA PRÊMIO",
  afastado: "AFASTADO",
  afastado_laudo: "AFASTADO POR LAUDO",
  atestado: "ATESTADO",
  afastamento_inss: "AFASTAMENTO INSS",
  licenca: "LICENÇA",
  licenca_sem_vencimento: "LICENÇA SEM VENCIMENTO",
  licenca_maternidade: "LICENÇA MATERNIDADE",
  licenca_saude: "LICENÇA SAÚDE",
  licenca_luto: "LICENÇA LUTO",
  licenca_estudo: "LICENÇA ESTUDO",
  falta_pad: "FALTA / PAD",
  vacancia: "VACÂNCIA",
  cedido: "CEDIDO",
  disposicao: "À DISPOSIÇÃO",
  desligado: "DESLIGADO",
  inativo: "INATIVO",
  exoneracao_pedido: "EXONERAÇÃO A PEDIDO",
};

export function normalizarNome(valor: string | null | undefined): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------------------------------------------------------- médicos / PMM */

/** Funções do PMM (classe própria). Conferido: 12 + 2 = 14 em 28/12/2026. */
export const FUNCOES_PMM = ["CLINICO GERAL PMM", "CLINICO GERAL PMM/ESF"] as const;

/**
 * Lista definida de funções médicas. Quem tem função médica é médico;
 * quem está sem função médica mas tem cargo médico (ex.: pediatra sem
 * função, clínico exercendo direção) também entra, pelo cargo.
 * Biomédico, bioquímico e médico veterinário NÃO são médicos do bloco.
 */
export const FUNCOES_MEDICAS = [
  "CLINICO GERAL",
  "CLINICO GERAL EMPRESA",
  "CLINICO GERAL PMM",
  "CLINICO GERAL PMM/ESF",
  "MEDICOS PLANTONISTAS/EMPRESA",
  "ANESTESISTA/ EMPRESA",
  "CARDIOLOGISTA/ EMPRESA",
  "CIRURGIÃO GERAL/EMPRESA",
  "GINECOLOGISTA",
  "GINECOLOGISTA OBSTETRA/ EMPRESA",
  "MÉDICO AUDITOR/ EMPRESA",
  "NEUROLOGISTA EMPRESA",
  "ORTOPEDISTA",
  "ORTOPEDISTA / EMPRESA",
  "PEDIATRA/EMPRESA",
  "PSIQUIATRA EMPRESA",
  "ULTRASSONOGRAFISTA/EMPRESA",
  "UROLOGISTA/EMPRESA",
] as const;

export const CARGOS_MEDICOS = [
  "CLINICO GERAL",
  "CLINICO GERAL/ PLANTONISTA",
  "MEDICO CLINICO GERAL",
  "MEDICO PEDIATRA",
  "GINECOLOGISTA",
  "GINECOLOGISTA OBSTETRA",
  "ORTOPEDISTA",
  "ANESTESISTA",
  "MEDICO AUDITOR",
  "MEDICO CARDIOLOGISTA",
  "MEDICO CIRURGIÃO GERAL",
  "MEDICO ESPECIALISTA NEUROLOGIA",
  "MÉDICO ULTRASSONOGRAFISTA",
  "MEDICO UROLOGISTA",
  "PSIQUIATRA",
] as const;

/** Fora do bloco de médicos mesmo contendo "MEDIC" no nome. */
export const EXCLUSOES_MEDICOS = [
  "BIOMÉDICO(A)",
  "BIOMEDICO",
  "BIOQUÍMICO(A)",
  "MÉDICO(A) VETERINÁRIO(A)",
  "MEDICO VETERINARIO",
] as const;

const setNorm = (lista: readonly string[]) => new Set(lista.map((x) => normalizarNome(x)));
const FUNCOES_PMM_SET = setNorm(FUNCOES_PMM);
const FUNCOES_MEDICAS_SET = setNorm(FUNCOES_MEDICAS);
const CARGOS_MEDICOS_SET = setNorm(CARGOS_MEDICOS);
const EXCLUSOES_SET = setNorm(EXCLUSOES_MEDICOS);

export function ehPmm(funcao: string | null | undefined): boolean {
  return FUNCOES_PMM_SET.has(normalizarNome(funcao));
}

export function ehMedico(
  funcao: string | null | undefined,
  cargo: string | null | undefined,
): boolean {
  const f = normalizarNome(funcao);
  const c = normalizarNome(cargo);
  if (EXCLUSOES_SET.has(f) || EXCLUSOES_SET.has(c)) return false;
  return FUNCOES_MEDICAS_SET.has(f) || CARGOS_MEDICOS_SET.has(c);
}

/* ------------------------------------------------------------- macro-setor */

export type MacroSetor = {
  codigo: string;
  rotulo: string;
  /** Trechos do nome normalizado do SETOR que apontam para este macro-setor. */
  setores: string[];
  /** Trechos do nome normalizado da UNIDADE que apontam para este macro-setor. */
  unidades: string[];
  /** Unidade precisa ser exatamente este nome normalizado (ex.: LAB). */
  unidadeExata?: string | null;
  observacao: string;
  ordem?: number;
};

/**
 * Mapa padrão inicial. O cadastro editável é a tabela
 * `planilha_geral_macro_setores`; esta constante é o fallback quando a
 * tabela ainda não existe/está vazia e o seed da migration.
 * Planejamento e Conselho de Saúde não têm fonte no cadastro atual:
 * saem zerados e sinalizados até serem criados/lotados.
 */
export const MAPA_MACRO_SETORES: MacroSetor[] = [
  { codigo: "CONTABILIDADE", rotulo: "CONTABILIDADE", setores: ["CONTABILIDADE", "TESOURARIA"], unidades: [], observacao: "Setores DIRETORIA DE CONTABILIDADE e TESOURARIA DO FUNDO MUNICIPAL DE SAUDE (unidade SMS).", ordem: 10 },
  { codigo: "GABINETE", rotulo: "GABINETE", setores: ["GABINETE"], unidades: [], observacao: "Setor GABINETE DA SECRETARIO (A) (unidade SMS).", ordem: 13 },
  { codigo: "PLANEJAMENTO", rotulo: "PLANEJAMENTO", setores: ["PLANEJAMENTO"], unidades: ["PLANEJAMENTO"], observacao: "SEM FONTE NO CADASTRO: não há unidade/setor de Planejamento; quem está na SMS sem setor cai em SEM MACRO-SETOR.", ordem: 11 },
  { codigo: "CONSELHO_SAUDE", rotulo: "CONSELHO DE SAÚDE", setores: ["CONSELHO"], unidades: ["CONSELHO"], observacao: "SEM FONTE NO CADASTRO: não há unidade/setor do Conselho de Saúde.", ordem: 14 },
  { codigo: "DIR_ADM", rotulo: "DIR. ADM.", setores: ["DIVISAO ADMINISTRATIVO", "ALMOXARIFADO", "ASSESSORIA"], unidades: ["ALMOXARIFADO"], observacao: "Setores DIVISAO ADMINISTRATIVO e ASSESSORIA JURIDICA (SMS) + unidade ALMOXARIFADO CENTRAL DE MEDICAMENTOS.", ordem: 12 },
  { codigo: "HMSDS", rotulo: "HMSDS", setores: [], unidades: ["MATERNIDADE", "SAO DOMINGOS"], observacao: "Unidade HOSPITAL MATERNIDADE SAO DOMINGOS SAVIO.", ordem: 5 },
  { codigo: "HMO", rotulo: "HMO", setores: [], unidades: ["HOSPITAL MUNICIPAL"], observacao: "Unidade HOSPITAL MUNICIPAL DE ORIXIMINA.", ordem: 1 },
  { codigo: "LAB", rotulo: "LAB", setores: [], unidades: [], unidadeExata: "LABORATORIO MUNICIPAL", observacao: "Unidade LABORATORIO MUNICIPAL (o setor de análises de água da VISA continua na VISA).", ordem: 2 },
  { codigo: "VISA", rotulo: "VISA", setores: [], unidades: ["VIGILANCIA SANITARIA"], observacao: "Unidade UNIDADE VIGILANCIA SANITARIA ORIXIMINA (inclui endemias, epidemiologia e CTA).", ordem: 3 },
  { codigo: "CAPS", rotulo: "CAPS", setores: [], unidades: ["PSICOSSOCIAL", "CAPS"], observacao: "Unidade CENTRO DE ATENCAO PSICOSSOCIAL (CAPS II).", ordem: 4 },
  { codigo: "CER", rotulo: "CER", setores: [], unidades: ["REABILITACAO"], observacao: "Unidade CENTRO ESPECIALIZADO EM REABILITACAO II (CER II).", ordem: 6 },
  { codigo: "SAMU", rotulo: "SAMU", setores: [], unidades: ["ATENDIMENTO MOVEL", "SAMU"], observacao: "Unidade SERVICO DE ATENDIMENTO MOVEL DE URGENCIA (SAMU).", ordem: 7 },
  { codigo: "AB", rotulo: "AB", setores: [], unidades: ["ATENCAO BASICA", "AGENTE COMUNITARIO"], observacao: "Unidades ATENÇÃO BÁSICA + PROGRAMA DE AGENTE COMUNITARIO DE SAUDE (PACS).", ordem: 8 },
  { codigo: "TFD_REG", rotulo: "TFD REG", setores: [], unidades: ["CONTROLE AVALIACAO"], observacao: "Unidade CONTROLE AVALIACAO E AUDITORIA (TFD, casas de apoio e regulação).", ordem: 9 },
  { codigo: "SEM_MACRO", rotulo: "SEM MACRO-SETOR", setores: [], unidades: [], observacao: "Resíduo tratado: SMS sem setor informado e ASSISTENCIA A SAUDE. Coluna adicional para o total fechar; lotar no cadastro.", ordem: 15 },
];

/** Ordem de exibição das colunas, igual ao modelo (+ resíduo no fim). */
export const ORDEM_MACRO_SETORES = [
  "HMO", "LAB", "VISA", "CAPS", "HMSDS", "CER", "SAMU", "AB", "TFD_REG",
  "CONTABILIDADE", "PLANEJAMENTO", "DIR_ADM", "GABINETE", "CONSELHO_SAUDE",
  "SEM_MACRO",
] as const;

export function ordenarMapa(mapa: MacroSetor[]): MacroSetor[] {
  const ordemModelo = new Map<string, number>(ORDEM_MACRO_SETORES.map((c, i) => [c, i]));
  return [...mapa].sort(
    (a, b) =>
      (a.ordem ?? ordemModelo.get(a.codigo) ?? 99) - (b.ordem ?? ordemModelo.get(b.codigo) ?? 99) ||
      a.rotulo.localeCompare(b.rotulo, "pt-BR"),
  );
}

/** Linha da tabela `planilha_geral_macro_setores` -> MacroSetor. */
export function mapaDeLinhas(
  linhas: Array<Record<string, unknown>> | null | undefined,
): MacroSetor[] {
  if (!linhas?.length) return MAPA_MACRO_SETORES;
  const mapa: MacroSetor[] = linhas
    .filter((l) => l.ativo !== false && typeof l.codigo === "string")
    .map((l) => ({
      codigo: String(l.codigo),
      rotulo: caixaAlta(String(l.rotulo ?? l.codigo)),
      setores: Array.isArray(l.setores) ? l.setores.map(String) : [],
      unidades: Array.isArray(l.unidades) ? l.unidades.map(String) : [],
      unidadeExata: (l.unidade_exata as string | null) ?? null,
      observacao: String(l.observacao ?? ""),
      ordem: typeof l.ordem === "number" ? l.ordem : undefined,
    }));
  // SEM_MACRO é estrutural: se o cadastro o removeu, ele volta como resíduo.
  if (!mapa.some((m) => m.codigo === "SEM_MACRO")) {
    mapa.push(MAPA_MACRO_SETORES.find((m) => m.codigo === "SEM_MACRO")!);
  }
  return mapa.length ? mapa : MAPA_MACRO_SETORES;
}

export function macroSetorDe(
  unidade: string | null,
  setor: string | null,
  mapa: MacroSetor[] = MAPA_MACRO_SETORES,
): string {
  const u = normalizarNome(unidade);
  const s = normalizarNome(setor);
  for (const macro of mapa) {
    if (macro.codigo === "SEM_MACRO") continue;
    if (s && macro.setores.some((trecho) => s.includes(normalizarNome(trecho)))) return macro.codigo;
    if (macro.unidadeExata && u === normalizarNome(macro.unidadeExata)) return macro.codigo;
    if (u && macro.unidades.some((trecho) => u.includes(normalizarNome(trecho)))) return macro.codigo;
  }
  return "SEM_MACRO";
}

export function rotuloMacro(codigo: string, mapa: MacroSetor[] = MAPA_MACRO_SETORES): string {
  return mapa.find((m) => m.codigo === codigo)?.rotulo ?? codigo;
}

/* ----------------------------------------------------------------- classes */

export function classeVinculoDe(natureza: string | null, nome: string | null): ClasseVinculo {
  const n = normalizarNome(natureza);
  const v = normalizarNome(nome);
  return n === "EFETIVO" || v === "EFETIVO" ? "efetivo" : "prestador";
}

export function classeDetalhadaDe(p: {
  funcao: string | null;
  vinculoNatureza: string | null;
  vinculoNome: string | null;
}): ClasseDetalhada {
  if (ehPmm(p.funcao)) return "pmm";
  const n = normalizarNome(p.vinculoNatureza);
  const v = normalizarNome(p.vinculoNome);
  if (n === "EFETIVO" || v === "EFETIVO") return "efetivo";
  if (n === "COMISSIONADO" || v === "COMISSIONADO") return "comissionado";
  if (n === "TERCEIRIZADO" || v === "TERCEIRIZADO") return "terceirizado";
  return "prestador";
}

export function grupoStatus(status: string | null): "ativos" | "afastados" | "desligados" | "outros" {
  const s = (status ?? "").trim().toLowerCase();
  if ((STATUS_ATIVOS as readonly string[]).includes(s)) return "ativos";
  if ((STATUS_AFASTADOS as readonly string[]).includes(s)) return "afastados";
  if ((STATUS_DESLIGADOS as readonly string[]).includes(s)) return "desligados";
  return "outros";
}

/* -------------------------------------------------------------- agregação */

export type CelulaEP = {
  efetivos: number;
  prestadores: number;
  total: number;
  classes: Record<ClasseDetalhada, number>;
};

export const celulaVazia = (): CelulaEP => ({
  efetivos: 0,
  prestadores: 0,
  total: 0,
  classes: { efetivo: 0, prestador: 0, comissionado: 0, terceirizado: 0, pmm: 0 },
});

function somarCelula(celula: CelulaEP, classe: ClasseDetalhada) {
  celula.classes[classe] += 1;
  if (classe === "efetivo") celula.efetivos += 1;
  else celula.prestadores += 1;
  celula.total += 1;
}

export const FUNCAO_SEM_FUNCAO = "SEM FUNÇÃO (PENDÊNCIA CADASTRAL)";

export type LinhaMatrizFuncao = {
  funcao: string;
  semFuncao: boolean;
  porMacro: Record<string, CelulaEP>;
  total: CelulaEP;
  medicos: number;
  pmm: number;
};

/** Compatibilidade de nome com a versão anterior (matriz era por cargo). */
export type LinhaMatrizCargo = LinhaMatrizFuncao & { cargo: string };

export type AfastadoLinha = {
  nome: string;
  cargo: string;
  funcao: string;
  unidade: string;
  setor: string;
  macro: string;
  classe: ClasseVinculo;
  classeDetalhada: ClasseDetalhada;
  motivo: string;
  inicio: string | null;
  validade: string | null;
  validadeSituacao: "vencida" | "vigente" | "sem_validade";
};

export type LinhaMedicos = {
  rotulo: string;
  efetivos: number;
  prestadores: number;
  pmm: number;
  total: number;
};

export type PendenciasCadastro = {
  semFuncaoAtivos: number;
  semFuncaoAfastados: number;
  semMacroAtivos: number;
  planejamentoAtivos: number;
  conselhoAtivos: number;
  afastadosSemValidade: number;
  afastadosValidadeVencida: number;
  ativosSemSalarioBase: number;
  semSetor: number;
};

export type PlanilhaGeralDados = {
  totalCadastro: number;
  ativos: CelulaEP;
  trabalhando: CelulaEP;
  feriasLicencaPremio: number;
  afastados: CelulaEP;
  desligados: number;
  outrosStatus: number;
  totalSecretaria: number;
  /** Códigos de macro-setor na ordem de exibição usada nesta agregação. */
  macros: string[];
  porMacro: Record<string, CelulaEP>;
  /** Matriz FUNÇÃO × macro-setor dos ativos, ordenada por total desc. */
  matriz: LinhaMatrizFuncao[];
  afastadosPorMacro: Record<string, CelulaEP>;
  afastadosLista: AfastadoLinha[];
  medicos: {
    total: number;
    efetivos: number;
    prestadores: number;
    pmm: number;
    linhas: LinhaMedicos[];
  };
  pendencias: PendenciasCadastro;
  semSetor: number;
  vinculosAtivos: Array<{ nome: string; classe: ClasseVinculo; qtd: number }>;
};

export function agregarPlanilhaGeral(
  profissionais: ProfissionalPlanilha[],
  mapa: MacroSetor[] = MAPA_MACRO_SETORES,
  hoje: Date = new Date(),
): PlanilhaGeralDados {
  const macros = ordenarMapa(mapa).map((m) => m.codigo);
  const porMacro: Record<string, CelulaEP> = {};
  const afastadosPorMacro: Record<string, CelulaEP> = {};
  for (const codigo of macros) {
    porMacro[codigo] = celulaVazia();
    afastadosPorMacro[codigo] = celulaVazia();
  }
  const ativos = celulaVazia();
  const trabalhando = celulaVazia();
  const afastados = celulaVazia();
  let desligados = 0;
  let outrosStatus = 0;
  let semSetor = 0;
  const matrizMap = new Map<string, LinhaMatrizFuncao>();
  const afastadosLista: AfastadoLinha[] = [];
  const vinculosMap = new Map<string, { nome: string; classe: ClasseVinculo; qtd: number }>();
  const medicosMap = new Map<string, LinhaMedicos>();
  const pendencias: PendenciasCadastro = {
    semFuncaoAtivos: 0,
    semFuncaoAfastados: 0,
    semMacroAtivos: 0,
    planejamentoAtivos: 0,
    conselhoAtivos: 0,
    afastadosSemValidade: 0,
    afastadosValidadeVencida: 0,
    ativosSemSalarioBase: 0,
    semSetor: 0,
  };
  const hojeISO = hoje.toISOString().slice(0, 10);

  for (const p of profissionais) {
    const classeDet = classeDetalhadaDe(p);
    const classe = classeVinculoDe(p.vinculoNatureza, p.vinculoNome);
    const macro = macroSetorDe(p.unidade, p.setor, mapa);
    const grupo = grupoStatus(p.status);
    if (!p.setor) semSetor += 1;
    const funcaoRotulo = caixaAlta(p.funcao);
    const semFuncao = !funcaoRotulo;

    if (grupo === "ativos") {
      somarCelula(ativos, classeDet);
      somarCelula(porMacro[macro] ?? (porMacro[macro] = celulaVazia()), classeDet);
      if ((p.status ?? "").trim().toLowerCase() === "ativo") somarCelula(trabalhando, classeDet);
      if (semFuncao) pendencias.semFuncaoAtivos += 1;
      if (macro === "SEM_MACRO") pendencias.semMacroAtivos += 1;
      if (macro === "PLANEJAMENTO") pendencias.planejamentoAtivos += 1;
      if (macro === "CONSELHO_SAUDE") pendencias.conselhoAtivos += 1;
      if (!(typeof p.salarioBase === "number" && p.salarioBase > 0)) {
        pendencias.ativosSemSalarioBase += 1;
      }
      const funcao = semFuncao ? FUNCAO_SEM_FUNCAO : funcaoRotulo;
      let linha = matrizMap.get(funcao);
      if (!linha) {
        linha = { funcao, semFuncao, porMacro: {}, total: celulaVazia(), medicos: 0, pmm: 0 };
        for (const codigo of macros) linha.porMacro[codigo] = celulaVazia();
        matrizMap.set(funcao, linha);
      }
      somarCelula(linha.porMacro[macro] ?? (linha.porMacro[macro] = celulaVazia()), classeDet);
      somarCelula(linha.total, classeDet);
      const medico = ehMedico(p.funcao, p.cargo);
      if (medico) {
        linha.medicos += 1;
        if (classeDet === "pmm") linha.pmm += 1;
        // Rótulo do bloco de médicos: função médica; sem ela, o cargo.
        const rotulo =
          funcaoRotulo && FUNCOES_MEDICAS_SET.has(normalizarNome(p.funcao))
            ? funcaoRotulo
            : caixaAlta(p.cargo) || funcaoRotulo || "MÉDICO SEM FUNÇÃO/CARGO";
        const atual =
          medicosMap.get(rotulo) ?? { rotulo, efetivos: 0, prestadores: 0, pmm: 0, total: 0 };
        if (classeDet === "pmm") atual.pmm += 1;
        else if (classeDet === "efetivo") atual.efetivos += 1;
        else atual.prestadores += 1;
        atual.total += 1;
        medicosMap.set(rotulo, atual);
      }
      const nomeVinculo = caixaAlta(p.vinculoNome) || "SEM VÍNCULO";
      const atualV = vinculosMap.get(nomeVinculo) ?? { nome: nomeVinculo, classe, qtd: 0 };
      atualV.qtd += 1;
      vinculosMap.set(nomeVinculo, atualV);
    } else if (grupo === "afastados") {
      somarCelula(afastados, classeDet);
      somarCelula(afastadosPorMacro[macro] ?? (afastadosPorMacro[macro] = celulaVazia()), classeDet);
      if (semFuncao) pendencias.semFuncaoAfastados += 1;
      const validade = p.situacaoFim;
      const validadeSituacao: AfastadoLinha["validadeSituacao"] = !validade
        ? "sem_validade"
        : validade < hojeISO
          ? "vencida"
          : "vigente";
      if (validadeSituacao === "sem_validade") pendencias.afastadosSemValidade += 1;
      if (validadeSituacao === "vencida") pendencias.afastadosValidadeVencida += 1;
      afastadosLista.push({
        nome: caixaAlta(p.nome),
        cargo: caixaAlta(p.cargo) || "SEM CARGO",
        funcao: funcaoRotulo || FUNCAO_SEM_FUNCAO,
        unidade: caixaAlta(p.unidade),
        setor: caixaAlta(p.setor),
        macro,
        classe,
        classeDetalhada: classeDet,
        motivo: STATUS_LABEL[(p.status ?? "").trim().toLowerCase()] ?? caixaAlta(p.status),
        inicio: p.situacaoInicio,
        validade,
        validadeSituacao,
      });
    } else if (grupo === "desligados") {
      desligados += 1;
    } else {
      outrosStatus += 1;
    }
  }
  pendencias.semSetor = semSetor;

  const matriz = [...matrizMap.values()].sort(
    (a, b) =>
      Number(a.semFuncao) - Number(b.semFuncao) ||
      b.total.total - a.total.total ||
      a.funcao.localeCompare(b.funcao, "pt-BR"),
  );
  const ordemMacro = new Map(macros.map((c, i) => [c, i]));
  afastadosLista.sort(
    (a, b) =>
      (ordemMacro.get(a.macro) ?? 99) - (ordemMacro.get(b.macro) ?? 99) ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );
  const linhasMedicos = [...medicosMap.values()].sort(
    (a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR"),
  );

  return {
    totalCadastro: profissionais.length,
    ativos,
    trabalhando,
    feriasLicencaPremio: ativos.total - trabalhando.total,
    afastados,
    desligados,
    outrosStatus,
    totalSecretaria: ativos.total + afastados.total,
    macros,
    porMacro,
    matriz,
    afastadosPorMacro,
    afastadosLista,
    medicos: {
      total: linhasMedicos.reduce((a, l) => a + l.total, 0),
      efetivos: linhasMedicos.reduce((a, l) => a + l.efetivos, 0),
      prestadores: linhasMedicos.reduce((a, l) => a + l.prestadores, 0),
      pmm: linhasMedicos.reduce((a, l) => a + l.pmm, 0),
      linhas: linhasMedicos,
    },
    pendencias,
    semSetor,
    vinculosAtivos: [...vinculosMap.values()].sort((a, b) => b.qtd - a.qtd),
  };
}

/* -------------------------------------------------------- valores salariais */

/** Mediana de valores numéricos válidos; null sem nenhum valor. */
export function mediana(valores: Array<number | null | undefined>): number | null {
  const nums = valores
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!nums.length) return null;
  const meio = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[meio] : (nums[meio - 1] + nums[meio]) / 2;
}

/**
 * Valor modal (mais frequente, arredondado a centavos). Empate ou todos
 * distintos: mediana. Null sem nenhum valor válido (> 0 quando `positivos`).
 */
export function valorModal(
  valores: Array<number | null | undefined>,
  opts?: { somentePositivos?: boolean },
): number | null {
  const nums = valores.filter(
    (v): v is number =>
      typeof v === "number" && Number.isFinite(v) && (!opts?.somentePositivos || v > 0),
  );
  if (!nums.length) return null;
  const frequencia = new Map<number, number>();
  for (const v of nums) {
    const chave = Math.round(v * 100) / 100;
    frequencia.set(chave, (frequencia.get(chave) ?? 0) + 1);
  }
  const maior = Math.max(...frequencia.values());
  if (maior <= 1) return mediana(nums);
  const modais = [...frequencia.entries()].filter(([, n]) => n === maior).map(([v]) => v);
  return modais.length === 1 ? modais[0] : mediana(modais);
}

export type LinhaValorSalarial = {
  funcao: string;
  /** Compatibilidade: mesmo valor de `funcao`. */
  cargo: string;
  qtdAtivos: number;
  qtdSemBase: number;
  base: number | null;
  insalubridade: number | null;
  gratNivelSuperior: number | null;
  gde: number | null;
  gratFuncao: number | null;
  auxTransporte: number | null;
  he50: number | null;
  he100: number | null;
  adicionalNoturno: number | null;
  plantaoSobreaviso: number | null;
  piso: number | null;
  inss: number | null;
  irrf: number | null;
  /** Quantas linhas do Piso casaram com profissionais desta função. */
  qtdPiso: number;
};

/**
 * VALORES SALARIAIS por FUNÇÃO (ativos): base modal do cadastro; demais
 * rubricas pela mediana das linhas do Piso da competência casadas pelo
 * profissional (função dele), não por texto de cargo. GRAT. NÍVEL
 * SUPERIOR e GDE seguem sem fonte direta (lacuna sinalizada; os valores
 * de referência estão na tabela de extras dos parâmetros). Função sem
 * linha de piso fica só com a base.
 */
export function valoresSalariaisPorFuncao(
  profissionais: ProfissionalPlanilha[],
  piso: LinhaPisoPlanilha[],
): LinhaValorSalarial[] {
  const ativosPorFuncao = new Map<string, ProfissionalPlanilha[]>();
  for (const p of profissionais) {
    if (grupoStatus(p.status) !== "ativos") continue;
    const funcao = caixaAlta(p.funcao) || FUNCAO_SEM_FUNCAO;
    const lista = ativosPorFuncao.get(funcao) ?? [];
    lista.push(p);
    ativosPorFuncao.set(funcao, lista);
  }
  const pisoPorFuncao = new Map<string, LinhaPisoPlanilha[]>();
  for (const linha of piso) {
    const chave = caixaAlta(linha.funcao) || FUNCAO_SEM_FUNCAO;
    const lista = pisoPorFuncao.get(chave) ?? [];
    lista.push(linha);
    pisoPorFuncao.set(chave, lista);
  }

  const linhas: LinhaValorSalarial[] = [];
  for (const [funcao, profs] of ativosPorFuncao) {
    const doPiso = pisoPorFuncao.get(funcao) ?? [];
    const rubrica = (extrair: (l: LinhaPisoPlanilha) => number | null) =>
      doPiso.length ? mediana(doPiso.map(extrair).filter((v) => v != null && v !== 0)) : null;
    linhas.push({
      funcao,
      cargo: funcao,
      qtdAtivos: profs.length,
      qtdSemBase: profs.filter((p) => !(typeof p.salarioBase === "number" && p.salarioBase > 0)).length,
      base: valorModal(profs.map((p) => p.salarioBase), { somentePositivos: true }),
      insalubridade: rubrica((l) => l.insalubridade),
      gratNivelSuperior: null,
      gde: null,
      gratFuncao: rubrica((l) => l.gratificacao),
      auxTransporte: rubrica((l) => l.auxilioTransporte),
      he50: rubrica((l) => l.horaExtra50),
      he100: rubrica((l) => l.horaExtra100),
      adicionalNoturno: rubrica((l) => l.adicionalNoturno),
      plantaoSobreaviso: rubrica((l) => l.plantaoSobreaviso),
      piso: rubrica((l) => l.pisoComplementacao ?? l.valorFinal),
      inss: rubrica((l) => l.inss),
      irrf: rubrica((l) => l.irrf),
      qtdPiso: doPiso.length,
    });
  }
  return linhas.sort(
    (a, b) => b.qtdAtivos - a.qtdAtivos || a.funcao.localeCompare(b.funcao, "pt-BR"),
  );
}

/** Nome anterior mantido para não quebrar importações antigas. */
export const valoresSalariaisPorCargo = valoresSalariaisPorFuncao;

/* ------------------------------------------------------------------- meses */

export const MESES = [
  "JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO",
  "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO",
] as const;

/** "Julho 2026" / "07/2026" -> { ano, mes } (mes 1-12) ou null. */
export function parseCompetenciaTexto(texto: string | null | undefined): { ano: number; mes: number } | null {
  const t = normalizarNome(texto);
  const numerica = t.match(/(\d{1,2})[/-](\d{4})/);
  if (numerica) {
    const mes = Number(numerica[1]);
    const ano = Number(numerica[2]);
    return mes >= 1 && mes <= 12 ? { ano, mes } : null;
  }
  const anoMatch = t.match(/(\d{4})/);
  if (!anoMatch) return null;
  const idx = MESES.findIndex((m) => t.includes(normalizarNome(m)));
  return idx >= 0 ? { ano: Number(anoMatch[1]), mes: idx + 1 } : null;
}

/* -------------------------------------------------------------------- piso */

export type LinhaPisoMensal = {
  ano: number;
  mes: number;
  rotulo: string;
  prestadores: number | null;
  fopag: number | null;
  geral: number | null;
  qtd: number;
  profissionais: number;
  valorLiquidoTotal: number | null;
  /** Origem do valor: sistema, histórico importado do modelo ou lacuna. */
  fonte: "sistema" | "historico_modelo" | "lacuna";
};

/**
 * PISO mensal (12 meses do ano) a partir de `piso_enfermagem`:
 * valor do mês = soma de `valor_final`, Prestadores (não-efetivos) ×
 * FOPAG (efetivos). Mês sem linhas = lacuna (null), nunca zero.
 * Histórico importado do modelo só preenche mês sem linha no sistema,
 * rotulado — nunca recalcula nem mistura com o sistema.
 */
export function pisoMensal(
  piso: LinhaPisoPlanilha[],
  ano: number,
  historico?: HistoricoModelo | null,
): LinhaPisoMensal[] {
  return MESES.map((rotulo, idx) => {
    const mes = idx + 1;
    const doMes = piso.filter((l) => {
      const comp = parseCompetenciaTexto(l.competencia);
      return comp?.ano === ano && comp.mes === mes;
    });
    if (!doMes.length) {
      const hist = historico?.[mes]?.piso;
      if (hist) {
        return {
          ano, mes, rotulo,
          prestadores: hist.prestadores, fopag: hist.fopag, geral: hist.geral,
          qtd: 0, profissionais: 0, valorLiquidoTotal: null,
          fonte: "historico_modelo" as const,
        };
      }
      return { ano, mes, rotulo, prestadores: null, fopag: null, geral: null, qtd: 0, profissionais: 0, valorLiquidoTotal: null, fonte: "lacuna" as const };
    }
    const soma = (linhas: LinhaPisoPlanilha[], extrair: (l: LinhaPisoPlanilha) => number | null) =>
      linhas.reduce((acc, l) => acc + (extrair(l) ?? 0), 0);
    const prest = doMes.filter((l) => l.classe === "prestador");
    const fopag = doMes.filter((l) => l.classe === "efetivo");
    const prestadores = prest.length ? soma(prest, (l) => l.valorFinal) : null;
    const fopagValor = fopag.length ? soma(fopag, (l) => l.valorFinal) : null;
    return {
      ano,
      mes,
      rotulo,
      prestadores,
      fopag: fopagValor,
      geral: (prestadores ?? 0) + (fopagValor ?? 0),
      qtd: doMes.length,
      profissionais: new Set(doMes.map((l) => l.profissionalId).filter(Boolean)).size,
      valorLiquidoTotal: soma(doMes, (l) => l.valorLiquido),
      fonte: "sistema" as const,
    };
  });
}

export type LinhaReconciliacaoPiso = {
  ano: number;
  mes: number;
  rotulo: string;
  enfLinhas: number;
  enfProfissionais: number;
  enfValorFinal: number | null;
  enfValorLiquido: number | null;
  cpLinhas: number;
  cpProfissionais: number;
  cpComplementacao: number | null;
  cpValorLiquido: number | null;
  cpDivergentes: number;
  profissionaisAmbas: number;
  profissionaisSoEnfermagem: number;
  profissionaisSoCompetencia: number;
  /** Diferença cp.complementacao − enf.valor_final no mês (sinalizada). */
  diferencaComplementacao: number | null;
  situacao: string;
};

/**
 * Reconciliação das duas fontes do Piso, mês a mês. As fontes NÃO são
 * somadas: `piso_enfermagem` é a fonte do valor mensal exibido e
 * `piso_competencia_profissional` entra como conferência, com a
 * divergência explicitada.
 */
export function reconciliarPiso(
  pisoEnfermagem: LinhaPisoPlanilha[],
  pisoCompetencia: LinhaPisoCompetencia[],
  ano: number,
): LinhaReconciliacaoPiso[] {
  return MESES.map((rotulo, idx) => {
    const mes = idx + 1;
    const enf = pisoEnfermagem.filter((l) => {
      const c = parseCompetenciaTexto(l.competencia);
      return c?.ano === ano && c.mes === mes;
    });
    const cp = pisoCompetencia.filter((l) => {
      const c = parseCompetenciaTexto(l.competencia);
      return c?.ano === ano && c.mes === mes;
    });
    const idsEnf = new Set(enf.map((l) => l.profissionalId).filter(Boolean) as string[]);
    const idsCp = new Set(cp.map((l) => l.profissionalId).filter(Boolean) as string[]);
    const ambas = [...idsEnf].filter((id) => idsCp.has(id)).length;
    const soma = <T,>(linhas: T[], extrair: (l: T) => number | null) =>
      linhas.length ? linhas.reduce((a, l) => a + (extrair(l) ?? 0), 0) : null;
    const enfFinal = soma(enf, (l) => l.valorFinal);
    const cpCompl = soma(cp, (l) => l.complementacao);
    const situacao = !enf.length && !cp.length
      ? "SEM LINHAS NAS DUAS FONTES (LACUNA)"
      : enf.length && !cp.length
        ? "SÓ piso_enfermagem; piso_competencia_profissional sem linhas no mês"
        : !enf.length && cp.length
          ? "SÓ piso_competencia_profissional; piso_enfermagem sem linhas no mês"
          : "DUAS FONTES PRESENTES — valores divergem, não somar (ver diferença)";
    return {
      ano, mes, rotulo,
      enfLinhas: enf.length,
      enfProfissionais: idsEnf.size,
      enfValorFinal: enfFinal,
      enfValorLiquido: soma(enf, (l) => l.valorLiquido),
      cpLinhas: cp.length,
      cpProfissionais: idsCp.size,
      cpComplementacao: cpCompl,
      cpValorLiquido: soma(cp, (l) => l.valorLiquido),
      cpDivergentes: cp.filter((l) => l.divergencia).length,
      profissionaisAmbas: ambas,
      profissionaisSoEnfermagem: idsEnf.size - ambas,
      profissionaisSoCompetencia: idsCp.size - ambas,
      diferencaComplementacao:
        enfFinal != null && cpCompl != null ? Math.round((cpCompl - enfFinal) * 100) / 100 : null,
      situacao,
    };
  });
}

/* -------------------------------------------------------------- valor folha */

/** Setores da aba VALOR FOLHA do modelo (11), na ordem do modelo. */
export const SETORES_FOLHA = [
  "ATENÇÃO BÁSICA",
  "CAPS II",
  "CENTRO DE ESPECIALIDADES",
  "HMO",
  "HMSDS",
  "LABORATÓRIO HMO",
  "NÚCLEO DE INCLUSÃO",
  "PRÉDIO DA SMS",
  "SAMU",
  "TFD",
  "VIGILÂNCIA",
] as const;

/** Unidade/setor do sistema -> setor da folha do modelo. */
export function setorFolhaDe(unidade: string | null, setor: string | null): string {
  const u = normalizarNome(unidade);
  const s = normalizarNome(setor);
  if (u.includes("PSICOSSOCIAL") || u.includes("CAPS")) return "CAPS II";
  if (u.includes("REABILITACAO") || s.includes("ESPECIALIDADES")) return "CENTRO DE ESPECIALIDADES";
  if (u.includes("MATERNIDADE") || u.includes("SAO DOMINGOS")) return "HMSDS";
  if (u.includes("HOSPITAL MUNICIPAL")) return "HMO";
  if (u === "LABORATORIO MUNICIPAL") return "LABORATÓRIO HMO";
  if (u.includes("ATENDIMENTO MOVEL") || u.includes("SAMU")) return "SAMU";
  if (u.includes("CONTROLE AVALIACAO")) return "TFD";
  if (u.includes("VIGILANCIA SANITARIA")) return "VIGILÂNCIA";
  if (u.includes("ATENCAO BASICA") || u.includes("AGENTE COMUNITARIO")) return "ATENÇÃO BÁSICA";
  if (s.includes("INCLUSAO") || u.includes("INCLUSAO")) return "NÚCLEO DE INCLUSÃO";
  return "PRÉDIO DA SMS";
}

export type HistoricoMesModelo = {
  setores: Array<{
    setor: string;
    prestadoresBruto: number | null;
    prestadoresLiquido: number | null;
    fopagBruto: number | null;
    fopagLiquido: number | null;
  }>;
  total: {
    prestadoresBruto: number | null;
    prestadoresLiquido: number | null;
    fopagBruto: number | null;
    fopagLiquido: number | null;
    geralBruto: number | null;
    geralLiquido: number | null;
  };
  piso: { prestadores: number | null; fopag: number | null; geral: number | null };
};

/** Histórico importado do modelo, por mês (1-12). Rotulado, sem recálculo. */
export type HistoricoModelo = Record<number, HistoricoMesModelo>;

export type LinhaFolhaSetor = {
  setor: string;
  prestadoresBruto: number | null;
  prestadoresLiquido: number | null;
  fopagBruto: number | null;
  fopagLiquido: number | null;
  /** Presença nos snapshots do sistema (não é valor de folha). */
  snapshotsPrestadores: number;
  snapshotsFopag: number;
  profissionaisPrestadores: number;
  profissionaisFopag: number;
};

export type LinhaFolhaMes = {
  ano: number;
  mes: number;
  rotulo: string;
  temCompetencia: boolean;
  fonte: "historico_modelo" | "sistema_calculado" | "sistema_sem_bruto_liquido" | "lacuna";
  setores: LinhaFolhaSetor[];
  pisoGeral: number | null;
  /** Profissionais aprovados sem salário-base/cargo/nível na configuração. */
  semBaseCalculo?: number;
};

/**
 * VALOR FOLHA calculado no sistema (não é histórico do modelo nem valor
 * oficial da FOPAG): frequências APROVADAS do mês × motor da Folha
 * Financeira configurada (calcularFolha), agregado por setor do modelo.
 * Mês/setor sem linha aprovada continua lacuna (null), nunca zero.
 */
export type ValorFolhaCalculadoMes = {
  setores: Array<{
    setor: string;
    prestadoresBruto: number | null;
    prestadoresLiquido: number | null;
    fopagBruto: number | null;
    fopagLiquido: number | null;
    profissionaisPrestadores: number;
    profissionaisFopag: number;
  }>;
  semBaseCalculo: number;
};
export type ValorFolhaCalculado = Record<number, ValorFolhaCalculadoMes>;

/**
 * VALOR FOLHA no formato do modelo: mês × setor × Prestadores/FOPAG
 * bruto/líquido. Jan–abr/2026 vêm do histórico importado do modelo.
 * Nos meses com frequência aprovada, o valor é CALCULADO pelo motor da
 * Folha Financeira configurada sobre as linhas aprovadas (fonte
 * "sistema_calculado", rotulada) — os snapshots guardam parâmetros e
 * salário, mas não bruto/líquido agregado. Sem linha aprovada, lacuna.
 */
export function folhaSetoresMensal(
  ano: number,
  competencias: Array<{ ano: number; mes: number }>,
  snapshots: ResumoSnapshotFolha[],
  piso: LinhaPisoMensal[],
  historico?: HistoricoModelo | null,
  calculado?: ValorFolhaCalculado | null,
): LinhaFolhaMes[] {
  return MESES.map((rotulo, idx) => {
    const mes = idx + 1;
    const hist = historico?.[mes];
    const calc = !hist ? calculado?.[mes] : undefined;
    const doMes = snapshots.filter((s) => s.ano === ano && s.mes === mes);
    const setores: LinhaFolhaSetor[] = SETORES_FOLHA.map((setor) => {
      const histSetor = hist?.setores.find((x) => normalizarNome(x.setor) === normalizarNome(setor));
      const calcSetor = calc?.setores.find((x) => normalizarNome(x.setor) === normalizarNome(setor));
      const snaps = doMes.filter((s) => setorFolhaDe(s.unidade, s.setor) === setor);
      const prest = snaps.filter((s) => s.tipo === "contratados");
      const fopag = snaps.filter((s) => s.tipo === "efetivos");
      return {
        setor,
        prestadoresBruto: histSetor?.prestadoresBruto ?? calcSetor?.prestadoresBruto ?? null,
        prestadoresLiquido: histSetor?.prestadoresLiquido ?? calcSetor?.prestadoresLiquido ?? null,
        fopagBruto: histSetor?.fopagBruto ?? calcSetor?.fopagBruto ?? null,
        fopagLiquido: histSetor?.fopagLiquido ?? calcSetor?.fopagLiquido ?? null,
        snapshotsPrestadores: prest.reduce((a, s) => a + s.snapshots, 0),
        snapshotsFopag: fopag.reduce((a, s) => a + s.snapshots, 0),
        profissionaisPrestadores: Math.max(
          prest.reduce((a, s) => a + s.profissionais, 0),
          calcSetor?.profissionaisPrestadores ?? 0,
        ),
        profissionaisFopag: Math.max(
          fopag.reduce((a, s) => a + s.profissionais, 0),
          calcSetor?.profissionaisFopag ?? 0,
        ),
      };
    });
    const temCompetencia = competencias.some((c) => c.ano === ano && c.mes === mes);
    return {
      ano,
      mes,
      rotulo,
      temCompetencia,
      fonte: hist
        ? "historico_modelo"
        : calc
          ? "sistema_calculado"
          : doMes.length
            ? "sistema_sem_bruto_liquido"
            : "lacuna",
      semBaseCalculo: calc?.semBaseCalculo ?? 0,
      setores,
      pisoGeral: piso.find((p) => p.ano === ano && p.mes === mes)?.geral ?? null,
    };
  });
}

/* --------------------------------------------------------------- parâmetros */

export type FaixaTributo = { ate: number | null; pct: number; deducao?: number | null };
export type ExtraParametro = { rotulo: string; valor: number | null; detalhe: string };

export type ParametrosFinanceiros = {
  capturadoEm: string | null;
  salarioMinimo: number | null;
  extras: ExtraParametro[];
  inssFaixas: FaixaTributo[];
  irrfFaixas: FaixaTributo[];
  issPct: number | null;
  rppsPct: number | null;
  adnPct: number | null;
};

const numOuNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * Tabela de extras + faixas INSS/IRRF a partir dos parâmetros GRAVADOS
 * no snapshot de folha (`folha_financeira_snapshots.parametros`).
 * Nada é calculado aqui: só leitura do que está gravado.
 */
export function extrairParametrosFinanceiros(
  parametros: Record<string, unknown> | null | undefined,
): ParametrosFinanceiros | null {
  if (!parametros || typeof parametros !== "object") return null;
  const financeiro = (parametros.financeiro ?? parametros) as Record<string, unknown>;
  if (!financeiro || typeof financeiro !== "object") return null;
  const niveis = (financeiro.niveis ?? {}) as Record<string, Record<string, unknown>>;
  const extras: ExtraParametro[] = [];
  const add = (rotulo: string, valor: unknown, detalhe: string) =>
    extras.push({ rotulo, valor: numOuNull(valor), detalhe });

  add("HORA EXTRA 50% — GERAL", financeiro.valor_he50, "valor_he50 dos parâmetros");
  add("HORA EXTRA 100% — GERAL", financeiro.valor_he100, "valor_he100 dos parâmetros");
  add("ADICIONAL NOTURNO (ADN) — GERAL", financeiro.valor_adn, "valor_adn dos parâmetros");
  add("PLANTÃO — GERAL", financeiro.valor_plantao, "valor_plantao dos parâmetros");
  add("SOBREAVISO — GERAL", financeiro.valor_sobreaviso, "valor_sobreaviso dos parâmetros");
  for (const [nivel, rotuloNivel] of [
    ["medio", "NÍVEL MÉDIO"],
    ["tecnico", "NÍVEL TÉCNICO"],
    ["superior", "NÍVEL SUPERIOR"],
  ] as const) {
    const n = niveis[nivel];
    if (!n) continue;
    add(`HORA EXTRA 50% — ${rotuloNivel}`, n.valor_he50, `niveis.${nivel}.valor_he50`);
    add(`HORA EXTRA 100% — ${rotuloNivel}`, n.valor_he100, `niveis.${nivel}.valor_he100`);
    add(`ADICIONAL NOTURNO (ADN) — ${rotuloNivel}`, n.valor_adn, `niveis.${nivel}.valor_adn`);
    add(`PLANTÃO — ${rotuloNivel}`, n.valor_plantao, `niveis.${nivel}.valor_plantao`);
    add(`SOBREAVISO — ${rotuloNivel}`, n.valor_sobreaviso, `niveis.${nivel}.valor_sobreaviso`);
    if (numOuNull(n.gratificacao_pct) != null) {
      extras.push({
        rotulo: `GRATIFICAÇÃO — ${rotuloNivel}`,
        valor: null,
        detalhe: `${n.gratificacao_pct}% (niveis.${nivel}.gratificacao_pct)`,
      });
    }
    if (numOuNull(n.insalubridade_pct) != null) {
      extras.push({
        rotulo: `INSALUBRIDADE — ${rotuloNivel}`,
        valor: null,
        detalhe: `${n.insalubridade_pct}% (niveis.${nivel}.insalubridade_pct)`,
      });
    }
  }
  const faixas = (valor: unknown): FaixaTributo[] =>
    Array.isArray(valor)
      ? valor
          .filter((f) => f && typeof f === "object")
          .map((f) => {
            const faixa = f as Record<string, unknown>;
            return {
              ate: numOuNull(faixa.ate),
              pct: numOuNull(faixa.pct) ?? 0,
              deducao: numOuNull(faixa.deducao),
            };
          })
      : [];
  return {
    capturadoEm: typeof parametros.capturado_em === "string" ? parametros.capturado_em : null,
    salarioMinimo: numOuNull(financeiro.salario_minimo),
    extras,
    inssFaixas: faixas(financeiro.inss_faixas),
    irrfFaixas: faixas(financeiro.irrf_faixas),
    issPct: numOuNull(financeiro.iss_pct),
    rppsPct: numOuNull(financeiro.rpps_pct),
    adnPct: numOuNull(financeiro.adn_pct),
  };
}

/* ----------------------------------------------------------------- snapshot */

export type SnapshotPlanilha = {
  quantitativo: Record<string, unknown>;
  financeiro: Record<string, unknown> | null;
  totais: Record<string, unknown>;
};

/**
 * Monta o payload do fechamento mensal. O quantitativo guarda a matriz
 * função × macro-setor × classe, afastados e pendências; o financeiro
 * (só com permissão salarial) guarda valores, folha por setor, Piso,
 * reconciliação e parâmetros. A RPC grava com versão + hash e bloqueia
 * alteração/exclusão: reabrir e fechar de novo gera nova versão.
 */
export function montarSnapshotPlanilha(opts: {
  dados: PlanilhaGeralDados;
  mapa: MacroSetor[];
  valores?: LinhaValorSalarial[] | null;
  folha?: LinhaFolhaMes[] | null;
  piso?: LinhaPisoMensal[] | null;
  reconciliacao?: LinhaReconciliacaoPiso[] | null;
  parametros?: ParametrosFinanceiros | null;
  competencia: { ano: number; mes: number };
  geradoEm: string;
}): SnapshotPlanilha {
  const { dados } = opts;
  const quantitativo: Record<string, unknown> = {
    versaoFormato: 2,
    competencia: opts.competencia,
    geradoEm: opts.geradoEm,
    mapaMacroSetores: opts.mapa,
    dados,
  };
  const financeiro =
    opts.valores || opts.folha || opts.piso
      ? {
          versaoFormato: 2,
          competencia: opts.competencia,
          geradoEm: opts.geradoEm,
          valores: opts.valores ?? null,
          folha: opts.folha ?? null,
          piso: opts.piso ?? null,
          reconciliacao: opts.reconciliacao ?? null,
          parametros: opts.parametros ?? null,
        }
      : null;
  return {
    quantitativo,
    financeiro,
    totais: {
      ativos: dados.ativos.total,
      ativosEfetivos: dados.ativos.efetivos,
      ativosPrestadores: dados.ativos.prestadores,
      afastados: dados.afastados.total,
      totalSecretaria: dados.totalSecretaria,
      medicos: dados.medicos.total,
      pmm: dados.medicos.pmm,
      semFuncaoAtivos: dados.pendencias.semFuncaoAtivos,
      semMacroAtivos: dados.pendencias.semMacroAtivos,
    },
  };
}

/** Lê o quantitativo gravado; null se o formato não for reconhecido. */
export function dadosDeSnapshot(
  quantitativo: Record<string, unknown> | null | undefined,
): { dados: PlanilhaGeralDados; mapa: MacroSetor[] } | null {
  if (!quantitativo || typeof quantitativo !== "object") return null;
  const dados = quantitativo.dados as PlanilhaGeralDados | undefined;
  if (!dados || !Array.isArray(dados.matriz) || !dados.ativos || !Array.isArray(dados.macros)) {
    return null;
  }
  const mapa = Array.isArray(quantitativo.mapaMacroSetores)
    ? (quantitativo.mapaMacroSetores as MacroSetor[])
    : MAPA_MACRO_SETORES;
  return { dados, mapa };
}

export function financeiroDeSnapshot(
  financeiro: Record<string, unknown> | null | undefined,
): {
  valores: LinhaValorSalarial[];
  folha: LinhaFolhaMes[];
  piso: LinhaPisoMensal[];
  reconciliacao: LinhaReconciliacaoPiso[];
  parametros: ParametrosFinanceiros | null;
} | null {
  if (!financeiro || typeof financeiro !== "object") return null;
  return {
    valores: Array.isArray(financeiro.valores) ? (financeiro.valores as LinhaValorSalarial[]) : [],
    folha: Array.isArray(financeiro.folha) ? (financeiro.folha as LinhaFolhaMes[]) : [],
    piso: Array.isArray(financeiro.piso) ? (financeiro.piso as LinhaPisoMensal[]) : [],
    reconciliacao: Array.isArray(financeiro.reconciliacao)
      ? (financeiro.reconciliacao as LinhaReconciliacaoPiso[])
      : [],
    parametros: (financeiro.parametros as ParametrosFinanceiros | null) ?? null,
  };
}
