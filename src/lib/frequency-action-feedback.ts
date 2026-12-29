export function frequencyStatusSuccessMessage(status: string): string {
  switch (status) {
    case "enviada": return "Folha enviada para análise da SMS";
    case "aprovada": return "Folha aprovada institucionalmente";
    case "com_pendencias":
    case "devolvida": return "Folha devolvida com pendências";
    case "rejeitada": return "Folha rejeitada institucionalmente";
    case "em_analise": return "Folha colocada em análise";
    default: return "Status da folha atualizado";
  }
}
export type ApprovalActionFeedback = "em_analise" | "aprovar" | "rejeitar" | "retornar";
export function approvalActionSuccessMessage(args: { action: ApprovalActionFeedback; groupSize?: number; opensNext?: boolean }): string {
  if (args.action === "aprovar") {
    if (args.opensNext) return "Folha aprovada. Próxima folha aberta para conferência";
    if ((args.groupSize ?? 0) > 1) return `Conjunto de ${args.groupSize} folhas aprovado com sucesso`;
    return "Folha aprovada com sucesso";
  }
  if (args.action === "retornar") return "Folha retornada à unidade com pendências registradas";
  if (args.action === "rejeitar") return "Folha rejeitada institucionalmente";
  return "Folha colocada em análise";
}
