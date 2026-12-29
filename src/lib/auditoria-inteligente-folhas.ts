import { prazoEnvioExpirado } from "@/lib/prazo-envio";
import { derivarSituacao, ehAtivoAmpliado } from "@/lib/situacao-funcional";
import { conferirLinhasPreEnvio, linhaPossuiLancamentoQueEvitaAlertaDias, type LinhaConferenciaPreEnvio } from "@/lib/frequencia-pre-envio";
/**
 * Pré-auditoria de envio: somente leitura, sem alterar persistência,
 * cálculos, aprovações ou regras de bloqueio existentes.
 */
export type AuditoriaSeveridade = "aviso" | "informacao";
export type AchadoPreEnvio = {
  codigo: "DIAS_NAO_PREENCHIDOS" | "ENVIO_SETORIAL_PARCIAL" | "SETOR_SEM_ENVIO" | "SETOR_CORRECAO_PENDENTE"
    | "PROFISSIONAL_DUPLICADO_NA_FOLHA" | "VALOR_NEGATIVO"
    | "HORAS_ACIMA_DO_LIMIAR_DA_GRADE" | "DIAS_ACIMA_DO_LIMIAR_DA_GRADE";
  severidade: AuditoriaSeveridade;
  titulo: string;
  detalhe: string;
  quantidade: number;
  profissionais?: Array<{ id?: string; nome: string; detalhe: string }>;
};
export type ProfissionalConferencia = { id?: string; nome: string };
export type SetorConferencia = { id: string; nome: string; status: string; jaEnviado: boolean };

export function auditarPreEnvioFolha(args: {
  profissionaisSemDias?: readonly ProfissionalConferencia[];
  setoresEnvio?: readonly SetorConferencia[];
  linhasConferencia?: readonly LinhaConferenciaPreEnvio[];
  folha?: "efetivos" | "contratados";
}): AchadoPreEnvio[] {
  const achados: AchadoPreEnvio[] = [];
  const profissionais = args.profissionaisSemDias ?? [];
  const setores = args.setoresEnvio ?? [];
  if (profissionais.length) {
    achados.push({
      codigo: "DIAS_NAO_PREENCHIDOS", severidade: "aviso",
      titulo: "Dias zerados ou não preenchidos",
      detalhe: "Confira os profissionais listados abaixo. Este aviso não impede o envio.",
      quantidade: profissionais.length,
    });
  }
  // Conferência das linhas (duplicado, negativo, limiares da grade):
  // alertas confirmáveis, nunca bloqueio novo de envio.
  if (args.linhasConferencia?.length && args.folha) {
    for (const achado of conferirLinhasPreEnvio(args.linhasConferencia, args.folha)) {
      achados.push({ ...achado, severidade: "aviso" });
    }
  }
  if (setores.length) {
    const enviados = setores.filter(s => s.jaEnviado).length;
    if (enviados && enviados < setores.length) {
      achados.push({
        codigo: "ENVIO_SETORIAL_PARCIAL", severidade: "informacao",
        titulo: "Envio setorial parcial",
        detalhe: "Os setores já enviados serão preservados; somente os pendentes seguem para envio.",
        quantidade: setores.length - enviados,
      });
    }
    const corrigir = setores.filter(s =>
      ["devolvida", "rejeitada", "com_pendencias"].includes(s.status.toLowerCase())
    );
    if (corrigir.length) {
      achados.push({
        codigo: "SETOR_CORRECAO_PENDENTE", severidade: "aviso",
        titulo: "Setores com correção pendente",
        detalhe: "Verifique os setores devolvidos ou rejeitados antes de finalizar a competência.",
        quantidade: corrigir.length,
      });
    }
    if (!enviados && setores.length) {
      achados.push({
        codigo: "SETOR_SEM_ENVIO", severidade: "informacao",
        titulo: "Setores ainda não enviados",
        detalhe: "Nenhum setor consta como enviado nesta conferência.",
        quantidade: setores.length,
      });
    }
  }
  return achados;
}

/**
 * Visão de conferência institucional a partir das folhas já carregadas.
 * Não interpreta uma folha Geral como equivalente a todas as folhas setoriais;
 * não autoriza, bloqueia nem efetua qualquer aprovação.
 */
