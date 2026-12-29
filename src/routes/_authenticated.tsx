import {
  createFileRoute,
  Outlet,
  redirect,
  Link,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import {
  LayoutDashboard,
  CalendarRange,
  ClipboardList,
  Users,
  Building2,
  ShieldCheck,
  LogOut,
  UserCog,
  UserCheck,
  AlertCircle,
  CheckCircle2,
  Signature,
  FileBarChart,
  Bell,
  Settings2,
  Tag,
  CalendarDays,
  Megaphone,
  Menu,
  Mail,
  PanelLeftOpen,
  PanelLeftClose,
  Search,
  ChevronDown,
  ChevronRight,
  Activity,
  BarChart3,
  Briefcase,
  Network,
  Wrench,
  KeyRound,
  Sun,
  Moon,
  Globe,
  Star,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { auditClient } from "@/lib/audit-client";
import { trackPageView } from "@/lib/usage-tracker";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { useCompetenciaAtiva } from "@/hooks/use-competencia-ativa";
import { useMunicipioParametros } from "@/hooks/use-municipio-parametros";
import { useTheme } from "@/hooks/use-theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { HsmExpertLauncher } from "@/components/hsm-expert/hsm-expert-launcher";
import { MuralHeaderSino } from "@/components/mural/MuralHeaderSino";
import { PilulaAniversariantesHoje } from "@/components/dashboard/CardAniversariantes";
import { AvisoModal } from "@/components/mural/AvisoModal";
import { ManutencaoProvider } from "@/providers/ManutencaoProvider";
import { NavigationQuickLinks, useNavigationShortcuts } from "@/components/navigation/navigation-shortcuts";
import { normalizeNavigationSearch } from "@/lib/navigation-shortcuts";
import { correspondeBuscaTela } from "@/lib/busca-global";
import { BuscaGlobalResultados } from "@/components/navigation/busca-global-resultados";

const STATUS_BLOQUEADOS = ["bloqueado", "inativo", "suspenso"];

async function derrubarSessaoBloqueada() {
  try {
    await supabase.auth.signOut();
  } catch {
    /* sessão já pode estar inválida */
  }
  if (typeof window !== "undefined") {
    window.location.replace("/auth?bloqueado=1");
  }
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    if (typeof window === "undefined") {
      return { user: null };
    }
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return { user: null };

      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      const { data: ctx } = await supabase.rpc("get_my_user_context");
      const userCtx = ctx as any;

      // BLOQUEIO EFETIVO: conta removida (soft-delete) ou status não-ativo
      if (!userCtx || STATUS_BLOQUEADOS.includes(String(userCtx.status ?? "").toLowerCase())) {
        await derrubarSessaoBloqueada();
        return { user: null };
      }

      const mfaRequired = !!userCtx && (userCtx.perfil_admin_2fa_required === true || userCtx.perfil_codigo === "ADMIN_SMS");

      if (mfaRequired && aal?.nextLevel === "aal2" && aal.currentLevel === "aal1") {
        return { user: null };
      }

      return { user: data.user };
    } catch {
      return { user: null };
    }
  },
  component: AuthenticatedGuard,
});

function AuthenticatedGuard() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) return;
    if (typeof window !== "undefined" && window.location.pathname !== "/auth") {
      window.location.replace("/auth");
    }
  }, [user, navigate]);

  if (!user) return null;
  return <AuthenticatedLayout />;
}


type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  perm?: string | string[];
  masterOnly?: boolean;
  /** Subsecção visual dentro do grupo. Itens sem `section` ficam no topo. */
  section?: string;
  /** Hash opcional (para links que apontam para o mesmo pathname). */
  hash?: string;
};

type NavGroup = {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  items: NavItem[];
};

