/**
 * Helpers puros de conferência gerencial — não altera cálculos nem regras
 * de negócio, apenas deriva rótulos/estatísticas para a camada de UI das
 * telas de Folha (Efetivos / Contratados) e Piso da Enfermagem.
 *
 * Todos os campos consumidos aqui já existem no cadastro do profissional
 * (`profissionais`) — este módulo não bate no banco.
 */

export type SituacaoFuncional =
  | "ativo"
  | "ferias"
  | "licenca"
  | "afastado"
  | "cedido"
  | "disposicao"
  | "exoneracao_pedido"
  | "desligado"
  | "inativo"
  | "atestado"
  | "licenca_premio"
  | "licenca_maternidade"
  | "licenca_saude"
  | "licenca_luto"
  | "licenca_sem_vencimento"
  | "licenca_estudo"
  | "vacancia"
  | "afastamento_inss"
  | "afastado_laudo"
  | "falta_pad";

/** Domínio do StatusBadge central que já cobre estes rótulos com as cores certas. */
export const SITUACAO_STATUS_DOMAIN = "profissional" as const;

export type ProfConferencia = {
  id: string;
  nome?: string | null;
  cpf?: string | null;
  cargo?: string | null;
  funcao?: string | null;
  setor?: string | null;
  setor_sigla?: string | null;
  banco?: string | null;
  agencia?: string | null;
  conta_corrente?: string | null;
  matricula?: string | null;
  status?: string | null;
  situacao_funcional?: string | null;
  situacao_data_inicio?: string | null;
  situacao_data_fim?: string | null;
  vinculo?: string | null;
  vinculo_natureza?: string | null;

  cargo_id?: string | null;
  funcao_id?: string | null;
  setor_id?: string | null;
  unidade_id?: string | null;
  tem_pendencia?: boolean | null;
};

export type AlertaCadastral =
  | "sem_cpf"
  | "sem_cargo"
  | "sem_funcao"
  | "sem_lotacao"
  | "sem_banco"
  | "sem_agencia"
  | "sem_conta"
  | "pendencia_aberta";

export const ALERTA_LABEL: Record<AlertaCadastral, string> = {
  sem_cpf: "Sem CPF",
  sem_cargo: "Sem cargo",
  sem_funcao: "Sem função",
  sem_lotacao: "Sem lotação",
  sem_banco: "Sem banco",
  sem_agencia: "Sem agência",
  sem_conta: "Sem conta corrente",
  pendencia_aberta: "Pendência cadastral",
};

/**
 * Deriva a situação funcional a partir dos campos já existentes do
 * profissional. Preferência: `situacao_funcional` explícito; caindo para
 * `status` (que também usa os mesmos rótulos). Retorna `"ativo"` quando
 * nenhum dos dois está presente — mantém o comportamento otimista atual.
 */
export function derivarSituacao(p: ProfConferencia): SituacaoFuncional {
  const normalizar = (value: string | null | undefined) => String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  // String vazia ou somente espaços não pode bloquear o fallback para status.
  const raw = normalizar(p.situacao_funcional) || normalizar(p.status) || "ativo";
  const known: SituacaoFuncional[] = [
    "ativo",
    "ferias",
    "licenca",
    "afastado",
    "cedido",
    "disposicao",
    "exoneracao_pedido",
    "desligado",
    "inativo",
    "atestado",
    "licenca_premio",
    "licenca_maternidade",
    "licenca_saude",
    "licenca_luto",
    "licenca_sem_vencimento",
    "licenca_estudo",
    "vacancia",
    "afastamento_inss",
    "afastado_laudo",
    "falta_pad",
  ];
  if ((known as string[]).includes(raw)) return raw as SituacaoFuncional;
  if (raw.includes("disposi")) return "disposicao";
  if (raw.includes("exonera") && raw.includes("pedido")) return "exoneracao_pedido";
  if (raw === "afastado_por_laudo" || raw === "laudo") return "afastado_laudo";
  if (raw === "falta_informada_ao_rh") return "falta_pad";
  return "ativo";
}