export type LinhaAprovacaoAuditavel = {
  id: string;
  competencia_unidade_id: string;
  tipo: string;
  setor_id: string | null;
  status: string;
  total_profissionais: number | null;
};
export function auditarResumoAprovacoes(folhas: readonly LinhaAprovacaoAuditavel[]) {
  const porId = new Set<string>();
  let duplicadas = 0;
  let semProfissionais = 0;
  let aguardando = 0;
  let correcao = 0;
  for (const folha of folhas) {
    if (porId.has(folha.id)) duplicadas++;
    porId.add(folha.id);
    if (folha.total_profissionais === 0 && ["enviada", "em_analise", "aprovada"].includes(folha.status))
      semProfissionais++;
    if (["enviada", "em_analise"].includes(folha.status)) aguardando++;
    if (["devolvida", "rejeitada", "com_pendencias"].includes(folha.status)) correcao++;
  }
  return { avaliadas: folhas.length, aguardando, correcao, semProfissionais, duplicadas };
}

export type TipoFolhaFase37 = "efetivos" | "contratados";

export type FolhaClassificavelFase37 = {
  id: string;
  status: string;
  prazo_envio?: string | null;
  total_profissionais?: number | null;
  unidade_id?: string | null;
  tipo?: TipoFolhaFase37;
  setor_id?: string | null;
};

export type ProfissionalClassificavelFase37 = {
  id: string;
  nome: string;
  unidade_id: string | null;
  setor_id: string | null;
  cpf: string | null;
  pis_pasep: string | null;
  status?: string | null;
  situacao_funcional?: string | null;
  natureza?: string | null;
};

export type ApontamentoZeroFase37 = {
  id: string;
  nome: string;
  folha_id: string;
  profissional_id?: string;
  unidade_id?: string;
  tipo?: TipoFolhaFase37;
  setor_id?: string | null;
};

export type LinhaApontamentoFase37 = {
  profissional_id: string;
  folha_id: string;
  unidade_id: string;
  tipo: TipoFolhaFase37;
  setor_id?: string | null;
  dias_trabalhados: unknown;
  atestado?: unknown;
  faltas_injustificadas?: unknown;
  dias_falta?: unknown;
  ferias?: unknown;
  licenca_premio?: unknown;
  ferias_integral?: unknown;
  plantoes_extras?: unknown;
  plantoes?: unknown;
  sobreaviso?: unknown;
};

export type CriticaFase37 = {
  codigo: "FOLHA_VENCIDA" | "CORRECAO_PENDENTE" | "APONTAMENTO_ZERO";
  folha_id: string;
  titulo: string;
  profissional_id?: string;
  nome?: string;
  unidade_id?: string;
  tipo?: TipoFolhaFase37;
  setor_id?: string | null;
};

export type ClassificacaoFase37 = {
  criticas: CriticaFase37[];
  cadastrais: Array<{ codigo: "SEM_SETOR" | "SEM_CPF" | "SEM_PIS"; profissional_id: string; nome: string; unidade_id: string }>;
  informativas: Array<{ codigo: "AGUARDANDO_MASTER"; folha_id: string; titulo: string }>;
};

function diasZeradosOuVaziosFase37(valor: unknown): boolean {
  if (valor == null || String(valor).trim() === "") return true;
  return Number(String(valor).trim().replace(",", ".")) === 0;
}

/** Replica a conferência de dias das grades sem modificar ou bloquear o lançamento. */
export function identificarApontamentosZeradosFase37(args: {
  linhas?: readonly LinhaApontamentoFase37[];
  profissionais?: readonly ProfissionalClassificavelFase37[];
}): ApontamentoZeroFase37[] {
  const profissionaisPorId = new Map((args.profissionais ?? []).map((profissional) => [profissional.id, profissional] as const));
  const identificados = new Map<string, ApontamentoZeroFase37>();

  for (const linha of args.linhas ?? []) {
    const profissional = profissionaisPorId.get(linha.profissional_id);
    if (!profissional || !profissional.unidade_id) continue;
    if (derivarSituacao({
      id: profissional.id,
      status: profissional.status ?? null,
      situacao_funcional: profissional.situacao_funcional ?? null,
    }) !== "ativo") continue;
    if (!diasZeradosOuVaziosFase37(linha.dias_trabalhados)) continue;
    if (linhaPossuiLancamentoQueEvitaAlertaDias(linha)) continue;

    const chave = `${linha.folha_id}:${profissional.id}`;
    identificados.set(chave, {
      id: profissional.id,
      nome: profissional.nome || "Profissional sem nome",
      folha_id: linha.folha_id,
      profissional_id: profissional.id,
      unidade_id: linha.unidade_id,
      tipo: linha.tipo,
      setor_id: linha.setor_id ?? null,
    });
  }

  return [...identificados.values()];
}

