/**
 * Catálogo declarativo de blocos do Gerador Corporativo.
 * Cada bloco produz suas linhas a partir do agregado `useGerencial`
 * (sem novas queries) e do fetch opcional de profissionais.
 * Adicionar bloco = adicionar item aqui, sem tocar no wizard.
 */
import type { BlockConfig, BlockDef, Row } from "./tipos";

const num = (n: number | null | undefined): number => (typeof n === "number" ? n : 0);

/** Utilitário: transforma {nome, qtd} em linhas do bloco. */
function fromNameCount(itens: { nome: string; qtd?: number; valor?: number }[]): Row[] {
  const total = itens.reduce((s, i) => s + num(i.qtd ?? i.valor), 0);
  return itens.map((i) => {
    const q = num(i.qtd ?? i.valor);
    return {
      nome: i.nome,
      quantidade: q,
      percentual: total ? Math.round((q / total) * 1000) / 10 : 0,
    };
  });
}

const distField = [
  { id: "nome", label: "Descrição", default: true, groupable: true },
  { id: "quantidade", label: "Quantidade", default: true, tipo: "number" as const },
  { id: "percentual", label: "% do total", default: true, tipo: "number" as const },
];

/** Bloco de "sem X" — cria uma linha por indicador. */
function pendRow(rotulo: string, qtd: number, total: number): Row {
  return {
    indicador: rotulo,
    quantidade: qtd,
    percentual: total ? Math.round((qtd / total) * 1000) / 10 : 0,
  };
}