/**
 * Grupos usados nos painéis (Situação Funcional, Sala de Situação, Controle da
 * Força de Trabalho, Dashboards). O cadastro guarda situações detalhadas
 * (afastamento_inss, licenca_maternidade, falta_pad, vacancia…) e os painéis
 * mostram apenas Ativos / Férias / Licenças / Afastados / Desligados — sem esta
 * consolidação os cartões ficavam zerados.
 */
export type GrupoSituacao = "ativo" | "ferias" | "licenca" | "afastado" | "desligado";

export function grupoSituacao(raw: string | null | undefined): GrupoSituacao {
  const s = derivarSituacao({ id: "", situacao_funcional: raw ?? null });
  if (s === "ferias") return "ferias";
  if (s.startsWith("licenca")) return "licenca";
  if (s === "desligado" || s === "inativo" || s === "exoneracao_pedido") return "desligado";
  if (
    s === "afastado" ||
    s === "atestado" ||
    s === "cedido" ||
    s === "disposicao" ||
    s === "vacancia" ||
    s === "afastamento_inss" ||
    s === "afastado_laudo" ||
    s === "falta_pad"
  )
    return "afastado";
  return "ativo";
}

/**
 * Valores gravados no cadastro que pertencem a cada grupo — usado nos filtros
 * `.in("status", ...)` das consultas (um filtro `= "afastado"` não encontraria
 * `afastamento_inss`, por exemplo).
 */
export const VALORES_DO_GRUPO: Record<GrupoSituacao, string[]> = {
  // Ativo institucional inclui férias e licença-prêmio (vínculo vigente).
  ativo: ["ativo", "ferias", "licenca_premio"],
  ferias: ["ferias"],
  licenca: [
    "licenca",
    "licenca_premio",
    "licenca_maternidade",
    "licenca_saude",
    "licenca_luto",
    "licenca_sem_vencimento",
    "licenca_estudo",
  ],
  afastado: [
    "afastado",
    "atestado",
    "cedido",
    "disposicao",
    "vacancia",
    "afastamento_inss",
    "afastado_laudo",
    "falta_pad",
  ],
  desligado: ["desligado", "inativo", "exoneracao_pedido"],
};

/* ------------------------------------------------------------------------
 * Regra institucional única de "Ativos" e "Disponível para escala".
 * ATIVOS = ativo + férias + licença prêmio (o vínculo segue vigente).
 * DISPONÍVEL PARA ESCALA = apenas ativo (quem pode ser escalado hoje).
 * Não altera VALORES_DO_GRUPO, usado pelos filtros já existentes.
 * ---------------------------------------------------------------------- */

export const ATIVOS_STATUS = ["ativo", "ferias", "licenca_premio"] as const;
export const DISPONIVEL_STATUS = ["ativo"] as const;

/** Situação normalizada do profissional (situacao_funcional ou status). */
export function situacaoNormalizada(p: {
  status?: string | null;
  situacao_funcional?: string | null;
}): SituacaoFuncional {
  return derivarSituacao({
    id: "",
    status: p.status ?? null,
    situacao_funcional: p.situacao_funcional ?? null,
  });
}

/** Conta como ATIVO (vínculo vigente): ativo, férias ou licença prêmio. */
export function ehAtivoAmpliado(p: {
  status?: string | null;
  situacao_funcional?: string | null;
}): boolean {
  return (ATIVOS_STATUS as readonly string[]).includes(situacaoNormalizada(p));
}

/** Conta como DISPONÍVEL PARA ESCALA: apenas ativo. */
export function ehDisponivelEscala(p: {
  status?: string | null;
  situacao_funcional?: string | null;
}): boolean {
  return (DISPONIVEL_STATUS as readonly string[]).includes(situacaoNormalizada(p));
}

/** Valores de banco correspondentes a um filtro de painel. */
export function valoresDoFiltroSituacao(valor: string): string[] {
  return VALORES_DO_GRUPO[valor as GrupoSituacao] ?? [valor];
}

/**
 * Expressão PostgREST (`.or(...)`) para filtrar por situação respeitando a
 * prioridade institucional `situacao_funcional` > `status`. Por padrão, os
 * grupos são expandidos para preservar os filtros atuais. Para correspondência
 * literal (como Disponível para escala), use `{ expandirGrupos: false }`.
 * Como `situacao_funcional` é enum, o fallback para `status` considera somente
 * valores nulos — nunca string vazia.
 * Retorna `null` quando não há nada a filtrar.
 */
