/**
 * Fase 8 — Histórico de alterações em linguagem simples.
 * Transforma uma linha da trilha (audit_log) em frase que qualquer pessoa da
 * equipe entende: quem fez o quê, quando e onde. O detalhe técnico continua
 * disponível, recolhível, na tela — esta lib só monta o texto simples.
 *
 * LGPD: na frase simples, CPF e valores salariais nunca aparecem (só "foi
 * alterado"); o JSON técnico completo segue restrito a quem já tem
 * auditoria.visualizar, como antes.
 */

export type LinhaAuditoriaSimples = {
  ocorrido_em: string;
  usuario_email: string | null;
  usuario_id: string | null;
  operacao: string;
  tabela: string;
  registro_id: string | null;
  valor_anterior: unknown;
  valor_novo: unknown;
  contexto: unknown;
};

/** Nome simples da área do sistema (tabela da trilha -> linguagem do trabalho). */
const AREA_SIMPLES: Record<string, string> = {
  frequencias: "folha de frequência",
  frequencias_contratados: "folha de frequência de contratados",
  frequencia_profissional: "linha da folha de frequência",
  profissionais: "cadastro de profissional",
  unidades: "unidade",
  setores: "setor",
  competencias: "mês da folha (competência)",
  competencia_unidades: "unidade no mês da folha",
  pendencias: "pendência",
  pendencia_historico: "histórico de pendência",
  piso_enfermagem: "Piso da Enfermagem",
  piso_extracao_config: "configuração de extração do Piso",
  usuarios: "usuário do sistema",
  usuario_permissoes: "permissão de usuário",
  usuario_unidades: "vínculo de usuário com unidade",
  usuario_secretarias: "vínculo de usuário com secretaria",
  permissoes: "permissão",
  perfis: "perfil de acesso",
  documentos: "documento",
  documentos_emitidos: "documento emitido",
  assinaturas: "assinatura",
  historico_importacoes: "importação",
  folha_financeira_parametros: "parâmetro da folha financeira",
  sistemas_externos: "outro sistema",
  audit_log: "histórico de alterações",
  _client_action: "acesso ao sistema",
  _relatorio_download: "relatório baixado",
};

export function areaSimplesAuditoria(tabela: string): string {
  const chave = tabela.replace(/^public\./, "");
  if (AREA_SIMPLES[chave]) return AREA_SIMPLES[chave];
  // Tabela nova sem tradução: humaniza o nome técnico em vez de esconder.
  return chave.replace(/^_/, "").replace(/_/g, " ");
}

const CAMPO_SIMPLES: Record<string, string> = {
  status: "situação",
  nome: "nome",
  nome_completo: "nome",
  email: "e-mail",
  unidade_id: "unidade",
  setor_id: "setor",
  competencia_id: "mês da folha",
  profissional_id: "profissional",
  dias_trabalhados: "dias trabalhados",
  faltas: "faltas",
  horas_extras: "horas extras",
  he_50: "hora extra 50%",
  he_100: "hora extra 100%",
  adicional_noturno: "adicional noturno",
  observacao: "observação",
  observacoes: "observações",
  motivo: "motivo",
  prioridade: "prioridade",
  responsavel_id: "responsável",
  deleted_at: "arquivamento",
  ativo: "ativo",
  concedida: "permissão concedida",
};

export function campoSimplesAuditoria(campo: string): string {
  return CAMPO_SIMPLES[campo] ?? campo.replace(/_id$/, "").replace(/_/g, " ");
}

const CAMPO_SENSIVEL = /(cpf|cns|salario|salário|vencimento|remuneracao|remuneração|valor_piso|piso_valor|conta|agencia|agência|banco)/i;

export function campoSensivelAuditoria(campo: string): boolean {
  return CAMPO_SENSIVEL.test(campo);
}

function textoValor(v: unknown): string {
  if (v === null || v === undefined || v === "") return "em branco";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "object") return "valor detalhado";
  const s = String(v);
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}

function comoObjeto(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

/** Campos que mudaram numa atualização, já em linguagem simples e sem sensível. */
export function mudancasSimplesAuditoria(
  anterior: unknown,
  novo: unknown,
  limite = 3,
): string[] {
  const a = comoObjeto(anterior);
  const b = comoObjeto(novo);
  const chaves = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  const alterados = chaves.filter(
    (k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null),
  );
  const frases = alterados.slice(0, limite).map((k) => {
    const rotulo = campoSimplesAuditoria(k);
    if (campoSensivelAuditoria(k)) return `${rotulo} foi alterado (valor oculto)`;
    return `${rotulo}: ${textoValor(a[k])} → ${textoValor(b[k])}`;
  });
  if (alterados.length > limite) {
    frases.push(`e mais ${alterados.length - limite} campo(s) alterado(s)`);
  }
  return frases;
}

export function quemFezAuditoria(r: {
  usuario_email: string | null;
  usuario_id: string | null;
}): string {
  if (r.usuario_email) return r.usuario_email;
  if (r.usuario_id) return "usuário sem e-mail registrado";
  return "autor não identificado (investigar)";
}

export function quandoAuditoria(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function acaoDoContexto(contexto: unknown): string | null {
  const c = comoObjeto(contexto);
  const acao = c.acao ?? c.action ?? c.evento;
  return typeof acao === "string" && acao.trim() ? acao.replace(/_/g, " ") : null;
}

/**
 * Frase completa: "fulano@... alterou a folha de frequência em 28/12/2026
 * às 14:32 — situação: enviada → aprovada."
 */
export function fraseSimplesAuditoria(r: LinhaAuditoriaSimples): string {
  const quem = quemFezAuditoria(r);
  const quando = quandoAuditoria(r.ocorrido_em);
  const area = areaSimplesAuditoria(r.tabela);

  if (r.operacao === "login") return `${quem} entrou no sistema em ${quando}.`;
  if (r.operacao === "logout") return `${quem} saiu do sistema em ${quando}.`;
  if (r.tabela === "_relatorio_download" || r.operacao === "custom") {
    const acao = acaoDoContexto(r.contexto);
    return acao
      ? `${quem} fez a ação "${acao}" em ${quando} (${area}).`
      : `${quem} fez uma ação em ${area} em ${quando}.`;
  }
  if (r.operacao === "insert") return `${quem} cadastrou um novo registro em ${area} em ${quando}.`;
  if (r.operacao === "delete") return `${quem} excluiu um registro de ${area} em ${quando}.`;
  if (r.operacao === "update") {
    const mudancas = mudancasSimplesAuditoria(r.valor_anterior, r.valor_novo);
    const detalhe = mudancas.length ? ` — ${mudancas.join("; ")}` : "";
    return `${quem} alterou ${area} em ${quando}${detalhe}.`;
  }
  return `${quem} fez "${r.operacao}" em ${area} em ${quando}.`;
}

/** Rótulo simples do tipo de ação (filtro e selo da tela). */
export function rotuloOperacaoSimples(operacao: string): string {
  switch (operacao) {
    case "insert":
      return "Cadastrou";
    case "update":
      return "Alterou";
    case "delete":
      return "Excluiu";
    case "login":
      return "Entrou";
    case "logout":
      return "Saiu";
    case "custom":
      return "Ação na tela";
    default:
      return operacao;
  }
}