export const CATALOG: BlockDef[] = [
  /* ===== Executivo ===== */
  {
    id: "resumo_executivo",
    label: "Resumo Executivo",
    categoria: "Executivo",
    descricao: "Frases automáticas geradas a partir dos dados reais.",
    fields: [{ id: "frase", label: "Parecer", default: true }],
    build: ({ aggregate }) => aggregate.resumoExecutivo.map((f) => ({ frase: f })),
  },
  {
    id: "indicadores_gerais",
    label: "Indicadores Gerais",
    categoria: "Executivo",
    fields: [
      { id: "indicador", label: "Indicador", default: true },
      { id: "valor", label: "Valor", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => [
      { indicador: "Total de Profissionais", valor: a.totais.profissionais },
      { indicador: "Ativos", valor: a.status["ativo"] ?? 0 },
      { indicador: "Afastados", valor: a.status["afastado"] ?? 0 },
      { indicador: "Férias", valor: a.status["ferias"] ?? 0 },
      { indicador: "Licenciados", valor: a.status["licenciado"] ?? 0 },
      { indicador: "Inativos", valor: (a.status["inativo"] ?? 0) + (a.status["desligado"] ?? 0) },
      { indicador: "Unidades", valor: a.totais.unidades },
      { indicador: "Unidades Ativas", valor: a.totais.unidadesAtivas },
      { indicador: "Setores", valor: a.totais.setores },
      { indicador: "Cargos cadastrados", valor: a.totais.cargos },
      { indicador: "Funções cadastradas", valor: a.totais.funcoes },
      { indicador: "Vínculos", valor: a.totais.vinculos },
      { indicador: "Integridade Cadastral (%)", valor: a.qualidade.integridadeCadastral },
      { indicador: "Cobertura de Responsáveis (%)", valor: a.qualidade.coberturaResponsaveis },
      { indicador: "Índice Geral de Qualidade (%)", valor: a.qualidade.geral },
    ],
    graficos: ["barra"],
  },

  /* ===== Distribuições ===== */
  {
    id: "indicadores_unidade",
    label: "Indicadores por Unidade",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["barra", "pizza"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porUnidade),
  },
  {
    id: "indicadores_setor",
    label: "Indicadores por Setor",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["barra"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porSetor),
  },
  {
    id: "indicadores_cargo",
    label: "Indicadores por Cargo",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["barra", "pizza"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porCargo),
  },
  {
    id: "indicadores_funcao",
    label: "Indicadores por Função",
    categoria: "Distribuição",
    fields: distField,
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porFuncao),
  },
  {
    id: "distribuicao_vinculo",
    label: "Distribuição por Vínculo",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["pizza", "rosca"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porVinculo),
  },
  {
    id: "situacao_funcional",
    label: "Situação Funcional",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["pizza"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porStatus),
  },
  {
    id: "distribuicao_sexo",
    label: "Distribuição por Sexo",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["pizza"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porSexo),
  },
  {
    id: "distribuicao_faixa_etaria",
    label: "Distribuição por Faixa Etária",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["barra"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porFaixaEtaria),
  },
  {
    id: "distribuicao_tempo_servico",
    label: "Distribuição por Tempo de Serviço",
    categoria: "Distribuição",
    fields: distField,
    graficos: ["barra"],
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porTempoServico),
  },
  {
    id: "distribuicao_tipo_unidade",
    label: "Distribuição por Tipo de Unidade",
    categoria: "Distribuição",
    fields: distField,
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porTipoUnidade),
  },
  {
    id: "distribuicao_porte",
    label: "Distribuição por Porte de Unidade",
    categoria: "Distribuição",
    fields: distField,
    build: ({ aggregate: a }) => fromNameCount(a.distribuicoes.porPorte),
  },

  /* ===== Cadastro Geral ===== */
  {
    id: "cadastro_profissionais",
    label: "Cadastro Geral de Profissionais",
    categoria: "Cadastros",
    descricao: "Lista completa (respeita filtros da Etapa 3).",
    fields: [
      { id: "nome_completo", label: "Nome", default: true, groupable: true },
      { id: "cpf", label: "CPF", default: true },
      { id: "matricula", label: "Matrícula", default: true },
      { id: "cargo", label: "Cargo", default: true, groupable: true },
      { id: "funcao", label: "Função", groupable: true },
      { id: "unidade", label: "Unidade", default: true, groupable: true },
      { id: "setor", label: "Setor", default: true, groupable: true },
      { id: "vinculo", label: "Vínculo", default: true, groupable: true },
      { id: "atuacao_esf", label: "Atuação ESF", groupable: true },
      { id: "status", label: "Situação", default: true, groupable: true },
      { id: "sexo", label: "Sexo" },
      { id: "data_nascimento", label: "Nascimento" },
      { id: "data_admissao", label: "Admissão" },
      { id: "telefone", label: "Telefone" },
      { id: "email", label: "E-mail" },
      { id: "carga_horaria_semanal", label: "CH Semanal", tipo: "number" },
      { id: "salario_base", label: "Salário Base", tipo: "number" },
      { id: "salario_bruto", label: "Salário Bruto", tipo: "number" },
      { id: "salario_liquido", label: "Salário Líquido", tipo: "number" },
      { id: "horas_extras", label: "Horas Extras", tipo: "number" },
      { id: "adicional_noturno", label: "Adic. Noturno", tipo: "number" },
      { id: "gratificacao_incentivo", label: "Gratif. Inc.", tipo: "number" },
      { id: "vencimento_liquido", label: "Venc. Líquido", tipo: "number" },
    ],
    build: ({ profissionais }) => profissionais ?? [],
  },

  /* ===== Pendências Cadastrais ===== */
  {
    id: "profissionais_sem_dados",
    label: "Profissionais com Cadastro Incompleto",
    categoria: "Pendências",
    descricao:
      "Sem Unidade, Setor, Cargo, Função, Matrícula, CPF, Telefone, E-mail, Nascimento, CH.",
    fields: [
      { id: "indicador", label: "Campo faltante", default: true },
      { id: "quantidade", label: "Quantidade", default: true, tipo: "number" },
      { id: "percentual", label: "% do total", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => {
      const t = a.totais.profissionais;
      const p = a.pendencias;
      return [
        pendRow("Sem Unidade", p.semUnidade, t),
        // "Sem Setor" removido: setor é agrupamento opcional, não pendência.
        pendRow("Sem Cargo", p.semCargo, t),
        pendRow("Sem Função", p.semFuncao, t),
        pendRow("Sem Matrícula", p.semMatricula, t),
        pendRow("Sem CPF", p.semCpf, t),
        pendRow("Sem Telefone", p.semTelefone, t),
        pendRow("Sem E-mail", p.semEmail, t),
        pendRow("Sem Data de Nascimento", p.semNascimento, t),
        pendRow("Sem Carga Horária", p.semCargaHoraria, t),
      ];
    },
    graficos: ["barra"],
  },
  {
    id: "unidades_pendencias",
    label: "Pendências de Unidades",
    categoria: "Pendências",
    fields: [
      { id: "indicador", label: "Item", default: true },
      { id: "quantidade", label: "Quantidade", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => {
      const u = a.unidadesPend;
      return [
        { indicador: "Sem Diretor", quantidade: u.semDiretor },
        { indicador: "Sem CNES", quantidade: u.semCnes },
        { indicador: "Sem CNPJ", quantidade: u.semCnpj },
        { indicador: "Sem Telefone", quantidade: u.semTelefone },
        { indicador: "Sem E-mail", quantidade: u.semEmail },
        { indicador: "Sem Tipo", quantidade: u.semTipo },
        { indicador: "Sem Profissionais", quantidade: u.semProfissionais },
      ];
    },
  },
  {
    id: "setores_pendencias",
    label: "Pendências de Setores",
    categoria: "Pendências",
    fields: [
      { id: "indicador", label: "Item", default: true },
      { id: "quantidade", label: "Quantidade", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => {
      const s = a.setoresPend;
      return [
        { indicador: "Sem Coordenador", quantidade: s.semCoordenador },
        { indicador: "Sem Profissionais", quantidade: s.semProfissionais },
        { indicador: "Apenas 1 profissional", quantidade: s.umServidor },
      ];
    },
  },

  /* ===== Rankings ===== */
  {
    id: "ranking_unidades_maiores",
    label: "Ranking · Maiores Unidades",
    categoria: "Rankings",
    fields: [
      { id: "nome", label: "Unidade", default: true },
      { id: "quantidade", label: "Profissionais", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) =>
      a.rankings.maioresUnidades.map((r) => ({ nome: r.nome, quantidade: r.valor })),
    graficos: ["barra"],
  },
  {
    id: "ranking_unidades_menores",
    label: "Ranking · Menores Unidades",
    categoria: "Rankings",
    fields: [
      { id: "nome", label: "Unidade", default: true },
      { id: "quantidade", label: "Profissionais", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) =>
      a.rankings.menoresUnidades.map((r) => ({ nome: r.nome, quantidade: r.valor })),
  },
  {
    id: "ranking_setores_maiores",
    label: "Ranking · Maiores Setores",
    categoria: "Rankings",
    fields: [
      { id: "nome", label: "Setor", default: true },
      { id: "quantidade", label: "Profissionais", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) =>
      a.rankings.maioresSetores.map((r) => ({ nome: r.nome, quantidade: r.valor })),
  },
  {
    id: "ranking_cargos",
    label: "Ranking · Cargos mais utilizados",
    categoria: "Rankings",
    fields: [
      { id: "nome", label: "Cargo", default: true },
      { id: "quantidade", label: "Profissionais", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) =>
      a.rankings.cargosMaisUtilizados.map((r) => ({ nome: r.nome, quantidade: r.valor })),
  },
  {
    id: "ranking_funcoes",
    label: "Ranking · Funções mais utilizadas",
    categoria: "Rankings",
    fields: [
      { id: "nome", label: "Função", default: true },
      { id: "quantidade", label: "Profissionais", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) =>
      a.rankings.funcoesMaisUtilizadas.map((r) => ({ nome: r.nome, quantidade: r.valor })),
  },

  /* ===== Qualidade ===== */
  {
    id: "integridade_cadastral",
    label: "Integridade Cadastral",
    categoria: "Qualidade",
    fields: [
      { id: "rotulo", label: "Métrica", default: true },
      { id: "ok", label: "Preenchidos", default: true, tipo: "number" },
      { id: "total", label: "Total", default: true, tipo: "number" },
      { id: "percentual", label: "%", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) =>
      a.qualidade.metricas.map((m) => ({
        rotulo: m.rotulo,
        ok: m.ok,
        total: m.total,
        percentual: m.percentual,
      })),
    graficos: ["barra"],
  },

  /* ===== Auditoria ===== */
  {
    id: "auditoria_operacao",
    label: "Auditoria · por Operação (30 dias)",
    categoria: "Auditoria",
    fields: [
      { id: "nome", label: "Operação", default: true },
      { id: "qtd", label: "Eventos", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => a.auditoria.porOperacao.map((r) => ({ nome: r.nome, qtd: r.qtd })),
    graficos: ["pizza"],
  },
  {
    id: "auditoria_tabela",
    label: "Auditoria · por Tabela (30 dias)",
    categoria: "Auditoria",
    fields: [
      { id: "nome", label: "Tabela", default: true },
      { id: "qtd", label: "Eventos", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => a.auditoria.porTabela.map((r) => ({ nome: r.nome, qtd: r.qtd })),
  },
  {
    id: "auditoria_usuario",
    label: "Auditoria · por Usuário (30 dias)",
    categoria: "Auditoria",
    fields: [
      { id: "nome", label: "Usuário", default: true },
      { id: "qtd", label: "Eventos", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => a.auditoria.porUsuario.map((r) => ({ nome: r.nome, qtd: r.qtd })),
  },
  {
    id: "auditoria_dia",
    label: "Auditoria · por Dia",
    categoria: "Auditoria",
    fields: [
      { id: "dia", label: "Dia", default: true },
      { id: "qtd", label: "Eventos", default: true, tipo: "number" },
    ],
    build: ({ aggregate: a }) => a.auditoria.porDia.map((r) => ({ dia: r.dia, qtd: r.qtd })),
    graficos: ["linha", "area"],
  },
  /* ===== Dados Salariais ===== */
  {
    id: "dados_salariais",
    label: "Dados Salariais",
    categoria: "Cadastros",
    descricao: "Salário base, bruto, líquido e demais rubricas cadastrais por profissional.",
    
    fields: [
      { id: "nome_completo", label: "Nome", default: true, groupable: true },
      { id: "matricula", label: "Matrícula", default: true },
      { id: "cpf", label: "CPF", default: true },
      { id: "cargo", label: "Cargo", default: true, groupable: true },
      { id: "unidade", label: "Unidade", default: true, groupable: true },
      { id: "setor", label: "Setor", default: true, groupable: true },
      { id: "vinculo", label: "Vínculo", default: true, groupable: true },
      { id: "atuacao_esf", label: "Atuação ESF", groupable: true },
      { id: "salario_base", label: "Salário Base", default: true, tipo: "number" },
      { id: "salario_bruto", label: "Salário Bruto", default: true, tipo: "number" },
      { id: "salario_liquido", label: "Salário Líquido", default: true, tipo: "number" },
      { id: "horas_extras", label: "Horas Extras", default: true, tipo: "number" },
      { id: "he_50_valor", label: "HE 50%", default: true, tipo: "number" },
      { id: "he_100_valor", label: "HE 100%", default: true, tipo: "number" },
      { id: "adicional_noturno", label: "Adic. Noturno", default: true, tipo: "number" },
      { id: "plantoes_valor", label: "Plantões", default: true, tipo: "number" },
      { id: "sobreaviso_valor", label: "Sobreaviso", default: true, tipo: "number" },
      { id: "gratificacao_incentivo", label: "Gratif. Inc.", default: true, tipo: "number" },
      { id: "vencimento_liquido", label: "Venc. Líquido", default: true, tipo: "number" },
      { id: "status", label: "Situação", groupable: true },
    ],
    graficos: ["barra", "pizza"],
    build: ({ profissionais }) => (profissionais ?? []).map(p => {
      // Normalização: salario_base e valor_piso são a mesma coisa para o gestor
      const base = Number(p.salario_base || p.valor_piso || 0);
      const bruto = Number(p.salario_bruto || p.valor_bruto || p.remuneracao_bruta || 0);
      const liquido = Number(p.salario_liquido || p.valor_liquido || p.remuneracao_liquida || 0);
      
      return {
        ...p,
        salario_base: isNaN(base) ? 0 : base,
        salario_bruto: isNaN(bruto) ? 0 : bruto,
        salario_liquido: isNaN(liquido) ? 0 : liquido,
        horas_extras: Number(p.horas_extras || 0),
        he_50_valor: Number(p.he_50_valor || 0),
        he_100_valor: Number(p.he_100_valor || 0),
        plantoes_valor: Number(p.plantoes_valor || 0),
        sobreaviso_valor: Number(p.sobreaviso_valor || 0),
        adicional_noturno: Number(p.adicional_noturno || 0),
        gratificacao_incentivo: Number(p.gratificacao_incentivo || 0),
        vencimento_liquido: Number(p.vencimento_liquido || 0),
      };
    }),
  },
];

export function findBlock(id: string): BlockDef | undefined {
  return CATALOG.find((b) => b.id === id);
}

export function defaultFields(b: BlockDef): string[] {
  const d = b.fields.filter((f) => f.default).map((f) => f.id);
  return d.length ? d : b.fields.map((f) => f.id);
}

/* ===== Permissão salarial: catálogo e blocos permitidos ===== */

/** Bloco que só existe para quem tem permissão salarial. */
export const BLOCO_DADOS_SALARIAIS_ID = "dados_salariais";

/** Campos de valor salarial (em qualquer bloco). */
export const CAMPOS_SALARIAIS: ReadonlySet<string> = new Set([
  "salario_base",
  "salario_bruto",
  "salario_liquido",
  "horas_extras",
  "he_50_valor",
  "he_100_valor",
  "adicional_noturno",
  "plantoes_valor",
  "sobreaviso_valor",
  "gratificacao_incentivo",
  "vencimento_liquido",
]);

/**
 * Campo que exige permissão salarial: qualquer valor salarial e o CPF.
 * Sem a permissão esses campos não são selecionáveis, não entram em modelo
 * carregado/importado e nem são buscados no banco (select mínimo do hook).
 * Com a permissão, o CPF ainda sai mascarado conforme a matriz LGPD,
 * salvo nível completo (MASTER ou `relatorio.dados_sensiveis`).
 */
export function campoExigePermissaoSalarial(fieldId: string): boolean {
  return fieldId === "cpf" || CAMPOS_SALARIAIS.has(fieldId);
}

/**
 * Catálogo que o usuário pode montar: sem permissão salarial, o bloco
 * Dados Salariais some e os campos salariais/CPF saem dos demais blocos
 * (ex.: Cadastro Geral). Com a permissão, o catálogo é o de sempre.
 */
export function catalogoPermitido(podeSalarial: boolean): BlockDef[] {
  if (podeSalarial) return CATALOG;
  return CATALOG.filter((b) => b.id !== BLOCO_DADOS_SALARIAIS_ID).map((b) => ({
    ...b,
    fields: b.fields.filter((f) => !campoExigePermissaoSalarial(f.id)),
  }));
}

export function findBlockPermitido(
  id: string,
  podeSalarial: boolean,
): BlockDef | undefined {
  return catalogoPermitido(podeSalarial).find((b) => b.id === id);
}

/**
 * Revalida uma configuração de blocos (modelo salvo, modelo JSON importado,
 * preset ou estado da tela) contra o catálogo permitido:
 * - bloco desconhecido ou bloco salarial sem permissão: removido;
 * - campo desconhecido ou campo salarial/CPF sem permissão: removido;
 * - ordenação, agrupamento e gráfico que apontam para campo removido:
 *   descartados (gráfico) ou limpos (ordenação/agrupamento).
 * Devolve também os rótulos do que foi removido, para avisar o usuário.
 * Bloco que ficou sem nenhum campo selecionado é mantido (o usuário pode
 * voltar à Etapa 2 e escolher campos permitidos).
 */
export function sanitizarBlocks(
  blocks: readonly BlockConfig[],
  podeSalarial: boolean,
): { blocks: BlockConfig[]; removidos: string[] } {
  const removidos: string[] = [];
  const vistos = new Set<string>();
  const resultado: BlockConfig[] = [];

  for (const cfg of blocks ?? []) {
    const bloco = findBlock(cfg?.blockId);
    if (!bloco) {
      if (cfg?.blockId) removidos.push(`bloco desconhecido (${cfg.blockId})`);
      continue;
    }
    if (vistos.has(bloco.id)) continue;
    vistos.add(bloco.id);
    if (!podeSalarial && bloco.id === BLOCO_DADOS_SALARIAIS_ID) {
      removidos.push(`bloco ${bloco.label}`);
      continue;
    }

    const permitidos = new Map(
      bloco.fields
        .filter((f) => podeSalarial || !campoExigePermissaoSalarial(f.id))
        .map((f) => [f.id, f]),
    );
    const fields: string[] = [];
    for (const fieldId of cfg.fields ?? []) {
      if (!permitidos.has(fieldId)) {
        const rotulo = bloco.fields.find((f) => f.id === fieldId)?.label ?? fieldId;
        removidos.push(`campo ${rotulo} (${bloco.label})`);
        continue;
      }
      if (!fields.includes(fieldId)) fields.push(fieldId);
    }

    const sort =
      cfg.sort && fields.includes(cfg.sort.fieldId) ? cfg.sort : null;
    if (cfg.sort && !sort) {
      const rotulo =
        bloco.fields.find((f) => f.id === cfg.sort!.fieldId)?.label ??
        cfg.sort.fieldId;
      removidos.push(`ordenação por ${rotulo} (${bloco.label})`);
    }

    const groupBy = (cfg.groupBy ?? []).filter((g) => fields.includes(g));
    if (groupBy.length !== (cfg.groupBy ?? []).length) {
      removidos.push(`agrupamento sem campo permitido (${bloco.label})`);
    }

    const charts = (cfg.charts ?? []).filter(
      (c) => fields.includes(c.xField) && fields.includes(c.yField),
    );
    if (charts.length !== (cfg.charts ?? []).length) {
      removidos.push(`gráfico sem campo permitido (${bloco.label})`);
    }

    resultado.push({
      ...cfg,
      blockId: bloco.id,
      fields,
      sort,
      groupBy: groupBy.length ? groupBy : undefined,
      charts: charts.length ? charts : undefined,
    });
  }

  return { blocks: resultado, removidos };
}

/** Presets por tipo de relatório. */
export const PRESETS: Record<string, string[]> = {
  executivo: [
    "resumo_executivo",
    "indicadores_gerais",
    "situacao_funcional",
    "indicadores_unidade",
    "ranking_cargos",
    "profissionais_sem_dados",
    "integridade_cadastral",
    "auditoria_operacao",
  ],
  tecnico: [
    "indicadores_gerais",
    "cadastro_profissionais",
    "indicadores_unidade",
    "indicadores_setor",
    "indicadores_cargo",
    "indicadores_funcao",
    "distribuicao_vinculo",
    "distribuicao_faixa_etaria",
    "distribuicao_tempo_servico",
    "integridade_cadastral",
  ],
  administrativo: [
    "indicadores_gerais",
    "unidades_pendencias",
    "setores_pendencias",
    "profissionais_sem_dados",
    "auditoria_tabela",
  ],
  rh: [
    "cadastro_profissionais",
    "situacao_funcional",
    "distribuicao_vinculo",
    "indicadores_cargo",
    "indicadores_funcao",
    "distribuicao_faixa_etaria",
    "distribuicao_tempo_servico",
  ],
  auditoria: ["auditoria_operacao", "auditoria_tabela", "auditoria_usuario", "auditoria_dia"],
  personalizado: [],
};