export function expressaoFiltroSituacao(
  valores: readonly string[],
  expandir = true,
): string | null {
  const valoresFiltro = expandir
    ? valores.flatMap((valor) => valoresDoFiltroSituacao(valor))
    : [...valores];
  const expandidos = Array.from(new Set(valoresFiltro));
  if (expandidos.length === 0) return null;
  const csv = expandidos.join(",");
  return [
    `situacao_funcional.in.(${csv})`,
    `and(situacao_funcional.is.null,status.in.(${csv}))`,
  ].join(",");
}
/** Conta os profissionais por grupo (chaves sempre presentes, mesmo zeradas). */
export function contarPorGrupo(
  valores: (string | null | undefined)[],
): Record<GrupoSituacao, number> {
  const acc: Record<GrupoSituacao, number> = {
    ativo: 0,
    ferias: 0,
    licenca: 0,
    afastado: 0,
    desligado: 0,
  };
  for (const v of valores) acc[grupoSituacao(v)] += 1;
  return acc;
}

/**
 * Servidor efetivo/estatutário. Mesma heurística de `classificarVinculo`
 * (src/lib/geral-cargos.ts): olha a natureza e o nome do vínculo.
 */
export function ehEfetivo(p: {
  vinculo?: string | null;
  vinculo_natureza?: string | null;
}): boolean {
  const n = `${p.vinculo_natureza ?? ""} ${p.vinculo ?? ""}`.toLowerCase();
  return n.includes("efetiv") || n.includes("estatut");
}

export function derivarAlertas(p: ProfConferencia): AlertaCadastral[] {
  const out: AlertaCadastral[] = [];
  if (!p.cpf || String(p.cpf).replace(/\D/g, "").length !== 11) out.push("sem_cpf");
  if (!p.cargo && !p.cargo_id) out.push("sem_cargo");
  if (!p.funcao && !p.funcao_id) out.push("sem_funcao");
  // Setor é agrupamento opcional: ter unidade já regulariza a lotação.
  if (!p.unidade_id && !p.setor && !p.setor_id) out.push("sem_lotacao");
  // Dados bancários só se aplicam a contratados/prestadores — efetivos são
  // pagos por folha própria e não têm esses campos preenchidos.
  if (!ehEfetivo(p)) {
    if (!p.banco) out.push("sem_banco");
    if (!p.agencia) out.push("sem_agencia");
    if (!p.conta_corrente) out.push("sem_conta");
  }
  if (p.tem_pendencia) out.push("pendencia_aberta");
  return out;
}


/** Cargos considerados elegíveis ao Piso Nacional da Enfermagem. */
const CARGOS_ENFERMAGEM =
  /(enfermeir|t[eé]cnic[oa]?\s+de\s+enfermagem|auxiliar\s+de\s+enfermagem|parteir)/i;

export type Elegibilidade = "elegivel" | "revisar" | "nao_elegivel";

export function derivarElegibilidadePiso(p: ProfConferencia): Elegibilidade {
  const cargo = (p.cargo ?? "").toString();
  const isEnfermagem = CARGOS_ENFERMAGEM.test(cargo);
  if (!isEnfermagem) return "nao_elegivel";
  const situ = derivarSituacao(p);
  if (situ === "desligado" || situ === "inativo" || situ === "exoneracao_pedido") return "nao_elegivel";
  const alertas = derivarAlertas(p);
  // pequenas pendências puramente cadastrais viram "revisar" — não bloqueiam
  const bloqueadores: AlertaCadastral[] = ["sem_cpf", "sem_cargo"];
  if (alertas.some((a) => bloqueadores.includes(a))) return "revisar";
  if (situ !== "ativo") return "revisar";
  if (alertas.length > 0) return "revisar";
  return "elegivel";
}

export type ResumoSituacao = {
  total: number;
  ativos: number;
  ferias: number;
  licenca: number;
  afastados: number;
  desligados: number;
  pendencias: number;
  nao_elegiveis: number;
};

