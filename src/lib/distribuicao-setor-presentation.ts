export const DISTRIBUICAO_SETOR_TABS = ["distribuicao", "cobertura", "pendencias", "setores-vazios"] as const;

export type DistribuicaoSetorTab = (typeof DISTRIBUICAO_SETOR_TABS)[number];

/** Resolves the URL tab parameter without allowing unsupported values into Radix Tabs. */
export function normalizeDistribuicaoSetorTab(value?: string | null): DistribuicaoSetorTab {
  return DISTRIBUICAO_SETOR_TABS.find((tab) => tab === value) ?? "distribuicao";
}
