// Trava anti-escalada da gestão de usuários (lógica pura, sem imports,
// para ser testável isolada). Regra: quem tem `usuario.gerenciar` sem ser
// MASTER administra contas comuns, mas não cria nem altera conta MASTER,
// não promove ninguém a MASTER, não altera o próprio perfil/status/
// permissões/vínculos e não concede nem revoga `usuario.gerenciar`.
// Envolvendo MASTER, só MASTER.

export const MSG_SO_MASTER =
  "Somente usuário MASTER pode criar ou alterar conta, perfil ou permissão envolvendo MASTER.";
export const MSG_PROPRIA_ESCALADA =
  "Você não pode alterar o próprio perfil, status, permissões ou vínculos. Peça a um usuário MASTER.";

export interface ContextoAntiEscalada {
  isMaster: boolean;
  /** Código do perfil atual da conta alvo (ex.: "MASTER"), quando houver alvo. */
  alvoCodigo?: string | null;
  /** Código do perfil que seria atribuído (criação/promoção), quando houver. */
  novoPerfilCodigo?: string | null;
  /** True quando a operação altera a própria conta em dimensão de privilégio. */
  alvoSouEu?: boolean;
  /** Código da permissão individual sendo concedida/revogada, quando houver. */
  permissaoCodigo?: string | null;
}

/** Retorna a mensagem de bloqueio, ou null quando a operação é permitida. */
export function motivoBloqueioAntiEscalada(ctx: ContextoAntiEscalada): string | null {
  if (ctx.isMaster) return null;
  if (ctx.alvoSouEu) return MSG_PROPRIA_ESCALADA;
  if (ctx.alvoCodigo === "MASTER" || ctx.novoPerfilCodigo === "MASTER") {
    return MSG_SO_MASTER;
  }
  if (ctx.permissaoCodigo === "usuario.gerenciar") return MSG_SO_MASTER;
  return null;
}