const GROUPS: NavGroup[] = [
  {
    id: "operacao",
    label: "Operação",
    icon: Activity,
    items: [
      { to: "/", label: "Início", icon: LayoutDashboard },
      { to: "/analitico", label: "Indicadores da Secretaria", icon: BarChart3, perm: ["relatorio.visualizar", "relatorio.exportar"] },
      {
        to: "/competencias",
        label: "Meses da folha (competências)",
        icon: CalendarRange,
        perm: "competencia.visualizar",
      },
      {
        to: "/frequencias",
        label: "Folhas de frequência",
        icon: ClipboardList,
        perm: "frequencia.visualizar",
      },
      // O acesso às folhas fica centralizado em /frequencias.
      // As rotas antigas continuam no roteador para compatibilidade com links existentes.
      { to: "/aprovacoes", label: "Aprovar folhas", icon: CheckCircle2, perm: "frequencia.aprovar" },
      { to: "/pendencias", label: "Pendências", icon: AlertCircle, perm: "pendencia.gerenciar" },
      {
        to: "/piso-enfermagem",
        label: "Piso Nacional da Enfermagem",
        icon: ClipboardList,
        perm: "piso.visualizar",
      },
      { to: "/assinaturas", label: "Assinaturas", icon: Signature },
      { to: "/documentos-emitidos", label: "Documentos Emitidos", icon: FileBarChart },
      { to: "/oficios", label: "Ofícios", icon: Mail, perm: "oficio.visualizar" },
      { to: "/notificacoes", label: "Notificações", icon: Bell },
    ],
  },
  {
    id: "gestao_pessoas",
    label: "Pessoas e unidades",
    icon: Users,
    items: [
      // Menu enxuto: visões de resumo (Resumo da Secretaria, Situação das unidades,
      // Situação Funcional, Força de Trabalho, Lotação, Distribuição) ficam
      // como atalhos no topo do Resumo de pessoal. Rotas continuam ativas.
      { to: "/gestao-rh", label: "Resumo de pessoal (RH)", icon: BarChart3 },
      {
        to: "/profissionais",
        label: "Profissionais",
        icon: Users,
        perm: "profissional.visualizar",
      },
      {
        to: "/unidades",
        label: "Unidades",
        icon: Building2,
        perm: "unidade.visualizar",
        section: "🏥 Estrutura",
      },
      {
        to: "/setores",
        label: "Setores",
        icon: Network,
        perm: "unidade.editar",
        section: "🏥 Estrutura",
      },
      {
        to: "/cargos-funcoes",
        label: "Cargos e Funções",
        icon: Briefcase,
        perm: "configuracao.editar",
        section: "🏥 Estrutura",
      },
    ],
  },
  {
    id: "relatorios",
    label: "Relatórios",
    icon: FileBarChart,
    items: [
      {
        to: "/relatorios",
        label: "Relatórios",
        icon: FileBarChart,
        perm: ["relatorio.visualizar", "relatorio.exportar"],
      },
      {
        to: "/relatorios-gerenciais",
        label: "Relatórios da Secretaria",
        icon: FileBarChart,
        perm: ["relatorio.visualizar", "relatorio.exportar"],
      },
    ],
  },
  {
    id: "administracao",
    label: "Administração",
    icon: Wrench,
    items: [
      // Menu enxuto: demais ferramentas (Perfis, MFA, Feriados, Tipos de Unidade,
      // Mural, Auditoria, Logs, Saúde, Sistemas Externos) ficam na Central de
      // Administração do sistema (/administracao). Rotas e permissões inalteradas.
      { to: "/administracao", label: "Administração do sistema", icon: ShieldCheck },
      {
        to: "/usuarios",
        label: "Usuários e Permissões",
        icon: UserCog,
        perm: "usuario.visualizar",
      },
      {
        to: "/configuracao",
        label: "Configurações da Secretaria",
        icon: Settings2,
        perm: "configuracao.editar",
      },
    ],
  },
];

// Rotas úteis que saíram do menu lateral para manter a navegação enxuta.
// Continuam pesquisáveis e entram nos acessos recentes, com as mesmas
// permissões exigidas pelas respectivas páginas.
const SHORTCUT_ONLY_ITEMS: NavItem[] = [
  { to: "/gestao-pessoas", label: "Resumo da Secretaria", icon: LayoutDashboard, perm: "dashboard.visualizar" },
  { to: "/sala-situacao", label: "Situação das unidades", icon: Activity, perm: "dashboard.visualizar" },
  { to: "/gestao-pessoas/situacao-funcional", label: "Férias, licenças e afastamentos", icon: UserCheck, perm: "profissional.visualizar" },
  { to: "/controle-forca-trabalho", label: "Equipe por unidade e setor", icon: Users, perm: ["dashboard.visualizar", "unidade.visualizar"] },
  { to: "/gestao-pessoas/lotacao", label: "Profissionais por unidade", icon: Building2, perm: "profissional.visualizar" },
  { to: "/gestao-pessoas/distribuicao-setor", label: "Profissionais por setor", icon: Network, perm: "profissional.visualizar" },
  // Telas da Administração do sistema: pesquisáveis com a mesma permissão
  // exigida lá dentro, sem voltar a poluir o menu lateral.
  { to: "/configuracao/perfis", label: "Perfis e permissões", icon: Settings2, masterOnly: true },
  { to: "/seguranca", label: "Segurança da conta (2FA)", icon: KeyRound },
  { to: "/feriados", label: "Feriados", icon: CalendarDays, perm: "configuracao.editar" },
  { to: "/tipos-unidade", label: "Tipos de unidade", icon: Tag, perm: "configuracao.editar" },
  { to: "/administracao/mural", label: "Mural de avisos", icon: Megaphone },
  { to: "/auditoria", label: "Histórico de alterações (auditoria)", icon: ShieldCheck, perm: "auditoria.visualizar" },
  { to: "/relatorio-notificacoes", label: "Histórico de notificações", icon: Mail, masterOnly: true },
  { to: "/saude", label: "Funcionamento do sistema", icon: Activity, masterOnly: true },
  { to: "/administracao/sistemas-externos", label: "Outros sistemas", icon: Globe, perm: ["configuracao.editar", "usuario.gerenciar"] },
];

