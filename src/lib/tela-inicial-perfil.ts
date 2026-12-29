/**
 * Tela inicial por perfil: ao logar, cada perfil abre direto na sua tarefa
 * principal. Nenhuma tela é retirada — o menu continua com todas as telas
 * permitidas, inclusive o Início ("/"). O destino só é usado quando o
 * perfil tem a permissão da tela; sem ela, cai para a próxima tarefa
 * permitida ou para o Início. Permissões existentes não mudam.
 */

export type DestinoInicial = "/" | "/aprovacoes" | "/frequencias" | "/pendencias" | "/profissionais";

export type TelaInicial = {
  destino: DestinoInicial;
  /** Nome simples da tela, como aparece no menu. */
  rotulo: string;
  /** Tarefa principal do perfil nessa tela. */
  tarefa: string;
};

const INICIO: TelaInicial = {
  destino: "/", rotulo: "Início", tarefa: "Central de Comando e prazos do mês",
};

/** Normaliza o código do perfil (acentos, espaços e variações conhecidas). */
export function normalizarCodigoPerfil(codigo?: string | null): string {
  const c = String(codigo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().toUpperCase().replace(/\s+/g, "_");
  if (c === "DIRETOR_DE_UNIDADE") return "DIRETOR_UNIDADE";
  if (c.includes("MASTER")) return "MASTER";
  return c;
}

/**
 * Destino pós-login do perfil, respeitando as permissões concedidas.
 * `permissoes` é o conjunto de códigos do usuário (JWT ou get_my_permissions).
 */
export function telaInicialDoPerfil(
  perfilCodigo: string | null | undefined,
  permissoes: ReadonlySet<string> | readonly string[],
  isMaster = false,
): TelaInicial {
  const perfil = normalizarCodigoPerfil(perfilCodigo);
  const tem = (codigo: string) =>
    isMaster || perfil === "MASTER" ||
    (Array.isArray(permissoes) ? permissoes.includes(codigo) : (permissoes as ReadonlySet<string>).has(codigo));

  switch (perfil) {
    case "MASTER":
      // Quem governa o sistema abre na visão geral (Central de Comando,
      // painel de prazos e avisos), de onde alcança todas as telas.
      return INICIO;
    case "GESTOR":
      if (tem("frequencia.aprovar")) return {
        destino: "/aprovacoes", rotulo: "Aprovar folhas",
        tarefa: "Analisar e aprovar as folhas enviadas pelas unidades",
      };
      if (tem("frequencia.visualizar")) return {
        destino: "/frequencias", rotulo: "Folhas de frequência",
        tarefa: "Acompanhar as folhas das unidades",
      };
      return INICIO;
    case "DIRETOR_UNIDADE":
      if (tem("frequencia.visualizar")) return {
        destino: "/frequencias", rotulo: "Folhas de frequência",
        tarefa: "Preencher e enviar a folha da sua unidade",
      };
      if (tem("pendencia.visualizar") || tem("pendencia.gerenciar")) return {
        destino: "/pendencias", rotulo: "Pendências",
        tarefa: "Responder as pendências da sua unidade",
      };
      return INICIO;
    case "ADMINISTRATIVO":
      if (tem("frequencia.visualizar") || tem("frequencia.editar")) return {
        destino: "/frequencias", rotulo: "Folhas de frequência",
        tarefa: "Lançar e conferir as frequências do mês",
      };
      if (tem("pendencia.gerenciar") || tem("pendencia.visualizar")) return {
        destino: "/pendencias", rotulo: "Pendências",
        tarefa: "Tratar as pendências institucionais",
      };
      if (tem("profissional.visualizar")) return {
        destino: "/profissionais", rotulo: "Profissionais",
        tarefa: "Consultar e atualizar cadastros",
      };
      return INICIO;
    case "CONSULTA":
      if (tem("profissional.visualizar")) return {
        destino: "/profissionais", rotulo: "Profissionais",
        tarefa: "Consultar profissionais e situações funcionais",
      };
      if (tem("frequencia.visualizar")) return {
        destino: "/frequencias", rotulo: "Folhas de frequência",
        tarefa: "Consultar as folhas do mês",
      };
      return INICIO;
    default:
      // Perfis fora dos cinco principais (ex.: ADMIN_SMS, OPERACIONAL)
      // continuam abrindo no Início, sem mudança de comportamento.
      return INICIO;
  }
}
