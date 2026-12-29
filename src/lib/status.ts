/**
 * Fonte única de verdade para status do domínio.
 *
 * Todos os componentes visuais (StatusBadge, selects, filtros, etc.) DEVEM
 * consumir os helpers deste módulo. Não crie STATUS_LABEL, STATUS_VARIANT
 * ou statusColor locais em rotas/componentes.
 *
 * Domínios cobertos (alinhados com os enums em `public` do Supabase):
 *  - frequencia   → status_frequencia
 *  - competencia  → status_competencia
 *  - profissional → status_profissional
 *  - pendencia    → pendencia_status
 *  - unidade      → status_entidade
 *  - usuario      → status_usuario
 *
 * Valores desconhecidos caem em `FALLBACK` (variante neutra "outline").
 */

import type { LucideIcon } from "lucide-react";
import {
  Archive,
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileEdit,
  FileText,
  Loader2,
  Lock,
  MessageSquare,
  Pause,
  RotateCcw,
  Search,
  Send,
  ShieldOff,
  Umbrella,
  Unlock,
  UserCheck,
  UserMinus,
  UserX,
  XCircle,
} from "lucide-react";

export type StatusVariant = "default" | "secondary" | "outline" | "destructive";

/** Token semântico de cor (independente de Tailwind classes). Uso opcional
 *  por consumidores customizados — StatusBadge continua respeitando `variant`. */
export type StatusColorToken = "success" | "info" | "warning" | "danger" | "muted" | "neutral";

export type StatusMeta = {
  label: string;
  variant: StatusVariant;
  /** Classe utilitária opcional aplicada em cima do Badge (para semáforos coloridos). */
  className?: string;
  /** Ícone lucide-react opcional (para KPIs, timelines, listas ricas). */
  icon?: LucideIcon;
  /** Descrição curta do estado — texto humano longo (tooltip, ajuda). */
  description?: string;
  /** Token semântico de cor. Consumidores mapeiam para o seu design system. */
  colorToken?: StatusColorToken;
  /** Permissão sugerida para alterar/agir sobre este estado (informativo). */
  permission?: string;
  /** Visibilidade sugerida em listas/selects. `false` = estado interno. */
  visible?: boolean;
};

export type StatusDomain =
  | "frequencia"
  | "linha"
  | "competencia"
  | "profissional"
  | "pendencia"
  | "unidade"
  | "usuario";

type Registry = Record<StatusDomain, { order: readonly string[]; map: Record<string, StatusMeta> }>;

