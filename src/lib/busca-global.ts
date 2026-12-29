import { normalizeNavigationSearch } from "./navigation-shortcuts";

/**
 * Busca global (fase 4): tipos e regras puras compartilhadas entre a tela
 * (menu lateral) e a server function que consulta os registros.
 *
 * Segurança: este módulo não consulta nada. Quem decide o que aparece é o
 * servidor (permissão por tipo de registro + escopo de unidades + RLS).
 * CPF e dados salariais nunca entram no resultado.
 */

export type TipoResultadoBusca =
  | "profissional"
  | "unidade"
  | "setor"
  | "cargo"
  | "funcao"
  | "documento";

export type ResultadoBuscaGlobal = {
  tipo: TipoResultadoBusca;
  id: string;
  titulo: string;
  /** Linha de apoio simples (cargo/unidade, sigla, tipo do documento...). */
  detalhe: string;
  /** Rota de destino já existente; nenhum caminho novo é criado. */
  to: string;
  params?: Record<string, string>;
  search?: Record<string, string>;
};

export const ROTULO_TIPO_BUSCA: Record<TipoResultadoBusca, string> = {
  profissional: "Profissionais",
  unidade: "Unidades",
  setor: "Setores",
  cargo: "Cargos",
  funcao: "Funções",
  documento: "Documentos emitidos",
};

export const ORDEM_TIPOS_BUSCA: TipoResultadoBusca[] = [
  "profissional",
  "unidade",
  "setor",
  "cargo",
  "funcao",
  "documento",
];

/** Termo mínimo para consultar registros (telas filtram com qualquer texto). */
export const TERMO_MINIMO_BUSCA = 2;

export function termoBuscaValido(termo: string): boolean {
  return normalizeNavigationSearch(termo).length >= TERMO_MINIMO_BUSCA;
}

/**
 * Escapa o termo para uso em `ilike`/`or()` do PostgREST: sem isso, `%`, `_`,
 * vírgula ou parênteses digitados pelo funcionário virariam curingas ou
 * quebrariam a expressão de busca.
 */
export function escaparTermoIlike(termo: string): string {
  return termo
    .trim()
    .replace(/[%_\\]/g, " ")
    .replace(/[,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function agruparResultadosBusca(
  resultados: ResultadoBuscaGlobal[],
): { tipo: TipoResultadoBusca; rotulo: string; itens: ResultadoBuscaGlobal[] }[] {
  return ORDEM_TIPOS_BUSCA.map((tipo) => ({
    tipo,
    rotulo: ROTULO_TIPO_BUSCA[tipo],
    itens: resultados.filter((r) => r.tipo === tipo),
  })).filter((grupo) => grupo.itens.length > 0);
}

/**
 * Palavras que o funcionário usa para achar cada tela, além do nome visível.
 * Inclui os nomes antigos (antes da simplificação) para ninguém se perder:
 * quem procurar "competência", "dashboard" ou "governança" continua achando.
 */
const SINONIMOS_TELA: Record<string, string> = {
  "/": "inicio painel resumo estrutural dashboard capa",
  "/analitico": "dashboard analitico indicadores graficos evolucao secretaria",
  "/competencias": "competencia competencias mes meses periodo folha calendario prazo prazos",
  "/frequencias": "folha folhas frequencia frequencias lancamento ponto gestao de frequencias",
  "/aprovacoes": "aprovar aprovacao aprovacoes central de aprovacoes conferir folha",
  "/pendencias": "pendencia pendencias resolver problema correcao",
  "/piso-enfermagem": "piso enfermagem complemento",
  "/assinaturas": "assinar assinatura assinaturas",
  "/documentos-emitidos": "documento documentos emitido emitidos assinado validacao",
  "/notificacoes": "notificacao notificacoes aviso avisos",
  "/gestao-rh": "dashboard rh resumo pessoal pessoas indicadores",
  "/profissionais": "profissional profissionais cadastro servidor servidores funcionario funcionarios",
  "/unidades": "unidade unidades estabelecimento estabelecimentos ubs hospital",
  "/setores": "setor setores departamento departamentos",
  "/cargos-funcoes": "cargo cargos funcao funcoes",
  "/relatorios": "relatorio relatorios visao geral",
  "/relatorios-gerenciais": "relatorio relatorios gerencial gerenciais secretaria",
  "/administracao": "administracao governanca central de governanca sistema ferramentas",
  "/usuarios": "usuario usuarios permissao permissoes acesso acessos login",
  "/configuracao": "configuracao municipal secretaria parametros brasao email",
  "/gestao-pessoas": "dashboard executivo resumo secretaria unidade pessoas",
  "/sala-situacao": "sala de situacao situacao unidades alertas painel",
  "/gestao-pessoas/situacao-funcional": "situacao funcional ferias licencas afastamentos",
  "/controle-forca-trabalho": "controle forca de trabalho equipe unidade setor",
  "/gestao-pessoas/lotacao": "quadro lotacao profissionais por unidade onde trabalha",
  "/gestao-pessoas/distribuicao-setor": "distribuicao setor profissionais por setor",
  "/auditoria": "auditoria historico alteracoes trilha auditorio",
  "/seguranca": "seguranca conta senha 2fa verificacao",
  "/feriados": "feriado feriados calendario ponto facultativo",
  "/tipos-unidade": "tipos de unidade classificacao estabelecimentos",
  "/administracao/mural": "mural avisos comunicados",
  "/configuracao/perfis": "perfis matriz permissoes perfil",
  "/relatorio-notificacoes": "logs historico notificacoes emails entregas",
  "/saude": "saude do sistema funcionamento diagnostico ti",
  "/administracao/sistemas-externos": "sistemas externos outros sistemas integracoes conexoes",
};

/** A tela aparece na busca pelo nome novo, pelo grupo ou por palavra conhecida. */
export function correspondeBuscaTela(
  to: string,
  label: string,
  group: string,
  query: string,
): boolean {
  const normalizedQuery = normalizeNavigationSearch(query);
  if (!normalizedQuery) return true;
  const target = normalizeNavigationSearch(`${label} ${group} ${SINONIMOS_TELA[to] ?? ""}`);
  return normalizedQuery
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => target.includes(token));
}