export function contarSituacoes(rows: ProfConferencia[]): ResumoSituacao {
  const r: ResumoSituacao = {
    total: rows.length,
    ativos: 0,
    ferias: 0,
    licenca: 0,
    afastados: 0,
    desligados: 0,
    pendencias: 0,
    nao_elegiveis: 0,
  };
  for (const p of rows) {
    const s = derivarSituacao(p);
    if (s === "ativo") r.ativos++;
    else if (s === "ferias") r.ferias++;
    else if (
      s === "licenca" ||
      s === "licenca_premio" ||
      s === "licenca_maternidade" ||
      s === "licenca_saude" ||
      s === "licenca_luto" ||
      s === "licenca_sem_vencimento" ||
      s === "licenca_estudo"
    )
      r.licenca++;
    else if (
      s === "afastado" ||
      s === "cedido" ||
      s === "disposicao" ||
      s === "atestado" ||
      s === "vacancia" ||
      s === "afastamento_inss" ||
      s === "afastado_laudo" ||
      s === "falta_pad"
    )
      r.afastados++;
    else if (s === "desligado" || s === "inativo" || s === "exoneracao_pedido") r.desligados++;
    if (derivarAlertas(p).length > 0) r.pendencias++;
    if (derivarElegibilidadePiso(p) === "nao_elegivel") r.nao_elegiveis++;
  }
  return r;
}

export const SITUACAO_ORDER: SituacaoFuncional[] = [
  "ativo",
  "ferias",
  "licenca",
  "licenca_premio",
  "licenca_maternidade",
  "licenca_saude",
  "licenca_luto",
  "licenca_sem_vencimento",
  "licenca_estudo",
  "atestado",
  "afastado",
  "afastamento_inss",
  "afastado_laudo",
  "falta_pad",
  "vacancia",
  "cedido",
  "disposicao",
  "exoneracao_pedido",
  "desligado",
  "inativo",
];

export const SITUACAO_LABEL: Record<SituacaoFuncional, string> = {
  ativo: "Ativo",
  ferias: "Férias",
  licenca: "Licença",
  licenca_premio: "Licença Prêmio",
  licenca_maternidade: "Licença Maternidade",
  licenca_saude: "Licença Saúde",
  licenca_luto: "Licença Luto",
  licenca_sem_vencimento: "Licença sem Vencimento",
  licenca_estudo: "Licença Estudo",
  atestado: "Atestado",
  afastado: "Afastado",
  afastamento_inss: "Afastamento por INSS",
  afastado_laudo: "Afastado por Laudo",
  falta_pad: "Falta informada ao RH",
  vacancia: "Vacância",
  cedido: "Cedido",
  disposicao: "Servidor(a) à Disposição da Administração Pública",
  exoneracao_pedido: "Exoneração a Pedido",
  desligado: "Desligado",
  inativo: "Inativo",
};

/**
 * Override de lançamento por situação funcional: quando o profissional NÃO
 * está ativo (férias, licenças, afastamentos, cedido, vacância…), os campos
 * numéricos da folha não são lançados — exibem/exportam o rótulo da situação.
 * Retorna `null` para profissionais ativos (lançamento normal).
 */
export function overrideSituacaoFolha(p: ProfConferencia): string | null {
  const s = derivarSituacao(p);
  return s === "ativo" ? null : SITUACAO_LABEL[s];
}

/** Substitui os campos numéricos informados pelo rótulo da situação. */
export function aplicarOverrideSituacao<T extends Record<string, any>>(
  linha: T | null | undefined,
  override: string | null,
  campos: readonly string[],
): T | null {
  if (!override) return (linha ?? null) as T | null;
  const base: any = { ...(linha ?? {}) };
  for (const c of campos) base[c] = override;
  return base as T;
}

/** Situações que exigem período (início e fim/previsão de retorno). */
export const SITUACOES_COM_PERIODO = new Set<string>([
  "ferias", "atestado", "licenca", "licenca_premio", "licenca_maternidade",
  "licenca_saude", "licenca_luto", "licenca_sem_vencimento", "licenca_estudo",
  "afastado", "afastamento_inss", "afastado_laudo", "cedido",
]);
export const situacaoExigePeriodo = (s?: string | null) => !!s && SITUACOES_COM_PERIODO.has(s);