function AuthenticatedLayout() {
  return (
    <ManutencaoProvider>
      <AuthenticatedLayoutInner />
    </ManutencaoProvider>
  );
}

function AuthenticatedLayoutInner() {
  const context = Route.useRouteContext();
  const { user } = context;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: userCtx } = useCurrentUser();
  const { has, hasAny, isLoading: permLoading } = usePermissions();
  const { data: competencia } = useCompetenciaAtiva();
  const { data: parametros } = useMunicipioParametros();
  const { theme, toggle: toggleTheme } = useTheme();

  const { unidadePadraoId, unidadesList, isMaster, isLoading: isScopeLoading } = useUnitScope();
  const activeUnitName = useMemo(() => {
    if (isMaster) return "Acesso Global";
    if (isScopeLoading) return "Carregando...";
    
    // Tenta encontrar o nome da primeira unidade vinculada (selecionada automaticamente)
    if (!unidadePadraoId) return "";
    return unidadesList.find(u => u.id === unidadePadraoId)?.nome || "Unidade Não Localizada";
  }, [isMaster, isScopeLoading, unidadePadraoId, unidadesList]);

  const { data: unreadCount = 0, refetch: refetchUnread } = useQuery({
    queryKey: ["notificacoes-unread", userCtx?.id],
    queryFn: async () => {
      if (!userCtx?.id) return 0;
      const { count, error } = await supabase
        .from("notificacoes")
        .select("id", { count: "exact", head: true })
        .eq("usuario_id", userCtx.id)
        .eq("lida", false);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!userCtx?.id,
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });

  const { data: pendAbertasCount = 0 } = useQuery({
    queryKey: ["pendencias-abertas-count"],
    enabled: !!userCtx?.id && (userCtx.is_master || has("pendencia.gerenciar")),
    queryFn: async () => {
      // Fonte única: pendências institucionais em aberto (mesma da tela).
      const { count, error } = await supabase
        .from("pendencias")
        .select("id", { count: "exact", head: true })
        .in("status", ["aberta", "em_analise", "aguardando_resposta", "respondida", "reaberta"])
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!userCtx?.id) return;

    let timeoutId: number | undefined;
    const debouncedRefetch = () => {
      if (timeoutId) window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        refetchUnread();
      }, 300);
    };

    const ch = supabase
      .channel(`notif-${userCtx.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notificacoes",
          filter: `usuario_id=eq.${userCtx.id}`,
        },
        (payload) => {
          debouncedRefetch();
          if (
            payload.eventType === "INSERT" &&
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted" &&
            document.visibilityState !== "visible"
          ) {
            const n = payload.new as { titulo?: string; mensagem?: string };
            try {
              new Notification(n.titulo || "Nova notificação", {
                body: n.mensagem || "",
                icon: "/icon-192.png",
                badge: "/icon-192.png",
              });
            } catch {
              /* noop */
            }
          }
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`[Notifications] Subscribed to notifications for user ${userCtx.id}`);
        }
      });
    return () => {
      if (timeoutId) window.clearTimeout(timeoutId);
      console.log(`[Notifications] Cleaning up channel for user ${userCtx.id}`);
      void supabase.removeChannel(ch);
    };
  }, [userCtx?.id, refetchUnread]);
  const { data: mfaMissing } = useQuery({
    queryKey: ["mfa-status", userCtx?.id],
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return false;
      const verified = (data?.totp ?? []).some((f) => f.status === "verified");
      return !verified;
    },
    enabled: !!userCtx?.id,
    staleTime: 10 * 60_000,
  });
  // Flag do perfil (`admin_2fa_required`) é a fonte de verdade a partir do 5D.
  // Mantemos o fallback para perfis MASTER / ADMIN_SMS caso o backend ainda não
  // tenha refletido a nova coluna (por exemplo, cache de RPC antigo).
  const mfaRequired =
    !!userCtx && (userCtx.perfil_admin_2fa_required === true || userCtx.perfil_codigo === "ADMIN_SMS");

  // Guard 5D: administradores só acessam rotas fora de /seguranca depois de
  // ativar o segundo fator. Executado no render para não bloquear a própria
  // tela de configuração (nem gerar redirect loop).

  async function handleSignOut() {
    await auditClient.logout();
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const canSee = (item: NavItem) => {
    // A fonte de verdade para permissões é o hook usePermissions que já consolida JWT + RPC
    const isMaster = !!userCtx?.is_master;
    if (item.masterOnly && !isMaster) return false;
    
    const perm = item.perm;
    if (!perm) return true;
    if (isMaster) return true;
    
    return Array.isArray(perm) 
      ? hasAny(perm) 
      : has(perm);
  };

  const nome = userCtx?.nome_completo ?? user?.email ?? "Usuário";
  const perfil = userCtx?.perfil_nome ?? userCtx?.perfil_codigo ?? (userCtx?.is_master ? "MASTER" : "—");

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isSegurancaRoute = pathname === "/seguranca";
  // Sublote 6D — page view anônimo por mudança de rota autenticada.
  useEffect(() => {
    if (!userCtx?.id) return;
    trackPageView(pathname);
  }, [pathname, userCtx?.id]);
  useEffect(() => {
    if (mfaRequired && mfaMissing && !isSegurancaRoute) {
      navigate({ to: "/seguranca", replace: true });
    }
  }, [mfaRequired, mfaMissing, isSegurancaRoute, navigate]);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("sidebar-collapsed");
    if (saved !== null) {
      setCollapsed(saved === "true");
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("sidebar-collapsed", String(collapsed));
  }, [collapsed]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const navigationSearchInputRef = useRef<HTMLInputElement>(null);
  const [focusNavigationSearch, setFocusNavigationSearch] = useState(false);
  const requestNavigationSearch = useCallback(() => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setMobileOpen(true);
    } else {
      setCollapsed(false);
    }
    setFocusNavigationSearch(true);
  }, []);

  useEffect(() => {
    if (!focusNavigationSearch) return;
    navigationSearchInputRef.current?.focus();
    navigationSearchInputRef.current?.select();
    setFocusNavigationSearch(false);
  }, [focusNavigationSearch, collapsed, mobileOpen]);

  // Every access, including shortcuts, uses the same current permission filter.
  const allowedGroups = GROUPS.map(group => ({ ...group, items: group.items.filter(canSee) }))
    .filter(group => group.items.length > 0);
  const q = normalizeNavigationSearch(search);
  const visibleGroups = allowedGroups.map(group => ({ ...group,
    items: group.items.filter(item => !q || correspondeBuscaTela(item.to, item.label, group.label, search)),
  })).filter(group => group.items.length > 0);
  // Rotas fora do menu principal também aparecem na busca inline, após o filtro de permissões.
  const shortcutOnlyItems = SHORTCUT_ONLY_ITEMS.filter(canSee).map(item => ({ ...item, group: "Pessoas e unidades" }));
  const visibleShortcutItems = q
    ? shortcutOnlyItems.filter(item => correspondeBuscaTela(item.to, item.label, item.group, search))
    : [];
  const shortcutItems = [
    ...allowedGroups.flatMap(group => group.items.map(item => ({ ...item, group: group.label }))),
    ...shortcutOnlyItems,
  ];
  const shortcuts = useNavigationShortcuts(userCtx?.id, pathname, shortcutItems, requestNavigationSearch);

  // Auto-abre grupo da rota ativa (ou todos, se houver busca)
  const activeGroupId = useMemo(() => {
    if (["/configuracao/perfis", "/seguranca", "/feriados", "/tipos-unidade", "/administracao", "/auditoria", "/relatorio-notificacoes", "/saude"]
      .some((to) => pathname === to || pathname.startsWith(to + "/"))) {
      return "administracao";
    }
    if (SHORTCUT_ONLY_ITEMS.some((it) => pathname === it.to || pathname.startsWith(it.to + "/"))) {
      return "gestao_pessoas";
    }
    for (const g of GROUPS) {
      const legacyFrequencyRoute = g.id === "operacao" &&
        (pathname === "/frequencia/efetivos" || pathname.startsWith("/frequencia/efetivos/") ||
         pathname === "/frequencia/contratados" || pathname.startsWith("/frequencia/contratados/"));
      if (legacyFrequencyRoute || g.items.some((it) => (it.to === "/" ? pathname === "/" : pathname.startsWith(it.to)))) {
        return g.id;
      }
    }
    return null;
  }, [pathname]);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setOpenGroups((prev) =>
      activeGroupId && !prev[activeGroupId] ? { ...prev, [activeGroupId]: true } : prev,
    );
  }, [activeGroupId]);
  const isGroupOpen = (id: string) => !!search.trim() || !!openGroups[id];
  const toggleGroup = (id: string) => setOpenGroups((p) => ({ ...p, [id]: !p[id] }));

  const isItemActive = (to: string) => {
    const legacyFrequencyRoute =
      pathname === "/frequencia/efetivos" || pathname.startsWith("/frequencia/efetivos/") ||
      pathname === "/frequencia/contratados" || pathname.startsWith("/frequencia/contratados/");
    if (to === "/frequencias" && legacyFrequencyRoute) return true;
    return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");
  };

  // ---- Breadcrumbs ----
  // Constrói mapa plano rota -> label a partir dos GROUPS declarados acima.
  const routeLabelMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of [...GROUPS.flatMap((g) => g.items), ...SHORTCUT_ONLY_ITEMS]) m.set(it.to, it.label);
    // aliases úteis para URLs sem match direto
    m.set("/frequencia/efetivos", "Folhas de frequência");
    m.set("/frequencia/contratados", "Folhas de frequência");
    m.set("/relatorios-consolidado", "Relatórios — consolidado");
    m.set("/relatorios-executivo", "Relatórios — resumo");
    m.set("/relatorios-profissional", "Por profissional");
    m.set("/relatorios-status", "Status");
    m.set("/configuracao/perfis", "Perfis e permissões");
    m.set("/seguranca", "Segurança da conta (2FA)");
    m.set("/feriados", "Feriados");
    m.set("/tipos-unidade", "Tipos de unidade");
    m.set("/administracao/mural", "Mural de avisos");
    m.set("/auditoria", "Histórico de alterações (auditoria)");
    m.set("/relatorio-notificacoes", "Histórico de notificações");
    m.set("/saude", "Funcionamento do sistema");
    m.set("/administracao/sistemas-externos", "Outros sistemas");
    return m;
  }, []);

  const currentPageLabel = useMemo(() => {
    // procura match mais específico dentro do path
    let best: { to: string; label: string } | null = null;
    for (const [to, label] of routeLabelMap.entries()) {
      if (to === "/") continue;
      if (pathname === to || pathname.startsWith(to + "/")) {
        if (!best || to.length > best.to.length) best = { to, label };
      }
    }
    if (pathname === "/") return "Início";
    return best?.label ?? "Página";
  }, [pathname, routeLabelMap]);

  const currentGroupLabel = useMemo(() => {
    for (const g of GROUPS) {
      if (
        g.items.some((it) =>
          it.to === "/" ? pathname === "/" : pathname === it.to || pathname.startsWith(it.to + "/"),
        )
      ) {
        return g.label;
      }
    }
    if (["/configuracao/perfis", "/seguranca", "/feriados", "/tipos-unidade", "/administracao", "/auditoria", "/relatorio-notificacoes", "/saude"]
      .some((to) => pathname === to || pathname.startsWith(to + "/"))) {
      return "Administração";
    }
    if (SHORTCUT_ONLY_ITEMS.some((it) => pathname === it.to || pathname.startsWith(it.to + "/"))) {
      return "Pessoas e unidades";
    }
    return null;
  }, [pathname]);

  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-muted/20 px-4">
        <div className="text-sm text-muted-foreground">Validando sessão...</div>
      </div>
    );
  }

  const renderNav = (compact: boolean) => (
    <nav className="flex-1 overflow-y-auto p-2">
      {!compact && (
        <>
        <div className="sb-search-wrap relative mb-3 px-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={navigationSearchInputRef}
            type="search"
            autoComplete="off"
            aria-keyshortcuts="Control+K Meta+K"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && search) {
                e.preventDefault();
                setSearch("");
              } else if (e.key === "ArrowDown") {
                const primeiro = document.querySelector<HTMLElement>("[data-resultado-busca]");
                if (primeiro) {
                  e.preventDefault();
                  primeiro.focus();
                }
              }
            }}
            placeholder="Buscar tela…"
            title="Buscar tela, profissional, unidade, setor, cargo, função ou documento (Ctrl+K)"
            aria-label="Buscar telas, profissionais, unidades, setores, cargos, funções e documentos"
            className="sb-search w-full rounded-md border bg-background py-2 pl-8 pr-[5.5rem] text-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary"
          />
          <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">Ctrl / ⌘ K</kbd>
        </div>
        {!search.trim() && <NavigationQuickLinks favorites={shortcuts.favorites} recent={shortcuts.recent}
          onNavigate={() => setMobileOpen(false)} />}
        {!!search.trim() && (
          <BuscaGlobalResultados termo={search} onNavigate={() => setMobileOpen(false)} />
        )}
        </>
      )}
      {visibleGroups.map((g) => {
        const GroupIcon = g.icon;
        const open = compact ? true : isGroupOpen(g.id);
        return (
          <div key={g.id} className="sb-group mb-1">
            {!compact && (
              <button
                type="button"
                onClick={() => toggleGroup(g.id)}
                aria-expanded={open}
                className="sb-group-label flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                <GroupIcon className="h-3.5 w-3.5" />
                <span className="flex-1 text-left">{g.label}</span>
                {open ? (
                  <ChevronDown className="sb-chevron h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="sb-chevron h-3.5 w-3.5" />
                )}
              </button>
            )}
            {open && (
              <div className={compact ? "space-y-0.5" : "mt-1 space-y-0.5 pl-1"}>
                {g.items.map((item, idx) => {
                  const Icon = item.icon;
                  const active = isItemActive(item.to);
                  const showBadge = item.to === "/pendencias" && pendAbertasCount > 0;
                  const prev = idx > 0 ? g.items[idx - 1] : null;
                  const showSectionHeader =
                    !compact && !!item.section && (!prev || prev.section !== item.section);
                  const linkNode = (
                    <Link
                      to={item.to}
                      hash={item.hash}
                      onClick={() => setMobileOpen(false)}
                      title={compact ? item.label : undefined}
                      className={
                        "sb-item group relative flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-all duration-200 " +
                        (active ? "sb-item-active " : "") +
                        (compact ? "sb-item-compact justify-center" : "")
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      {!compact && <span className="flex-1 leading-tight">{item.label}</span>}
                      {showBadge && (
                        <span
                          className={
                            (compact ? "absolute -right-0.5 -top-0.5 " : "ml-auto ") +
                            "flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
                          }
                        >
                          {pendAbertasCount > 99 ? "99+" : pendAbertasCount}
                        </span>
                      )}
                    </Link>
                  );
                  return (
                    <div key={`${item.to}${item.hash ?? ""}-${idx}`}>
                      {showSectionHeader && (
                        <div className="sb-section mt-2 border-t border-border/60 px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                          {item.section}
                        </div>
                      )}
                      <div className="flex items-center gap-0.5">
                        <div className="min-w-0 flex-1">{linkNode}</div>
                        {!compact && <button type="button" onClick={() => shortcuts.toggleFavorite(item.to)}
                          aria-label={`${shortcuts.favorites.some(f => f.to === item.to) ? "Remover dos" : "Adicionar aos"} favoritos: ${item.label}`}
                          aria-pressed={shortcuts.favorites.some(f => f.to === item.to)}
                          title="Favoritar acesso"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <Star className={`h-3.5 w-3.5 ${shortcuts.favorites.some(f => f.to === item.to) ? "fill-primary text-primary" : ""}`} />
                        </button>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {q && visibleShortcutItems.length > 0 && (
        <div className="sb-group mb-1 border-t border-border/60 pt-2">
          <p className="sb-group-label px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Acessos rápidos</p>
          <div className="mt-1 space-y-0.5 pl-1">
            {visibleShortcutItems.map(item => {
              const Icon = item.icon;
              const active = isItemActive(item.to);
              const favorite = shortcuts.favorites.some(entry => entry.to === item.to);
              return (
                <div key={item.to} className="flex items-center gap-0.5">
                  <div className="min-w-0 flex-1">
                    <Link to={item.to} onClick={() => setMobileOpen(false)}
                      className={"sb-item group relative flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-all duration-200 " + (active ? "sb-item-active " : "")}>
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span className="flex-1 leading-tight">{item.label}</span>
                    </Link>
                  </div>
                  <button type="button" onClick={() => shortcuts.toggleFavorite(item.to)}
                    aria-label={`${favorite ? "Remover dos" : "Adicionar aos"} favoritos: ${item.label}`}
                    aria-pressed={favorite} title="Favoritar acesso"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Star className={`h-3.5 w-3.5 ${favorite ? "fill-primary text-primary" : ""}`} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {visibleGroups.length === 0 && visibleShortcutItems.length === 0 && (
        <p className="sb-empty px-3 py-4 text-center text-xs">Nenhuma tela encontrada com esse nome.</p>
      )}
    </nav>
  );

  const sidebarInner = (compact: boolean) => (
    <>
      <div
        className={
          "sb-logo flex items-center gap-2 " + (compact ? "justify-center px-2" : "justify-between")
        }
      >
        {!compact ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="sb-logo-mark sb-logo-mark--img bg-white rounded p-0.5">
              <img src="/icon-512.png" alt="Secretaria Municipal de Saúde de Oriximiná" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate">ORIXIMINÁ · SMS</h2>
              <p className="truncate">Gestão da Saúde</p>
            </div>
          </div>
        ) : (
          <span className="sb-logo-mark sb-logo-mark--img bg-white rounded p-0.5">
            <img src="/icon-512.png" alt="Secretaria Municipal de Saúde de Oriximiná" />
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="sb-collapse-btn hidden h-8 w-8 items-center justify-center rounded-md md:inline-flex"
          title={compact ? "Expandir menu" : "Recolher menu"}
          aria-label={compact ? "Expandir menu" : "Recolher menu"}
        >
          {compact ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>
      {renderNav(compact)}
      <div className="sb-footer">
        {!compact && (
          <div className="sb-user-card">
            <span className="sb-user-avatar">{(nome?.[0] ?? "U").toUpperCase()}</span>
            <div className="sb-user-info">
              <div className="sb-user-name">{nome}</div>
              <div className="sb-user-role">{perfil}</div>
            </div>
          </div>
        )}
        <button
          onClick={handleSignOut}
          className={"sb-signout " + (compact ? "!px-0" : "")}
          title="Sair"
        >
          <LogOut />
          {!compact && <span>Sair</span>}
        </button>
      </div>
    </>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-muted/20">
      {/* Desktop sidebar */}
      <aside
        data-collapsed={collapsed ? "true" : "false"}
        className={
          "enterprise-sidebar relative z-40 hidden h-full flex-col transition-[width] duration-300 md:flex " +
          (collapsed ? "is-collapsed !w-16 !min-w-[4rem]" : "is-expanded !w-72 !min-w-[18rem]")
        }
        style={{ flexShrink: 0 }}
      >
        {sidebarInner(collapsed)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0"
            style={{ background: "var(--overlay-scrim)" }}
            onClick={() => setMobileOpen(false)}
          />
          <aside className="enterprise-sidebar absolute left-0 top-0 flex h-full w-72 flex-col shadow-xl">
            {sidebarInner(false)}
          </aside>
        </div>
      )}

      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          onOpenMobile={() => setMobileOpen(true)}
          onToggleCollapsed={() => setCollapsed((c) => !c)}
          collapsed={collapsed}
          nome={nome}
          perfil={perfil}
          activeUnitName={activeUnitName}
          competencia={competencia}
          unreadCount={unreadCount}
          currentPageLabel={currentPageLabel}
          currentGroupLabel={currentGroupLabel}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSignOut={handleSignOut}
        />
        {parametros?.mensagem_topo && parametros.mensagem_topo.trim() && (
          <div className="flex items-start gap-2 border-b bg-warning-soft px-6 py-2 text-sm text-warning-soft-foreground">
            <Megaphone className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parametros.mensagem_topo}</span>
          </div>
        )}
        {mfaRequired && mfaMissing && (
          <div className="flex items-start gap-2 border-b bg-destructive/10 px-6 py-2 text-sm text-destructive">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Seu perfil exige verificação em duas etapas (MFA).{" "}
              <Link to="/seguranca" className="font-semibold underline">
                Ativar agora
              </Link>
            </span>
          </div>
        )}
        <main className="min-w-0 flex-1 overflow-x-hidden p-4 pb-24 md:p-6 md:pb-28">
          <div key={pathname} className="route-enter min-w-0">
            <Outlet />
          </div>
        </main>
      </div>
      <AvisoModal />
      <HsmExpertLauncher />
    </div>
  );
}

type TopBarProps = {
  onOpenMobile: () => void;
  onToggleCollapsed: () => void;
  collapsed: boolean;
  nome: string;
  perfil: string;
  activeUnitName?: string | null;
  competencia: { label: string; status: string } | null | undefined;
  unreadCount: number;
  currentPageLabel: string;
  currentGroupLabel: string | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onSignOut: () => void | Promise<void>;
};

function TopBar({
  onOpenMobile,
  onToggleCollapsed,
  collapsed,
  nome,
  perfil,
  activeUnitName,
  competencia,
  unreadCount,
  currentPageLabel,
  currentGroupLabel,
  theme,
  onToggleTheme,
  onSignOut,
}: TopBarProps) {
  const initial = (nome[0] ?? "U").toUpperCase();
  const compStatusLabel =
    competencia?.status === "aberta"
      ? "Aberta"
      : competencia?.status === "em_processamento"
        ? "Em processamento"
        : (competencia?.status ?? "");

  return (
    <TooltipProvider delayDuration={200}>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-card/80 md:px-6">
        <button
          type="button"
          onClick={onOpenMobile}
          className="inline-flex h-11 w-11 min-h-11 min-w-11 items-center justify-center rounded-md transition hover:bg-accent md:hidden"
          aria-label="Abrir menu"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>

        {/* Toggle recolher/expandir sidebar (desktop) */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleCollapsed}
              className="hidden h-11 w-11 min-h-11 min-w-11 items-center justify-center rounded-md text-foreground transition hover:bg-accent md:inline-flex"
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <PanelLeftClose className="h-5 w-5" strokeWidth={1.75} />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {collapsed ? "Expandir menu" : "Recolher menu"}
          </TooltipContent>
        </Tooltip>

        {/* Breadcrumbs (desktop) + título compacto (mobile) */}
        <div className="min-w-0 flex-1 overflow-hidden">
          <Breadcrumb className="hidden min-w-0 md:block">
            <BreadcrumbList className="flex-nowrap overflow-hidden">
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to="/" className="text-muted-foreground transition hover:text-foreground">
                    Início
                  </Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              {currentGroupLabel && (
                <>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem className="min-w-0">
                    <span className="max-w-[160px] truncate text-muted-foreground">{currentGroupLabel}</span>
                  </BreadcrumbItem>
                </>
              )}
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="max-w-[260px] truncate font-semibold text-foreground">
                  {currentPageLabel}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <h1 className="truncate text-base font-semibold md:hidden">{currentPageLabel}</h1>
        </div>

        {/* Escopo de Unidade (Badge) */}
        {activeUnitName && (
          <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-accent/30 px-3 py-1 text-xs font-medium xl:flex">
            {activeUnitName === "Acesso Global" ? (
              <Globe className="h-3.5 w-3.5 text-primary" strokeWidth={2} />
            ) : (
              <Building2 className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={2} />
            )}
            <span className={activeUnitName === "Acesso Global" ? "text-primary" : "text-muted-foreground"}>
              {activeUnitName}
            </span>
          </div>
        )}

        {/* Competência (chip) — recolhida em mobile */}
        {competencia ? (
          <div className="hidden shrink-0 whitespace-nowrap rounded-md bg-primary/10 px-3 py-1 text-xs font-medium text-primary xl:block">
            <span className="text-muted-foreground">Competência:</span>{" "}
            <span className="font-semibold">{competencia.label}</span>
            <span className="mx-1 text-muted-foreground">·</span>
            <span>{compStatusLabel}</span>
          </div>
        ) : (
          <div className="hidden shrink-0 whitespace-nowrap rounded-md bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive xl:block">
            Nenhuma competência aberta
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1">
          {/* Toggle de tema */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex h-11 w-11 min-h-11 min-w-11 items-center justify-center rounded-full transition hover:bg-accent"
                aria-label={theme === "dark" ? "Tema claro" : "Tema escuro"}
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Moon className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {theme === "dark" ? "Alternar para tema claro" : "Alternar para tema escuro"}
            </TooltipContent>
          </Tooltip>
          <PilulaAniversariantesHoje />
          {/* Mural de Avisos (Sino) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <MuralHeaderSino />
            </TooltipTrigger>
            <TooltipContent side="bottom">
              Mural de Avisos
            </TooltipContent>
          </Tooltip>

          {/* Notificações do Sistema (Comentários/Etc) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to="/notificacoes"
                className="relative inline-flex h-11 w-11 min-h-11 min-w-11 items-center justify-center rounded-full transition hover:bg-accent"
                aria-label="Notificações"
              >
                <div className="relative">
                  <Bell className="h-4 w-4" strokeWidth={1.75} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground shadow-sm">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </div>
              </Link>
            </TooltipTrigger>
            <TooltipContent side="bottom">Notificações</TooltipContent>
          </Tooltip>

          {/* Avatar + menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="ml-1 flex min-h-11 items-center gap-2 rounded-full pl-1 pr-2 py-1 transition hover:bg-accent"
                aria-label="Menu do usuário"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {initial}
                </span>
                <span className="hidden flex-col justify-center text-left leading-tight xl:flex">
                  <span className="block max-w-[180px] truncate text-sm font-semibold text-foreground">
                    {nome}
                  </span>
                  <span className="block truncate text-[11px] font-normal text-muted-foreground">
                    {perfil}
                  </span>
                </span>
                <ChevronDown
                  className="hidden h-3.5 w-3.5 text-muted-foreground sm:block"
                  strokeWidth={2}
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="flex flex-col gap-0.5">
                <span className="truncate text-sm font-semibold">{nome}</span>
                <span className="truncate text-xs font-normal text-muted-foreground">{perfil}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/seguranca" className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4" strokeWidth={1.75} />
                  Segurança (MFA)
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onToggleTheme}>
                {theme === "dark" ? (
                  <>
                    <Sun className="mr-2 h-4 w-4" strokeWidth={1.75} /> Tema claro
                  </>
                ) : (
                  <>
                    <Moon className="mr-2 h-4 w-4" strokeWidth={1.75} /> Tema escuro
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => void onSignOut()}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 h-4 w-4" strokeWidth={1.75} />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
    </TooltipProvider>
  );
}