export type EquipeUnidadeFase37 = { efetivos: number; contratados: number };

/** Conta vínculos ativos uma única vez, separando as naturezas usadas pelas grades. */
export function resumirEquipeAtivaFase37(
  profissionais: readonly (Pick<ProfissionalClassificavelFase37, "unidade_id" | "status" | "situacao_funcional"> & { natureza?: string | null })[],
): Map<string, EquipeUnidadeFase37> {
  const naturezasEfetivas = new Set(["efetivo", "comissionado"]);
  const naturezasContratadas = new Set(["celetista", "temporario", "terceirizado", "estagiario", "residente", "voluntario"]);
  const resumo = new Map<string, EquipeUnidadeFase37>();

  for (const profissional of profissionais) {
    if (!profissional.unidade_id || !ehAtivoAmpliado(profissional)) continue;
    const natureza = String(profissional.natureza ?? "").toLowerCase();
    const tipo = naturezasEfetivas.has(natureza)
      ? "efetivos"
      : naturezasContratadas.has(natureza)
        ? "contratados"
        : null;
    if (!tipo) continue;

    const atual = resumo.get(profissional.unidade_id) ?? { efetivos: 0, contratados: 0 };
    atual[tipo] += 1;
    resumo.set(profissional.unidade_id, atual);
  }

  return resumo;
}

export type FolhaResumoUnidadeFase37 = {
  tipo: TipoFolhaFase37;
  status: string;
  setor_id?: string | null;
  pendencias?: number;
};
export type StatusConsolidadoFase37 =
  | "SEM_PROFISSIONAIS"
  | "NAO_INICIADA"
  | "EM_ANDAMENTO"
  | "ENVIADA"
  | "APROVADA"
  | "COM_PENDENCIAS";

export function resumirStatusCompetenciaUnidadeFase37(args: {
  folhas: readonly FolhaResumoUnidadeFase37[];
  efetivosAtivos: number;
  contratadosAtivos: number;
}): { status: StatusConsolidadoFase37; folhasEsperadas: number; folhasIniciadas: number; pendencias: number } {
  const pendencias = args.folhas.reduce((total, folha) => total + (folha.pendencias ?? 0), 0);
  const tiposEsperados: TipoFolhaFase37[] = [];
  if (args.efetivosAtivos > 0) tiposEsperados.push("efetivos");
  if (args.contratadosAtivos > 0) tiposEsperados.push("contratados");

  const grupos = tiposEsperados.map((tipo) => {
    const folhasTipo = args.folhas.filter((folha) => folha.tipo === tipo);
    const geral = folhasTipo.find((folha) => !folha.setor_id);
    const consideradas = geral ? [geral] : folhasTipo;
    return { tipo, geral, consideradas };
  });
  const folhasIniciadas = grupos.filter((grupo) => grupo.consideradas.length > 0).length;

  const temCorrecao = args.folhas.some((folha) =>
    ["devolvida", "rejeitada", "com_pendencias"].includes(folha.status.toLowerCase()),
  );
  if (temCorrecao) {
    const iniciadas = new Set(args.folhas.map((folha) => folha.tipo)).size;
    return { status: "COM_PENDENCIAS", folhasEsperadas: tiposEsperados.length, folhasIniciadas: iniciadas, pendencias };
  }

  // A aprovação formal de todas as folhas gerais esperadas é o estado principal
  // da tramitação. Pendências cadastrais/secundárias continuam contabilizadas,
  // mas não rebaixam uma aprovação já concluída.
  const aprovada = tiposEsperados.length > 0 && grupos.every((grupo) =>
    !!grupo.geral && ["aprovada", "aprovadas"].includes(grupo.geral.status.toLowerCase()),
  );
  if (aprovada) {
    return { status: "APROVADA", folhasEsperadas: tiposEsperados.length, folhasIniciadas, pendencias };
  }

  if (pendencias > 0) {
    const iniciadas = new Set(args.folhas.map((folha) => folha.tipo)).size;
    return { status: "COM_PENDENCIAS", folhasEsperadas: tiposEsperados.length, folhasIniciadas: iniciadas, pendencias };
  }

  if (tiposEsperados.length === 0) {
    return { status: "SEM_PROFISSIONAIS", folhasEsperadas: 0, folhasIniciadas: 0, pendencias };
  }
  if (folhasIniciadas === 0) {
    return { status: "NAO_INICIADA", folhasEsperadas: tiposEsperados.length, folhasIniciadas, pendencias };
  }

  const enviada = grupos.every((grupo) =>
    grupo.consideradas.length > 0 && grupo.consideradas.every((folha) =>
      ["enviada", "em_analise", "aprovada", "aprovadas", "arquivada"].includes(folha.status.toLowerCase()),
    ),
  );
  return {
    status: enviada ? "ENVIADA" : "EM_ANDAMENTO",
    folhasEsperadas: tiposEsperados.length,
    folhasIniciadas,
    pendencias,
  };
}