const REGISTRY: Registry = {
  frequencia: {
    order: [
      "rascunho",
      "pendente",
      "enviada",
      "parcialmente_enviada",
      "em_analise",
      "com_pendencias",
      "devolvida",
      "aprovada",
      "rejeitada",
      "arquivada",
    ],
    map: {
      rascunho: {
        label: "Rascunho",
        variant: "secondary",
        className: "border border-slate-200 bg-slate-100 font-medium text-slate-700",
        icon: FileEdit,
        colorToken: "muted",
        description: "Folha em edição, ainda não enviada.",
      },
      pendente: {
        label: "Pendente",
        variant: "secondary",
        className: "border border-slate-200 bg-slate-100 font-medium text-slate-700",
        icon: FileEdit,
        colorToken: "muted",
        description: "Aguardando lançamento/envio.",
      },
      enviada: {
        label: "Enviada",
        variant: "secondary",
        className: "border border-sky-200 bg-sky-100 font-medium text-sky-800",
        icon: Send,
        colorToken: "info",
        description: "Enviada para análise da unidade responsável.",
        permission: "frequencia.enviar",
      },
      parcialmente_enviada: {
        label: "Parcialmente enviada",
        variant: "secondary",
        className: "border border-amber-500/40 bg-amber-500/10 font-semibold text-amber-700 dark:text-amber-200",
        icon: Clock,
        colorToken: "warning",
        description: "Parte dos setores já foi enviada; os demais ainda aguardam envio.",
      },
      em_analise: {
        label: "Em análise",
        variant: "secondary",
        className: "border border-blue-200 bg-blue-100 font-medium text-blue-800",
        icon: Search,
        colorToken: "info",
        description: "Em análise pela equipe de RH.",
        permission: "frequencia.analisar",
      },
      com_pendencias: {
        label: "Com pendências",
        variant: "secondary",
        className: "border border-amber-200 bg-amber-100 font-medium text-amber-900",
        icon: AlertTriangle,
        colorToken: "warning",
        description: "Devolvida à unidade com pendências para correção.",
      },
      devolvida: {
        label: "Devolvida",
        variant: "secondary",
        className: "border border-orange-300 bg-orange-100 font-semibold text-orange-900",
        icon: RotateCcw,
        colorToken: "warning",
        description: "Devolvida para correção pelo gestor.",
      },
      aprovada: {
        label: "Aprovada",
        variant: "secondary",
        className: "border border-emerald-200 bg-emerald-100 font-medium text-emerald-800",
        icon: CheckCircle2,
        colorToken: "success",
        description: "Folha aprovada pelo RH.",
        permission: "frequencia.aprovar",
      },
      rejeitada: {
        label: "Rejeitada",
        variant: "secondary",
        className: "border border-red-300 bg-red-100 font-semibold text-red-800",
        icon: XCircle,
        colorToken: "danger",
        description: "Folha rejeitada — não será processada.",
        permission: "frequencia.rejeitar",
      },
      arquivada: {
        label: "Arquivada",
        variant: "secondary",
        className: "bg-muted text-muted-foreground",
        icon: Archive,
        colorToken: "muted",
        description: "Encerrada e arquivada — somente consulta.",
        visible: false,
      },
    },
  },
  /** Estado individual da linha do profissional dentro da folha. */
  linha: {
    order: ["pendente", "aprovada", "rejeitada", "devolvida"],
    map: {
      pendente: {
        label: "Pendente",
        variant: "secondary",
        className: "border border-slate-200 bg-slate-100 font-medium text-slate-700",
        icon: Clock,
        colorToken: "neutral",
        description: "Lançamento aguardando análise.",
      },
      aprovada: {
        label: "Aprovada",
        variant: "secondary",
        className: "border border-emerald-200 bg-emerald-100 font-medium text-emerald-800",
        icon: CheckCircle2,
        colorToken: "success",
        description: "Lançamento aprovado — bloqueado para edição.",
      },
      rejeitada: {
        label: "Rejeitada — corrigir",
        variant: "secondary",
        className: "border border-red-300 bg-red-100 font-semibold text-red-800",
        icon: XCircle,
        colorToken: "danger",
        description: "Rejeitada pelo analista — liberada para correção e novo envio.",
      },
      devolvida: {
        label: "Devolvida — corrigir",
        variant: "secondary",
        className: "border border-orange-300 bg-orange-100 font-semibold text-orange-900",
        icon: RotateCcw,
        colorToken: "warning",
        description: "Devolvida para correção pela unidade.",
      },
    },
  },

  competencia: {
    order: ["aberta", "em_processamento", "encerrada", "arquivada"],
    map: {
      aberta: {
        label: "Aberta",
        variant: "secondary",
        className: "bg-success-soft text-success-soft-foreground",
        icon: Unlock,
        colorToken: "success",
        description: "Competência aberta a envios das unidades.",
      },
      em_processamento: {
        label: "Em processamento",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: Loader2,
        colorToken: "info",
        description: "Fechada para envios; sendo consolidada pelo RH.",
      },
      encerrada: {
        label: "Encerrada",
        variant: "secondary",
        className: "bg-muted text-muted-foreground",
        icon: Lock,
        colorToken: "muted",
        description: "Competência encerrada — sem novas alterações.",
      },
      arquivada: {
        label: "Arquivada",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: Archive,
        colorToken: "danger",
        description: "Arquivada — mantida apenas para histórico.",
        visible: false,
      },
    },
  },
  profissional: {
    order: [
      "ativo",
      "afastado",
      "ferias",
      "licenca",
      "licenca_premio",
      "licenca_maternidade",
      "licenca_saude",
      "licenca_luto",
      "licenca_sem_vencimento",
      "licenca_estudo",
      "atestado",
      "afastamento_inss",
      "afastado_laudo",
      "falta_pad",
      "vacancia",
      "cedido",
      "disposicao",
      "exoneracao_pedido",
      "desligado",
      "inativo",
    ],
    map: {
      ativo: {
        label: "Ativo",
        variant: "secondary",
        className: "bg-success-soft text-success-soft-foreground",
        icon: UserCheck,
        colorToken: "success",
        description: "Em pleno exercício.",
      },
      disposicao: {
        label: "Servidor(a) à Disposição da Administração Pública",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: UserMinus,
        colorToken: "warning",
        description: "À disposição da Administração Pública.",
      },
      afastado: {
        label: "Afastado",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: UserMinus,
        colorToken: "warning",
        description: "Afastado temporariamente.",
      },
      ferias: {
        label: "Férias",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: Umbrella,
        colorToken: "info",
        description: "Em período de férias.",
      },
      licenca: {
        label: "Licença",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: FileText,
        colorToken: "info",
        description: "Em licença (saúde, prêmio, etc.).",
      },
      licenca_premio: {
        label: "Licença Prêmio",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: FileText,
        colorToken: "info",
        description: "Licença Prêmio por assiduidade.",
      },
      licenca_maternidade: {
        label: "Licença Maternidade",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: FileText,
        colorToken: "info",
        description: "Licença Maternidade.",
      },
      licenca_saude: {
        label: "Licença Saúde",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: FileText,
        colorToken: "info",
        description: "Licença para tratamento de saúde.",
      },
      licenca_luto: {
        label: "Licença Luto",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: FileText,
        colorToken: "info",
        description: "Licença por falecimento (nojo).",
      },
      licenca_sem_vencimento: {
        label: "Licença sem Vencimento",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: FileText,
        colorToken: "warning",
        description: "Licença sem remuneração.",
      },
      licenca_estudo: {
        label: "Licença Estudo",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: FileText,
        colorToken: "info",
        description: "Licença para estudo/capacitação.",
      },
      atestado: {
        label: "Atestado",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: FileText,
        colorToken: "warning",
        description: "Ausência coberta por atestado médico.",
      },
      afastamento_inss: {
        label: "Afastamento por INSS",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: UserMinus,
        colorToken: "warning",
        description: "Afastado pelo INSS (auxílio-doença/acidente).",
      },
      afastado_laudo: {
        label: "Afastado por Laudo",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: UserMinus,
        colorToken: "warning",
        description: "Afastado mediante laudo médico pericial.",
      },
      falta_pad: {
        label: "Falta informada ao RH",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: AlertTriangle,
        colorToken: "danger",
        description: "Falta injustificada informada ao RH.",
      },
      vacancia: {
        label: "Vacância",
        variant: "secondary",
        className: "bg-muted text-muted-foreground",
        icon: UserMinus,
        colorToken: "muted",
        description: "Vacância do cargo.",
      },
      cedido: {
        label: "Cedido",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: UserMinus,
        colorToken: "info",
        description: "Cedido a outra unidade/órgão.",
      },
      exoneracao_pedido: {
        label: "Exoneração a Pedido",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: UserX,
        colorToken: "danger",
        description: "Desligamento por exoneração a pedido.",
      },
      desligado: {
        label: "Desligado",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: UserX,
        colorToken: "danger",
        description: "Desligado do quadro.",
      },
      inativo: {
        label: "Inativo",
        variant: "secondary",
        className: "bg-muted text-muted-foreground",
        icon: UserMinus,
        colorToken: "muted",
        description: "Inativo — não computa em folhas.",
      },
    },
  },
  pendencia: {
    order: [
      "aberta",
      "em_analise",
      "aguardando_resposta",
      "respondida",
      "resolvida",
      "reaberta",
      "cancelada",
    ],
    map: {
      aberta: {
        label: "Aberta",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: AlertCircle,
        colorToken: "info",
        description: "Pendência aberta, aguardando triagem.",
      },
      em_analise: {
        label: "Em análise",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: Search,
        colorToken: "info",
        description: "Pendência sendo analisada.",
      },
      aguardando_resposta: {
        label: "Aguardando resposta",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: Clock,
        colorToken: "warning",
        description: "Aguardando resposta do responsável.",
      },
      respondida: {
        label: "Respondida",
        variant: "secondary",
        className: "bg-info-soft text-info-soft-foreground",
        icon: MessageSquare,
        colorToken: "info",
        description: "Resposta recebida; aguardando conclusão.",
      },
      resolvida: {
        label: "Resolvida",
        variant: "secondary",
        className: "bg-success-soft text-success-soft-foreground",
        icon: CheckCircle2,
        colorToken: "success",
        description: "Resolvida com sucesso.",
      },
      reaberta: {
        label: "Reaberta",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: RotateCcw,
        colorToken: "warning",
        description: "Pendência reaberta para nova análise.",
      },
      cancelada: {
        label: "Cancelada",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: Ban,
        colorToken: "danger",
        description: "Cancelada — não será tratada.",
        visible: false,
      },
    },
  },
  unidade: {
    order: ["ativa", "inativa", "suspensa", "arquivada"],
    map: {
      ativa: {
        label: "Ativa",
        variant: "secondary",
        className: "bg-success-soft text-success-soft-foreground",
        icon: CheckCircle2,
        colorToken: "success",
        description: "Unidade em operação.",
      },
      inativa: {
        label: "Inativa",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: XCircle,
        colorToken: "danger",
        description: "Unidade sem operação.",
      },
      suspensa: {
        label: "Suspensa",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: Pause,
        colorToken: "warning",
        description: "Operação suspensa temporariamente.",
      },
      arquivada: {
        label: "Arquivada",
        variant: "secondary",
        className: "bg-muted text-muted-foreground",
        icon: Archive,
        colorToken: "muted",
        description: "Arquivada — histórica.",
        visible: false,
      },
    },
  },
  usuario: {
    order: ["ativo", "pendente", "suspenso", "bloqueado", "inativo"],
    map: {
      ativo: {
        label: "Ativo",
        variant: "secondary",
        className: "bg-success-soft text-success-soft-foreground",
        icon: UserCheck,
        colorToken: "success",
        description: "Usuário ativo — acesso liberado.",
      },
      pendente: {
        label: "Pendente",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: Clock,
        colorToken: "warning",
        description: "Cadastro pendente de confirmação.",
      },
      suspenso: {
        label: "Suspenso",
        variant: "secondary",
        className: "bg-warning-soft text-warning-soft-foreground",
        icon: Pause,
        colorToken: "warning",
        description: "Suspenso temporariamente.",
      },
      bloqueado: {
        label: "Bloqueado",
        variant: "secondary",
        className: "bg-danger-soft text-danger-soft-foreground",
        icon: ShieldOff,
        colorToken: "danger",
        description: "Acesso bloqueado por segurança.",
      },
      inativo: {
        label: "Inativo",
        variant: "secondary",
        className: "bg-muted text-muted-foreground",
        icon: UserMinus,
        colorToken: "muted",
        description: "Inativo — sem acesso.",
        visible: false,
      },
    },
  },
};

const FALLBACK: StatusMeta = { label: "—", variant: "outline" };

/** Retorna `true` quando o valor está registrado no domínio. */
export function hasStatus(domain: StatusDomain, value: string | null | undefined): boolean {
  if (value == null) return false;
  return Object.prototype.hasOwnProperty.call(REGISTRY[domain].map, value);
}

export function statusMeta(domain: StatusDomain, value: string | null | undefined): StatusMeta {
  if (value == null) return FALLBACK;
  const hit = REGISTRY[domain].map[value];
  if (hit) return hit;
  // Fallback neutro para valores desconhecidos: preserva o texto original.
  return { ...FALLBACK, label: String(value) };
}

export function statusLabel(domain: StatusDomain, value: string | null | undefined): string {
  return statusMeta(domain, value).label;
}

export function statusVariant(
  domain: StatusDomain,
  value: string | null | undefined,
): StatusVariant {
  return statusMeta(domain, value).variant;
}

export function statusOptions(domain: StatusDomain): Array<{ value: string; label: string }> {
  return REGISTRY[domain].order.map((v) => ({
    value: v,
    label: REGISTRY[domain].map[v].label,
  }));
}

export function statusValues(domain: StatusDomain): readonly string[] {
  return REGISTRY[domain].order;
}
