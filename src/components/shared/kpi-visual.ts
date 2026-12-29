export type KpiIconTone =
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "primary"
  | "purple"
  | "neutral";

type KpiVisualToken = {
  icon: string;
  accent: string;
  glow: string;
};

/** Uma única paleta para os cartões KPI e os indicadores navegáveis do dashboard. */
export const KPI_CARD_TOKENS: Record<KpiIconTone, KpiVisualToken> = {
  info: {
    icon: "bg-info-soft text-info-soft-foreground",
    accent: "from-info-soft-foreground/85 via-info-soft-foreground/25 to-transparent",
    glow: "bg-info-soft/65",
  },
  success: {
    icon: "bg-success-soft text-success-soft-foreground",
    accent: "from-success via-success/30 to-transparent",
    glow: "bg-success-soft/65",
  },
  warning: {
    icon: "bg-warning-soft text-warning-soft-foreground",
    accent: "from-warning-soft-foreground via-warning-soft-foreground/30 to-transparent",
    glow: "bg-warning-soft/65",
  },
  danger: {
    icon: "bg-danger-soft text-danger-soft-foreground",
    accent: "from-destructive via-destructive/30 to-transparent",
    glow: "bg-danger-soft/65",
  },
  primary: {
    icon: "bg-accent text-accent-foreground",
    accent: "from-primary via-primary/30 to-transparent",
    glow: "bg-primary/[0.07]",
  },
  purple: {
    icon: "bg-[color-mix(in_oklab,var(--color-info)_18%,transparent)] text-[color-mix(in_oklab,var(--color-info)_65%,black)]",
    accent: "from-[color-mix(in_oklab,var(--color-info)_75%,var(--color-primary))] via-[color-mix(in_oklab,var(--color-info)_35%,var(--color-primary))] to-transparent",
    glow: "bg-[color-mix(in_oklab,var(--color-info)_18%,transparent)]",
  },
  neutral: {
    icon: "bg-muted text-muted-foreground",
    accent: "from-muted-foreground/65 via-muted-foreground/20 to-transparent",
    glow: "bg-muted-foreground/[0.07]",
  },
};