/** Classificação exclusivamente informativa; não altera status, aprovação ou permissões. */
export function classificarPendenciasFase37(args: {
  folhas?: readonly FolhaClassificavelFase37[];
  profissionais?: readonly ProfissionalClassificavelFase37[];
  profissionaisSemDias?: readonly ApontamentoZeroFase37[];
  agora?: Date;
}): ClassificacaoFase37 {
  const criticas: ClassificacaoFase37["criticas"] = [];
  const cadastrais: ClassificacaoFase37["cadastrais"] = [];
  const informativas: ClassificacaoFase37["informativas"] = [];
  const agora = args.agora ?? new Date();
  for (const folha of args.folhas ?? []) {
    const status = folha.status.toLowerCase();
    // O prazo vencido só exige ação do Diretor quando a folha ainda está em rascunho.
    // Folhas devolvidas/com_pendencias/rejeitadas seguem liberadas para retificação,
    // mesmo após o prazo original, conforme a política oficial de prazo.
    const aguardandoEnvio = status === "rascunho";
    const vencida = aguardandoEnvio && prazoEnvioExpirado(folha.prazo_envio, agora);
    const destinoFolha = {
      unidade_id: folha.unidade_id ?? undefined,
      tipo: folha.tipo,
      setor_id: folha.setor_id ?? null,
    };
    if (vencida) criticas.push({
      codigo: "FOLHA_VENCIDA",
      folha_id: folha.id,
      titulo: "Rascunho com prazo de envio vencido",
      ...destinoFolha,
    });
    if (["devolvida", "rejeitada", "com_pendencias"].includes(status)) {
      criticas.push({
        codigo: "CORRECAO_PENDENTE",
        folha_id: folha.id,
        titulo: "Folha com correção pendente",
        ...destinoFolha,
      });
    }
    if (["enviada", "em_analise"].includes(status)) {
      informativas.push({ codigo: "AGUARDANDO_MASTER", folha_id: folha.id, titulo: "Enviada e aguardando aprovação" });
    }
  }
  for (const apontamento of args.profissionaisSemDias ?? []) {
    criticas.push({
      codigo: "APONTAMENTO_ZERO",
      folha_id: apontamento.folha_id,
      titulo: `Conferir apontamento zerado: ${apontamento.nome}`,
      profissional_id: apontamento.profissional_id ?? apontamento.id,
      nome: apontamento.nome,
      unidade_id: apontamento.unidade_id,
      tipo: apontamento.tipo,
      setor_id: apontamento.setor_id ?? null,
    });
  }
  for (const profissional of args.profissionais ?? []) {
    if (!profissional.unidade_id || !ehAtivoAmpliado(profissional)) continue;
    if (!profissional.setor_id) cadastrais.push({ codigo: "SEM_SETOR", profissional_id: profissional.id, nome: profissional.nome, unidade_id: profissional.unidade_id });
    if (!profissional.cpf?.trim()) cadastrais.push({ codigo: "SEM_CPF", profissional_id: profissional.id, nome: profissional.nome, unidade_id: profissional.unidade_id });
    if (!profissional.pis_pasep?.trim()) cadastrais.push({ codigo: "SEM_PIS", profissional_id: profissional.id, nome: profissional.nome, unidade_id: profissional.unidade_id });
  }
  return { criticas, cadastrais, informativas };
}